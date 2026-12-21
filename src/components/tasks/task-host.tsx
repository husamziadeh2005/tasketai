"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TaskDialog, type TaskDefaults } from "./task-dialog";

interface TaskHostApi {
  openTask: (id: string) => void;
  newTask: (defaults?: TaskDefaults) => void;
}

const TaskHostContext = createContext<TaskHostApi | null>(null);

export function useTaskHost(): TaskHostApi {
  const ctx = useContext(TaskHostContext);
  if (!ctx) throw new Error("useTaskHost must be used inside TaskHost");
  return ctx;
}

type DialogState = { mode: "edit"; id: string } | { mode: "new"; defaults: TaskDefaults } | null;

/**
 * Owns the single task dialog for the whole app. Any component can open a task
 * (useTaskHost), and links like /tasks?task=<id> (used by notifications) open
 * it directly.
 */
export function TaskHost({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DialogState>(null);
  const [version, setVersion] = useState(0);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const taskParam = params.get("task");

  const openTask = useCallback((id: string) => {
    setVersion((v) => v + 1);
    setState({ mode: "edit", id });
  }, []);
  const newTask = useCallback((defaults: TaskDefaults = {}) => {
    setVersion((v) => v + 1);
    setState({ mode: "new", defaults });
  }, []);

  // Deep link: ?task=<id> opens that task (adjusts state while rendering, per React docs).
  const [seenParam, setSeenParam] = useState<string | null>(null);
  if (taskParam !== seenParam) {
    setSeenParam(taskParam);
    if (taskParam && /^[0-9a-f-]{36}$/i.test(taskParam)) {
      setVersion((v) => v + 1);
      setState({ mode: "edit", id: taskParam });
    }
  }

  const close = useCallback(() => {
    setState(null);
    if (taskParam) {
      const next = new URLSearchParams(params.toString());
      next.delete("task");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [taskParam, params, pathname, router]);

  const api = useMemo(() => ({ openTask, newTask }), [openTask, newTask]);

  return (
    <TaskHostContext.Provider value={api}>
      {children}
      {state ? (
        <TaskDialog
          key={version}
          taskId={state.mode === "edit" ? state.id : null}
          defaults={state.mode === "new" ? state.defaults : undefined}
          onClose={close}
        />
      ) : null}
    </TaskHostContext.Provider>
  );
}
