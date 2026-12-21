"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Info, Sparkles, TriangleAlert, CheckCircle2 } from "lucide-react";
import { ColorDot, PriorityGlyph } from "@/components/shared/visual";
import { ChartCard, ColumnChart, ThroughputChart, TrendLine } from "./charts";
import { formatDate, formatMinutes, formatMonth } from "@/lib/domain/dates";
import { priorityLabel } from "@/lib/domain/tasks";
import { cn } from "@/lib/utils";
import type { ColorToken, Priority } from "@/types/database";

export type Bucket = "day" | "week" | "month";

export interface Kpi {
  label: string;
  value: string;
  /** Signed % change vs previous period, null when not comparable. */
  delta: number | null;
  /** Whether an increase is good. */
  upIsGood: boolean;
  hint?: string;
}

export interface AnalyticsData {
  range: number;
  bucket: Bucket;
  kpis: Kpi[];
  throughput: { label: string; completed: number; created: number }[];
  focus: { label: string; value: number }[];
  overdue: { label: string; value: number }[];
  weekday: { label: string; value: number }[];
  priorities: { priority: Priority; completed: number; open: number }[];
  projects: { name: string; color: ColorToken | null; completed: number; open: number }[];
  categories: { name: string; color: ColorToken | null; completed: number; open: number }[];
  estimate: {
    samples: number;
    estimated: number;
    actual: number;
    ratio: number | null;
    within: number;
    overruns: { title: string; estimated: number; actual: number }[];
  };
  habits: { name: string; color: ColorToken; rate: number; done: number; scheduled: number }[];
  insights: { tone: "positive" | "neutral" | "warning"; text: string }[];
  completion: { due: number; onTime: number; late: number };
}

const RANGES = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: 365, label: "12 months" },
];

function KpiTile({ kpi }: { kpi: Kpi }) {
  const good = kpi.delta === null || kpi.delta === 0 ? null : kpi.delta > 0 === kpi.upIsGood;
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{kpi.label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{kpi.value}</p>
      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        {kpi.delta !== null && kpi.delta !== 0 ? (
          <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-positive" : "text-destructive")}>
            {kpi.delta > 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
            {Math.abs(Math.round(kpi.delta))}%
          </span>
        ) : null}
        <span>
          {kpi.delta !== null
            ? kpi.delta === 0
              ? "No change vs previous period"
              : "vs previous period"
            : (kpi.hint ?? "No earlier data to compare")}
        </span>
      </p>
    </div>
  );
}

function MeterRows({ rows, empty }: { rows: { key: string; label: React.ReactNode; value: number; max: number; right: string }[]; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="flex min-w-0 items-center gap-1.5 truncate">{r.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-chart-1/12" aria-hidden>
            <span className="block h-full rounded-full bg-chart-1" style={{ width: `${r.max ? (r.value / r.max) * 100 : 0}%` }} />
          </span>
          <span className="text-right text-xs text-muted-foreground tabular">{r.right}</span>
        </li>
      ))}
    </ul>
  );
}

export function AnalyticsView({ data }: { data: AnalyticsData }) {
  const labelFormat = (l: string) =>
    data.bucket === "month"
      ? formatMonth(l).split(" ")[0].slice(0, 3)
      : data.bucket === "week"
        ? `Wk ${formatDate(l).slice(4)}`
        : formatDate(l).slice(4);
  const labelLong = (l: string) => (data.bucket === "month" ? formatMonth(l) : data.bucket === "week" ? `Week of ${formatDate(l)}` : formatDate(l));
  const bucketWord = data.bucket === "day" ? "day" : data.bucket;
  const maxProject = Math.max(1, ...data.projects.map((p) => p.completed));
  const maxCategory = Math.max(1, ...data.categories.map((p) => p.completed));
  const hasActivity = data.throughput.some((p) => p.completed || p.created);

  return (
    <div className="space-y-6">
      <nav aria-label="Time range" className="flex flex-wrap gap-1">
        {RANGES.map((r) => (
          <Link
            key={r.value}
            href={`/analytics?range=${r.value}`}
            aria-current={r.value === data.range ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              r.value === data.range ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {r.label}
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {data.kpis.map((k) => (
          <KpiTile key={k.label} kpi={k} />
        ))}
      </div>

      {data.insights.length ? (
        <section aria-labelledby="insights" className="rounded-xl border bg-card p-4">
          <h2 id="insights" className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4 text-primary" aria-hidden /> What the numbers say
          </h2>
          <ul className="space-y-1.5">
            {data.insights.map((i) => (
              <li key={i.text} className="flex items-start gap-2 text-sm">
                {i.tone === "warning" ? (
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-label="Needs attention" />
                ) : i.tone === "positive" ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" aria-label="Good" />
                ) : (
                  <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                )}
                {i.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!hasActivity ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No task activity in this period yet. Charts fill in as you create and complete tasks.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Tasks completed and created"
          description={`Per ${bucketWord}. When created outpaces completed, your backlog grows.`}
          legend={[
            { label: "Completed", swatch: "var(--chart-1)" },
            { label: "Created", swatch: "var(--chart-2)", kind: "line" },
          ]}
          rows={data.throughput}
          columns={[
            {
              key: "label",
              label: data.bucket === "day" ? "Day" : data.bucket === "week" ? "Week of" : "Month",
              format: (v) => labelLong(String(v)),
            },
            { key: "completed", label: "Completed", align: "right" },
            { key: "created", label: "Created", align: "right" },
          ]}
          className="lg:col-span-2"
        >
          <ThroughputChart data={data.throughput} labelFormat={labelFormat} />
        </ChartCard>

        <ChartCard
          title="Focus time"
          description={`Minutes of focus sessions per ${bucketWord}.`}
          rows={data.focus}
          columns={[
            { key: "label", label: "Period", format: (v) => labelLong(String(v)) },
            { key: "value", label: "Focus", align: "right", format: (v) => formatMinutes(Number(v)) },
          ]}
        >
          <ColumnChart
            data={data.focus}
            name="Focus"
            labelFormat={labelFormat}
            valueFormat={(v) => (v >= 60 ? `${Math.round((v / 60) * 10) / 10}h` : `${v}m`)}
          />
        </ChartCard>

        <ChartCard
          title="Overdue tasks"
          description="Open tasks past their due date at the end of each day."
          rows={data.overdue}
          columns={[
            { key: "label", label: "Day", format: (v) => formatDate(String(v)) },
            { key: "value", label: "Overdue", align: "right" },
          ]}
        >
          <TrendLine data={data.overdue} name="Overdue" labelFormat={(l) => formatDate(l).slice(4)} />
        </ChartCard>

        <section className="rounded-xl border bg-card p-4" aria-labelledby="by-priority">
          <h3 id="by-priority" className="text-sm font-semibold">
            By priority
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">Completed in this period, and still open now.</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="pb-2 text-left font-medium">
                  Priority
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Completed
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Open
                </th>
                <th scope="col" className="w-2/5 pb-2 pl-4 text-left font-medium">
                  Share done
                </th>
              </tr>
            </thead>
            <tbody>
              {data.priorities.map((p) => {
                const total = p.completed + p.open;
                const pct = total ? Math.round((p.completed / total) * 100) : 0;
                return (
                  <tr key={p.priority} className="border-t">
                    <th scope="row" className="py-2 text-left font-normal">
                      <span className="flex items-center gap-2">
                        <PriorityGlyph priority={p.priority} /> {priorityLabel(p.priority)}
                      </span>
                    </th>
                    <td className="py-2 text-right tabular">{p.completed}</td>
                    <td className="py-2 text-right tabular">{p.open}</td>
                    <td className="py-2 pl-4">
                      <span className="flex items-center gap-2">
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-chart-1/12" aria-hidden>
                          <span className="block h-full rounded-full bg-chart-1" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="w-9 text-right text-xs text-muted-foreground tabular">{total ? `${pct}%` : "–"}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <ChartCard
          title="Best days of the week"
          description="Average tasks completed on each weekday in this period."
          rows={data.weekday}
          columns={[
            { key: "label", label: "Weekday" },
            { key: "value", label: "Avg completed", align: "right" },
          ]}
        >
          <ColumnChart
            data={data.weekday}
            name="Avg completed"
            labelFormat={(l) => l}
            valueFormat={(v) => String(Math.round(v * 10) / 10)}
            height={180}
          />
        </ChartCard>

        <section className="rounded-xl border bg-card p-4" aria-labelledby="by-project">
          <h3 id="by-project" className="text-sm font-semibold">
            By project
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">Tasks completed in this period.</p>
          <MeterRows
            empty="No completed tasks in projects yet."
            rows={data.projects.map((p) => ({
              key: p.name,
              label: (
                <>
                  {p.color ? <ColorDot color={p.color} /> : <span className="size-2 rounded-full border" />}
                  <span className="truncate">{p.name}</span>
                </>
              ),
              value: p.completed,
              max: maxProject,
              right: `${p.completed} done · ${p.open} open`,
            }))}
          />
        </section>

        <section className="rounded-xl border bg-card p-4" aria-labelledby="by-category">
          <h3 id="by-category" className="text-sm font-semibold">
            By category
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">Tasks completed in this period.</p>
          <MeterRows
            empty="No completed tasks with a category yet."
            rows={data.categories.map((c) => ({
              key: c.name,
              label: (
                <>
                  {c.color ? <ColorDot color={c.color} /> : <span className="size-2 rounded-full border" />}
                  <span className="truncate">{c.name}</span>
                </>
              ),
              value: c.completed,
              max: maxCategory,
              right: `${c.completed} done · ${c.open} open`,
            }))}
          />
        </section>

        <section className="rounded-xl border bg-card p-4" aria-labelledby="estimates">
          <h3 id="estimates" className="text-sm font-semibold">
            Estimated vs actual time
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            Completed tasks with both an estimate and recorded time (focus sessions add time automatically).
          </p>
          {data.estimate.samples === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No tasks with both an estimate and actual time yet.</p>
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Estimated</dt>
                  <dd className="font-semibold">{formatMinutes(data.estimate.estimated)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Actual</dt>
                  <dd className="font-semibold">{formatMinutes(data.estimate.actual)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Within 25%</dt>
                  <dd className="font-semibold tabular">
                    {data.estimate.within} <span className="font-normal text-muted-foreground">of {data.estimate.samples}</span>
                  </dd>
                </div>
              </dl>
              {data.estimate.ratio !== null ? (
                <p className="mt-3 text-sm">
                  Work takes <span className="font-semibold">{Math.round(data.estimate.ratio * 100)}%</span> of the time you estimate.
                </p>
              ) : null}
              {data.estimate.overruns.length ? (
                <div className="mt-3">
                  <p className="mb-1 text-xs text-muted-foreground">Biggest overruns</p>
                  <ul className="space-y-1 text-sm">
                    {data.estimate.overruns.map((o) => (
                      <li key={o.title} className="flex justify-between gap-3">
                        <span className="truncate">{o.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular">
                          {formatMinutes(o.estimated)} → {formatMinutes(o.actual)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="rounded-xl border bg-card p-4" aria-labelledby="habit-consistency">
          <h3 id="habit-consistency" className="text-sm font-semibold">
            Habit consistency
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">Share of scheduled days completed in this period.</p>
          <MeterRows
            empty="No active habits."
            rows={data.habits.map((h) => ({
              key: h.name,
              label: (
                <>
                  <ColorDot color={h.color} />
                  <span className="truncate">{h.name}</span>
                </>
              ),
              value: h.rate,
              max: 1,
              right: `${Math.round(h.rate * 100)}% · ${h.done}/${h.scheduled}`,
            }))}
          />
        </section>

        <section className="rounded-xl border bg-card p-4" aria-labelledby="deadlines">
          <h3 id="deadlines" className="text-sm font-semibold">
            Deadlines met
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">Tasks that were due in this period.</p>
          {data.completion.due === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing was due in this period.</p>
          ) : (
            <>
              <div
                className="flex h-7 gap-0.5 overflow-hidden rounded-md text-[11px] font-medium"
                role="img"
                aria-label={`${data.completion.onTime} on time, ${data.completion.late} late, ${data.completion.due - data.completion.onTime - data.completion.late} not done`}
              >
                {[
                  { n: data.completion.onTime, cls: "bg-chart-1 text-white", label: "On time" },
                  { n: data.completion.late, cls: "bg-chart-2 text-black", label: "Late" },
                  { n: data.completion.due - data.completion.onTime - data.completion.late, cls: "bg-muted text-foreground", label: "Not done" },
                ]
                  .filter((s) => s.n > 0)
                  .map((s) => (
                    <span key={s.label} className={cn("flex items-center px-2", s.cls)} style={{ width: `${(s.n / data.completion.due) * 100}%` }}>
                      {(s.n / data.completion.due) * 100 >= 14 ? `${Math.round((s.n / data.completion.due) * 100)}%` : ""}
                    </span>
                  ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-chart-1" aria-hidden /> On time {data.completion.onTime}
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-chart-2" aria-hidden /> Late {data.completion.late}
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-muted ring-1 ring-border" aria-hidden /> Not done{" "}
                  {data.completion.due - data.completion.onTime - data.completion.late}
                </li>
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
