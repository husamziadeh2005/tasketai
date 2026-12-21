"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Coffee, Pause, Play, RotateCcw, Settings2, SkipForward, Square, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect } from "@/components/shared/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useAppData } from "@/components/app-context";
import { saveFocusSession } from "@/app/actions/planning";
import { updatePreferences } from "@/app/actions/account";
import { prefsToForm } from "@/lib/domain/preferences";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { FocusKind } from "@/types/database";

type Status = "idle" | "running" | "paused";

interface TimerState {
  phase: FocusKind;
  status: Status;
  /** Epoch ms when the running phase ends. */
  endsAt: number | null;
  /** Remaining ms while paused or idle. */
  remaining: number;
  /** ISO time the current phase first started. */
  startedAt: string | null;
  /** Focus sessions completed in this cycle (for long breaks). */
  cycle: number;
  taskId: string;
}

const STORAGE_KEY = "tasketai.focus.v1";
const PHASE_LABEL: Record<FocusKind, string> = { focus: "Focus", short_break: "Short break", long_break: "Long break" };

type Saved = TimerState & { durations?: { focus: number; short_break: number; long_break: number; every: number } };

function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    // Audio is optional.
  }
}

function mmss(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function FocusTimer({ tasks, initialTaskId }: { tasks: { id: string; title: string }[]; initialTaskId?: string }) {
  const app = useAppData();
  // Rendered client-only (see focus-timer-client.tsx), so saved state can be read on first render.
  const [restored] = useState(() => readSaved());
  const [durations, setDurations] = useState(
    () =>
      restored?.durations ?? {
        focus: app.prefs.focus_minutes,
        short_break: app.prefs.short_break_minutes,
        long_break: app.prefs.long_break_minutes,
        every: app.prefs.long_break_every,
      },
  );
  const minutesFor = useCallback((k: FocusKind) => durations[k], [durations]);
  const [state, setState] = useState<TimerState>(() =>
    restored && restored.status !== "idle"
      ? { ...restored, taskId: initialTaskId || restored.taskId }
      : {
          phase: "focus",
          status: "idle",
          endsAt: null,
          remaining: (restored?.durations?.focus ?? app.prefs.focus_minutes) * 60_000,
          startedAt: null,
          cycle: restored?.cycle ?? 0,
          taskId: initialTaskId ?? restored?.taskId ?? "",
        },
  );
  const [now, setNow] = useState(() => Date.now());
  const [confirmReset, setConfirmReset] = useState(false);
  const [, startTransition] = useTransition();
  const finishing = useRef(false);

  // Persist so a reload or closed tab doesn't lose a running session.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, durations }));
  }, [state, durations]);

  const remaining = state.status === "running" && state.endsAt ? state.endsAt - now : state.remaining;
  const plannedMs = minutesFor(state.phase) * 60_000;
  const elapsedSeconds = Math.round((plannedMs - remaining) / 1000);

  const record = useCallback(
    (s: TimerState, durationSeconds: number, completed: boolean) => {
      if (!s.startedAt || durationSeconds < 1) return;
      const payload = {
        taskId: s.taskId || null,
        kind: s.phase,
        plannedMinutes: minutesFor(s.phase),
        durationSeconds: Math.min(durationSeconds, 86400),
        startedAt: s.startedAt,
        endedAt: new Date().toISOString(),
        completed,
      };
      startTransition(async () => {
        const r = await saveFocusSession(payload);
        if (!r.ok) toast.error(r.error);
        else if (r.message) toast.success(r.message);
      });
    },
    [minutesFor],
  );

  const goTo = useCallback(
    (phase: FocusKind, cycle: number, taskId: string): TimerState => ({
      phase,
      status: "idle",
      endsAt: null,
      remaining: minutesFor(phase) * 60_000,
      startedAt: null,
      cycle,
      taskId,
    }),
    [minutesFor],
  );

  const nextAfter = useCallback(
    (s: TimerState): TimerState => {
      if (s.phase === "focus") {
        const cycle = s.cycle + 1;
        return goTo(cycle % durations.every === 0 ? "long_break" : "short_break", cycle, s.taskId);
      }
      return goTo("focus", s.phase === "long_break" ? 0 : s.cycle, s.taskId);
    },
    [goTo, durations.every],
  );

  // Tick and complete.
  useEffect(() => {
    if (state.status !== "running") return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [state.status]);

  useEffect(() => {
    if (state.status !== "running" || !state.endsAt || remaining > 0 || finishing.current) return;
    finishing.current = true;
    record(state, minutesFor(state.phase) * 60, true);
    beep();
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(state.phase === "focus" ? "Focus session complete" : "Break's over", {
        body: state.phase === "focus" ? "Time for a break." : "Ready for the next focus session?",
      });
    }
    setState(nextAfter(state));
    finishing.current = false;
  }, [remaining, state, record, nextAfter, minutesFor]);

  // Countdown in the tab title.
  useEffect(() => {
    if (state.status === "idle") {
      document.title = "Focus · Tasketai";
      return;
    }
    document.title = `${mmss(remaining)} ${state.phase === "focus" ? "Focus" : "Break"} · Tasketai`;
  }, [remaining, state.status, state.phase]);
  useEffect(() => () => void (document.title = "Tasketai"), []);

  const start = () => {
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    setNow(Date.now());
    setState((s) => ({ ...s, status: "running", endsAt: Date.now() + s.remaining, startedAt: s.startedAt ?? new Date().toISOString() }));
  };
  const pause = () => setState((s) => ({ ...s, status: "paused", remaining: s.endsAt ? s.endsAt - Date.now() : s.remaining, endsAt: null }));
  const finishEarly = () => {
    record(state, elapsedSeconds, false);
    setState(nextAfter(state));
  };
  const skip = () => setState(nextAfter(state));
  const reset = () => setState(goTo(state.phase, state.cycle, state.taskId));
  const choosePhase = (phase: FocusKind) => setState(goTo(phase, state.cycle, state.taskId));

  const saveDefaults = () =>
    startTransition(async () => {
      toastResult(
        await updatePreferences({
          ...prefsToForm(app.prefs),
          focusMinutes: durations.focus,
          shortBreakMinutes: durations.short_break,
          longBreakMinutes: durations.long_break,
          longBreakEvery: durations.every,
        }),
      );
    });

  const progress = plannedMs ? Math.min(1, Math.max(0, 1 - remaining / plannedMs)) : 0;
  const R = 118;
  const C = 2 * Math.PI * R;
  const isBreak = state.phase !== "focus";
  const task = tasks.find((t) => t.id === state.taskId);

  return (
    <div className="rounded-2xl border bg-card p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Session type" className="flex rounded-lg bg-muted p-0.5">
          {(["focus", "short_break", "long_break"] as const).map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={state.phase === p}
              disabled={state.status === "running"}
              onClick={() => choosePhase(p)}
              className={cn(
                "rounded-md px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-60",
                state.phase === p ? "bg-card font-medium shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {PHASE_LABEL[p]}
            </button>
          ))}
        </div>
        <Popover>
          <PopoverTrigger render={<Button variant="ghost" size="sm" disabled={state.status === "running"} />}>
            <Settings2 /> Durations
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64">
            <div className="grid gap-3">
              {(
                [
                  ["focus", "Focus (min)", 5, 180],
                  ["short_break", "Short break (min)", 1, 60],
                  ["long_break", "Long break (min)", 1, 120],
                  ["every", "Long break every", 2, 12],
                ] as const
              ).map(([key, label, min, max]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-sm">
                  {label}
                  <Input
                    type="number"
                    min={min}
                    max={max}
                    value={durations[key]}
                    onChange={(e) => {
                      const v = Math.max(min, Math.min(max, Number(e.target.value) || min));
                      setDurations((d) => ({ ...d, [key]: v }));
                      if (key !== "every" && state.status === "idle" && state.phase === key) setState((s) => ({ ...s, remaining: v * 60_000 }));
                    }}
                    className="h-8 w-20"
                  />
                </label>
              ))}
              <Button size="sm" variant="outline" onClick={saveDefaults}>
                Save as my defaults
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <div className="my-6 flex flex-col items-center">
        <div className="relative size-[260px]">
          <svg viewBox="0 0 260 260" className="size-full -rotate-90" aria-hidden>
            <circle cx="130" cy="130" r={R} fill="none" strokeWidth="8" className={isBreak ? "stroke-now/20" : "stroke-primary/12"} />
            <circle
              cx="130"
              cy="130"
              r={R}
              fill="none"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - progress)}
              className={isBreak ? "stroke-now" : "stroke-primary"}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-sm text-muted-foreground">{PHASE_LABEL[state.phase]}</p>
            <p
              className="font-heading text-6xl font-semibold tracking-tight tabular"
              role="timer"
              aria-live="off"
              aria-label={`${mmss(remaining)} remaining`}
            >
              {mmss(remaining)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular">
              {state.status === "paused" ? "Paused · " : ""}Session{" "}
              {(state.cycle % durations.every) + (state.phase === "focus" ? 1 : 0) || durations.every} of {durations.every}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {state.status === "running" ? (
            <Button size="lg" onClick={pause} className="min-w-32">
              <Pause /> Pause
            </Button>
          ) : (
            <Button size="lg" onClick={start} className="min-w-32">
              <Play /> {state.status === "paused" ? "Resume" : "Start"}
            </Button>
          )}
          {state.status !== "idle" && state.phase === "focus" && elapsedSeconds >= 60 ? (
            <Button size="lg" variant="outline" onClick={finishEarly}>
              <Square /> Finish & save
            </Button>
          ) : null}
          {state.status !== "idle" ? (
            <Button size="lg" variant="ghost" onClick={() => (state.phase === "focus" && elapsedSeconds >= 60 ? setConfirmReset(true) : reset())}>
              <RotateCcw /> Reset
            </Button>
          ) : null}
          <Button size="lg" variant="ghost" onClick={skip} aria-label={isBreak ? "Skip break" : "Skip to break"}>
            {isBreak ? <SkipForward /> : <Coffee />} {isBreak ? "Skip break" : "Break"}
          </Button>
        </div>
      </div>

      <div className="mx-auto grid max-w-md gap-1.5">
        <label htmlFor="focus-task" className="flex items-center gap-1.5 text-sm font-medium">
          <Timer className="size-4 text-muted-foreground" aria-hidden /> Working on
        </label>
        <NativeSelect
          id="focus-task"
          value={state.taskId}
          onChange={(e) => setState((s) => ({ ...s, taskId: e.target.value }))}
          disabled={state.status === "running" && state.phase === "focus"}
        >
          <option value="">No specific task</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </NativeSelect>
        <p className="text-xs text-muted-foreground">
          {task
            ? "Focus time is added to this task's actual time when the session is saved."
            : "Sessions are saved when they finish, or when you choose Finish & save."}
        </p>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Discard this session?"
        description={`You've focused for ${Math.floor(elapsedSeconds / 60)} min. Resetting discards it. Use Finish & save to keep it.`}
        confirmLabel="Discard"
        onConfirm={async () => {
          reset();
          return { ok: true, message: "Session discarded" };
        }}
      />
    </div>
  );
}
