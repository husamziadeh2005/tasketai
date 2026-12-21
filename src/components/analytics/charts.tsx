"use client";

import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, Tooltip, XAxis, YAxis, BarChart, type TooltipContentProps } from "recharts";
import { Table2, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

export interface Column<T> {
  key: keyof T & string;
  label: string;
  format?: (v: T[keyof T], row: T) => string;
  align?: "left" | "right";
}

/** Titled chart with a toggle to an accessible data table (the chart's text alternative). */
export function ChartCard<T extends Record<string, unknown>>({
  title,
  description,
  legend,
  rows,
  columns,
  children,
  className,
}: {
  title: string;
  description?: string;
  legend?: { label: string; swatch: string; kind?: "bar" | "line" }[];
  rows: T[];
  columns: Column<T>[];
  children: React.ReactNode;
  className?: string;
}) {
  const [table, setTable] = useState(false);
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)} aria-label={title}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setTable((v) => !v)}
          aria-pressed={table}
          aria-label={table ? `Show ${title} as a chart` : `Show ${title} as a table`}
        >
          {table ? <BarChart3 /> : <Table2 />} {table ? "Chart" : "Table"}
        </Button>
      </div>
      {legend && legend.length > 1 && !table ? (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span
                className={l.kind === "line" ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[3px]"}
                style={{ background: l.swatch }}
                aria-hidden
              />
              {l.label}
            </li>
          ))}
        </ul>
      ) : null}
      {table ? (
        <div className="max-h-72 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={cn("px-3 py-1.5 text-xs font-medium text-muted-foreground", c.align === "right" ? "text-right" : "text-left")}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-1.5 tabular", c.align === "right" ? "text-right" : "text-left")}>
                      {c.format ? c.format(r[c.key], r) : String(r[c.key] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

function TooltipBox({
  active,
  payload,
  label,
  labelFormat,
  valueFormat,
}: TooltipContentProps<number, string> & { labelFormat?: (l: string) => string; valueFormat?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{labelFormat ? labelFormat(String(label)) : String(label)}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2 text-muted-foreground">
          <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden />
          {p.name}
          <span className="ml-auto pl-3 font-medium text-foreground tabular">{valueFormat ? valueFormat(Number(p.value)) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

/** Completed (columns) and created (line) per period, on one axis: both are task counts. */
export function ThroughputChart({
  data,
  labelFormat,
}: {
  data: { label: string; completed: number; created: number }[];
  labelFormat: (l: string) => string;
}) {
  return (
    <ComposedChart responsive data={data} style={{ width: "100%", height: 220 }} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey="label" tickFormatter={labelFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={16} />
      <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={40} />
      <Tooltip
        cursor={{ fill: "var(--muted)", opacity: 0.6 }}
        content={(p) => <TooltipBox {...(p as TooltipContentProps<number, string>)} labelFormat={labelFormat} />}
      />
      <Bar dataKey="completed" name="Completed" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} />
      <Line
        dataKey="created"
        name="Created"
        stroke="var(--chart-2)"
        strokeWidth={2}
        dot={false}
        activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
        type="monotone"
      />
    </ComposedChart>
  );
}

/** One series as columns. */
export function ColumnChart({
  data,
  name,
  labelFormat,
  valueFormat,
  height = 200,
}: {
  data: { label: string; value: number }[];
  name: string;
  labelFormat: (l: string) => string;
  valueFormat?: (v: number) => string;
  height?: number;
}) {
  return (
    <BarChart responsive data={data} style={{ width: "100%", height }} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey="label" tickFormatter={labelFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={16} />
      <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={valueFormat} />
      <Tooltip
        cursor={{ fill: "var(--muted)", opacity: 0.6 }}
        content={(p) => <TooltipBox {...(p as TooltipContentProps<number, string>)} labelFormat={labelFormat} valueFormat={valueFormat} />}
      />
      <Bar dataKey="value" name={name} fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} />
    </BarChart>
  );
}

/** One series as a line (change over time). */
export function TrendLine({
  data,
  name,
  labelFormat,
  color = "var(--chart-1)",
  height = 200,
}: {
  data: { label: string; value: number }[];
  name: string;
  labelFormat: (l: string) => string;
  color?: string;
  height?: number;
}) {
  return (
    <LineChart responsive data={data} style={{ width: "100%", height }} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey="label" tickFormatter={labelFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={16} />
      <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={40} />
      <Tooltip
        cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
        content={(p) => <TooltipBox {...(p as TooltipContentProps<number, string>)} labelFormat={labelFormat} />}
      />
      <Line
        dataKey="value"
        name={name}
        stroke={color}
        strokeWidth={2}
        dot={false}
        activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
        type="monotone"
      />
    </LineChart>
  );
}
