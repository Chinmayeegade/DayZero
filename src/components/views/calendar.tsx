"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { findConflicts } from "@/engine/schedule";
import { dayLabel, hhmm, hm, SIM_DAYS } from "@/engine/time";
import type { Block } from "@/engine/types";
import { Button, Card, cn, SectionTitle } from "@/components/ui";
import { useWorld } from "@/components/workspace";

const COLORS: Record<string, string> = {
  job: "bg-ink-2/85 text-paper", class: "bg-ink-2/85 text-paper", commute: "bg-line/60 text-ink-2", meal: "bg-paper-2 text-muted",
  build: "bg-accent/85 text-white", sales: "bg-accent/70 text-white", ops: "bg-accent/55 text-white", meeting: "bg-[#2c3a78] text-white",
  personal: "bg-good/80 text-white", exercise: "bg-good/55 text-white", rest: "bg-good/30 text-ink", household: "bg-line text-ink-2", study: "bg-ink-2/60 text-paper",
};

const START = hm(6);
const END = hm(25);
const PX = 0.7; // px per minute

export function CalendarView() {
  const { state, cfg } = useWorld();
  const [from, setFrom] = useState(Math.max(1, state.day - 1));
  const days = Array.from({ length: 7 }, (_, i) => from + i).filter((d) => d <= SIM_DAYS);
  // Future days aren't planned yet: show known commitments & meetings for them.
  const forDay = (d: number): (Block & { future?: boolean })[] => {
    if (d <= state.day) return state.blocks.filter((b) => b.day === d && b.status !== "cancelled");
    const known = state.blocks.filter((b) => b.day === d && b.status !== "cancelled");
    const cms = state.commitments.filter((c) => c.day === d && c.status === "pending" && !known.some((b) => b.commitmentId === c.id)).map((c) => ({ id: c.id, day: d, start: c.start, end: c.end, kind: "personal" as const, title: c.title, fixed: false, source: "commitment" as const, status: "planned" as const, future: true }));
    return [...known, ...cms];
  };
  const conflictIds = new Set(findConflicts(state).flat().map((b) => b.id));
  return (
    <div>
      <SectionTitle eyebrow="Calendar" title="Where the hours go">
        <Button size="sm" onClick={() => setFrom(Math.max(1, from - 7))} aria-label="Previous week"><ChevronLeft size={15} /></Button>
        <Button size="sm" onClick={() => setFrom(Math.min(SIM_DAYS - 6, from + 7))} aria-label="Next week"><ChevronRight size={15} /></Button>
      </SectionTitle>
      <Card className="overflow-x-auto">
        <div className="min-w-[860px] grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
          <div />
          {days.map((d) => (
            <div key={d} className={cn("px-2 py-3 border-b border-l border-line text-sm", d === state.day && "bg-accent-soft/50")}>
              <div className="eyebrow">Day {d}</div>
              <div className="font-medium">{dayLabel(cfg.startDate, d).replace(/,.*/, "")}</div>
            </div>
          ))}
          <div className="relative" style={{ height: (END - START) * PX }}>
            {Array.from({ length: Math.floor((END - START) / 120) + 1 }, (_, i) => START + i * 120).map((t) => <div key={t} className="absolute right-2 text-[10px] text-muted tabular -translate-y-1/2" style={{ top: (t - START) * PX }}>{hhmm(t).replace(":00", "")}</div>)}
          </div>
          {days.map((d) => (
            <div key={d} className={cn("relative border-l border-line", d < state.day && "bg-paper-2/30")} style={{ height: (END - START) * PX }}>
              {Array.from({ length: Math.floor((END - START) / 120) + 1 }, (_, i) => <div key={i} className="absolute inset-x-0 border-t border-line/50" style={{ top: i * 120 * PX }} />)}
              {forDay(d).map((b) => {
                const top = (Math.max(b.start, START) - START) * PX;
                const h = Math.max(14, (Math.min(b.end, END) - Math.max(b.start, START)) * PX);
                return (
                  <div key={b.id} title={`${b.title} ${hhmm(b.start)}–${hhmm(b.end)} (${b.status})`} className={cn("absolute left-1 right-1 rounded px-1.5 py-0.5 text-[10.5px] leading-tight overflow-hidden", COLORS[b.kind], (b.status === "missed" || b.status === "skipped") && "opacity-35 line-through", conflictIds.has(b.id) && "ring-2 ring-bad", "future" in b && b.future && "opacity-70 border border-dashed border-white")} style={{ top, height: h }}>
                    {b.title}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Card>
      <div className="flex flex-wrap gap-4 mt-4 text-xs text-muted">
        {[["Job / class", "bg-ink-2"], ["Business work", "bg-accent"], ["Meetings", "bg-[#2c3a78]"], ["People & health", "bg-good"]].map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", c)} />{l}</span>)}
        <span>Future days show only fixed plans — your work hours are laid out each morning.</span>
      </div>
    </div>
  );
}
