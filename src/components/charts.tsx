"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/components/ui";

/** Categorical slots from the validated reference palette (fixed order, never cycled). */
export const SERIES = ["#257de0", "#f47230", "#00b894"] as const;

export interface SeriesDef { key: string; label: string }

/**
 * Single-axis line chart. One measure per chart (no dual axes). 2px lines, recessive grid,
 * crosshair tooltip, a legend for ≥2 series and a table view for accessibility.
 */
export function LineSeries({ data, series, format, height = 220, zero, className, xLabel = "Day" }: {
  data: Record<string, number | null>[]; series: SeriesDef[]; format: (v: number) => string; height?: number; zero?: boolean; className?: string; xLabel?: string;
}) {
  const [table, setTable] = useState(false);
  return (
    <div className={className}>
      <div className="flex items-center gap-4 mb-2 text-xs text-ink-2">
        {series.length > 1 && series.map((s, i) => (
          <span key={s.key} className="flex items-center gap-1.5"><span className="inline-block w-3 h-[2px] rounded" style={{ background: SERIES[i] }} />{s.label}</span>
        ))}
        <button className="ml-auto text-muted underline-offset-2 hover:underline" onClick={() => setTable((t) => !t)}>{table ? "Chart" : "Table"}</button>
      </div>
      {table ? (
        <div className="max-h-[260px] overflow-auto text-xs border border-line rounded-md">
          <table className="w-full tabular">
            <thead className="sticky top-0 bg-paper-2"><tr><th className="text-left px-2 py-1">{xLabel}</th>{series.map((s) => <th key={s.key} className="text-right px-2 py-1">{s.label}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={String(d.day)} className="border-t border-line/60"><td className="px-2 py-1">{d.day}</td>{series.map((s) => <td key={s.key} className="text-right px-2 py-1">{d[s.key] == null ? "—" : format(d[s.key] as number)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ height }} className={cn(data.length < 2 && "grid place-items-center text-sm text-muted")}>
          {data.length < 2 ? "Charts fill in as days pass." : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#e4dfd4" strokeDasharray="0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#7a756a" }} tickLine={false} axisLine={{ stroke: "#d6d0c3" }} />
                <YAxis tickFormatter={(v) => format(v)} tick={{ fontSize: 11, fill: "#7a756a" }} tickLine={false} axisLine={false} width={64} />
                {zero && <ReferenceLine y={0} stroke="#9c968a" />}
                <Tooltip
                  cursor={{ stroke: "#9c968a", strokeWidth: 1 }}
                  content={({ active, payload, label }) => active && payload?.length ? (
                    <div className="bg-card border border-line rounded-md shadow-sm px-3 py-2 text-xs">
                      <div className="text-muted mb-1">{xLabel} {label}</div>
                      {payload.map((p) => {
                        const i = series.findIndex((s) => s.key === p.dataKey);
                        return <div key={String(p.dataKey)} className="flex items-center gap-2 tabular"><span className="inline-block w-2.5 h-[2px]" style={{ background: SERIES[i] }} /><span className="text-ink-2">{series[i]?.label}</span><span className="ml-auto pl-3 text-ink">{format(Number(p.value))}</span></div>;
                      })}
                    </div>
                  ) : null}
                />
                {series.map((s, i) => <Line key={s.key} type="monotone" dataKey={s.key} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} connectNulls />)}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  );
}

export const dollarsShort = (c: number) => {
  const d = c / 100;
  const a = Math.abs(d);
  return (d < 0 ? "−$" : "$") + (a >= 10000 ? `${Math.round(a / 1000)}k` : a >= 1000 ? `${(a / 1000).toFixed(1)}k` : Math.round(a).toString());
};
