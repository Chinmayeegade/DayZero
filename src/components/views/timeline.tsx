"use client";

import { useMemo, useState } from "react";
import { GitBranch, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { divergence, summarize, type TimelineSummary } from "@/engine/analysis";
import { fmt } from "@/engine/money";
import { indexAtDayStart } from "@/engine/simulation";
import type { DayRecord, Decision, SimState } from "@/engine/types";
import { describeAction } from "@/lib/client";
import { useEntitlement } from "@/lib/entitlement";
import { useSim } from "@/lib/store";
import { dollarsShort, LineSeries, SERIES } from "@/components/charts";
import { Button, Card, cn, Empty, inputCls, Modal, Pill, SectionTitle, sevDot } from "@/components/ui";
import { useWorld } from "@/components/workspace";

const METRICS: { k: keyof DayRecord; label: string; fmt: (v: number) => string; money?: boolean }[] = [
  { k: "businessCash", label: "Business cash", fmt: dollarsShort, money: true },
  { k: "personalCash", label: "Personal savings", fmt: dollarsShort, money: true },
  { k: "revenueToDate", label: "Net revenue to date", fmt: dollarsShort, money: true },
  { k: "energyEnd", label: "Energy", fmt: (v) => `${Math.round(v)}` },
  { k: "sleepMin", label: "Sleep (hours)", fmt: (v) => `${(v / 60).toFixed(1)}h` },
];

export function TimelineView() {
  const { sim, timeline, switchTimeline, renameTimeline, branchFrom: rawBranch, stateOf, skipped } = useSim();
  const { state, toast } = useWorld();
  const ent = useEntitlement();
  const tls = Object.values(sim!.timelines).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // Free tier: 3 lives per world — enforced only when Whop is configured (otherwise nothing can be purchased, so nothing is gated).
  const gated = ent.configured && !ent.premium && tls.length >= 3;
  const branchFrom = (...args: Parameters<typeof rawBranch>) => {
    if (gated) { toast(<span>Free worlds hold 3 parallel lives. <a className="underline" href="/pricing">Founder Studio</a> unlocks more.</span>); return false; }
    rawBranch(...args);
    return true;
  };
  const [cmp, setCmp] = useState<string>(() => tls.find((t) => t.id !== timeline!.id)?.id ?? "");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [fork, setFork] = useState<{ d: Decision; i: number } | null>(null);

  const days = groupByDay(timeline!.decisions);

  const forkWhatIf = (day: number) => {
    if (branchFrom(indexAtDayStart(timeline!.decisions, day), `What if… (from Day ${day})`)) toast(`New life branched at the start of Day ${day}. The original is preserved.`, "good");
  };

  return (
    <div>
      <SectionTitle eyebrow="Parallel lives" title="Change one decision. Keep the world.">
        <Button onClick={() => forkWhatIf(state.day)}><GitBranch size={15} /> Branch from today</Button>
      </SectionTitle>
      <p className="text-sm text-muted -mt-3 mb-5 max-w-2xl">Every branch replays the same seed, so suppliers, competitors and markets behave identically. Only your choices — and what they cause — differ.</p>
      {tls.length > 1 && <Card className="mb-5 overflow-hidden p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-2xl">Where the lives forked</h3>
          <span className="text-xs text-muted">Shared world seed · {sim!.config.seed}</span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {tls.filter((t) => t.parentId !== null).map((t) => {
            const parent = sim!.timelines[t.parentId ?? ""];
            const day = (parent?.decisions.slice(0, t.forkIndex ?? 0) ?? []).filter((decision) => decision.action.type === "end_day").length + 1;
            return <button type="button" key={t.id} aria-current={t.id === timeline!.id ? "true" : undefined} onClick={() => {
              if (t.id === timeline!.id) setCmp(parent?.id ?? "");
              else setCmp(t.id);
            }} className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-paper-2/50 p-3 text-left hover:border-accent">
              <svg aria-hidden="true" width="44" height="28" viewBox="0 0 44 28" className="shrink-0"><path d="M3 14h12c9 0 10-9 19-9h8M15 14c9 0 10 9 19 9h8" fill="none" stroke="currentColor" strokeWidth="2" className="timeline-fork-draw text-accent" /><circle cx="15" cy="14" r="3" className="fill-accent" /></svg>
              <span className="min-w-0"><span className="block text-xs text-muted">Day {day} · from {parent?.label ?? "Original life"}</span><span className="block truncate text-sm font-medium">{t.label}</span></span>
            </button>;
          })}
        </div>
      </Card>}

      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-5">
        <Card className="p-4 h-fit">
          <div className="eyebrow mb-2">Lives</div>
          {tls.map((t, i) => {
            const st = stateOf(t.id);
            return (
              <div key={t.id} className={cn("rounded-md px-3 py-2.5 mb-1", t.id === timeline!.id ? "bg-ink text-paper" : "hover:bg-paper-2")}>
                {renaming === t.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) renameTimeline(t.id, name.trim()); setRenaming(null); }}><input autoFocus className={cn(inputCls, "h-8 text-ink")} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setRenaming(null)} /></form>
                ) : (
                  <div className="flex items-center gap-2">
                    <button className="flex-1 text-left text-sm font-medium truncate" onClick={() => switchTimeline(t.id)}>{t.label}</button>
                    <button aria-label="Rename" onClick={() => { setRenaming(t.id); setName(t.label); }} className="opacity-60 hover:opacity-100"><Pencil size={12} /></button>
                  </div>
                )}
                <div className={cn("text-xs tabular", t.id === timeline!.id ? "text-paper/70" : "text-muted")}>
                  Day {st?.day ?? "?"} · biz {st ? fmt(st.business.balance) : "–"} · {i === 0 ? "original" : `from ${sim!.timelines[t.parentId ?? ""]?.label ?? "?"}`}
                </div>
                {(t.skipped?.length ?? 0) > 0 && <div className="text-[11px] mt-1 text-warn">{t.skipped!.length} replayed decision(s) no longer valid</div>}
              </div>
            );
          })}
        </Card>

        <div className="space-y-5">
          {skipped.length > 0 && (
            <Card className="p-4 border-warn/40 bg-warn-soft/40">
              <div className="text-sm font-medium">Some replayed decisions didn&apos;t apply in this life</div>
              <ul className="text-xs text-ink-2 mt-1 space-y-0.5">{skipped.slice(0, 6).map((x) => <li key={x.decisionId}>• {x.reason}</li>)}</ul>
            </Card>
          )}
          <Compare a={timeline!.id} b={cmp} setB={setCmp} options={tls.filter((t) => t.id !== timeline!.id)} />
          <Card className="p-5">
            <div className="eyebrow mb-3">Decisions in “{timeline!.label}”</div>
            {days.some((x) => x.items.length === 0) && <p className="text-xs text-muted mb-2">{days.filter((x) => x.items.length === 0).length} day(s) ran as planned with no new decisions (hidden).</p>}
            {days.length === 0 ? <Empty title="No decisions yet">Make choices on Today, then come back to test alternatives.</Empty> : days.filter((x) => x.items.length > 0).map(({ day, items }) => (
              <div key={day} className="border-t border-line/70 py-3 first:border-t-0">
                <div className="flex items-center gap-2 mb-1.5"><span className="eyebrow">Day {day}</span><button className="text-xs text-muted underline ml-auto" onClick={() => forkWhatIf(day)}>Relive from here</button></div>
                {items.length === 0 ? <div className="text-xs text-muted">Let the day run as planned.</div> : items.map(({ d, i }) => (
                  <div key={d.id} className="flex items-start gap-2 py-1 text-sm group">
                    <span className="text-muted">•</span>
                    <span className="flex-1">{describeAction(d.action, state)}{d.source === "natural_language" && <Pill className="ml-2">said</Pill>}{d.source === "demo_script" && <Pill className="ml-2">guided</Pill>}</span>
                    <button className="text-xs underline text-muted shrink-0" onClick={() => setFork({ d, i })}>What if not?</button>
                  </div>
                ))}
              </div>
            ))}
          </Card>
        </div>
      </div>

      <Modal open={!!fork} onClose={() => setFork(null)} title="Test a different choice">
        {fork && (
          <div className="space-y-3 text-sm">
            <p>On Day {fork.d.day || "?"} you chose: <b>{describeAction(fork.d.action, state)}</b></p>
            <Button className="w-full justify-start" onClick={() => { if (branchFrom(fork.i, `Without: ${describeAction(fork.d.action, state).slice(0, 40)}`, { replaceWith: null, replayRest: true })) toast("Branched: same world, that decision removed, everything else replayed.", "good"); setFork(null); }}>
              <Trash2 size={15} /> Remove it and replay everything else
            </Button>
            <Button className="w-full justify-start" onClick={() => { if (branchFrom(fork.i, `Rewind before Day ${fork.d.day} choice`)) toast("Rewound. You're now in a new life right before that choice.", "good"); setFork(null); }}>
              <RotateCcw size={15} /> Rewind to just before it and decide again
            </Button>
            <p className="text-xs text-muted">Both create a new life. Your original timeline is never changed.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function groupByDay(decisions: Decision[]) {
  const out: { day: number; items: { d: Decision; i: number }[] }[] = [];
  let day = 1;
  let cur: { d: Decision; i: number }[] = [];
  decisions.forEach((d, i) => {
    if (d.action.type === "end_day") { out.push({ day, items: cur }); cur = []; day++; }
    else cur.push({ d: { ...d, day }, i });
  });
  if (cur.length) out.push({ day, items: cur });
  return out.reverse();
}

function Compare({ a, b, setB, options }: { a: string; b: string; setB: (id: string) => void; options: { id: string; label: string }[] }) {
  const { sim, stateOf } = useSim();
  const { cfg } = useWorld();
  const [metric, setMetric] = useState(0);
  const sa = stateOf(a);
  const sb = b ? stateOf(b) : null;
  const ta = sim!.timelines[a];
  const tb = b ? sim!.timelines[b] : null;
  const data = useMemo(() => {
    if (!sa || !sb) return [];
    const m = METRICS[metric].k;
    const max = Math.max(sa.records.length, sb.records.length);
    return Array.from({ length: max }, (_, i) => ({ day: i + 1, a: (sa.records[i]?.[m] as number) ?? null, b: (sb.records[i]?.[m] as number) ?? null }));
  }, [sa, sb, metric]);
  if (!options.length || !sa) return <Card className="p-5"><div className="eyebrow mb-1">Compare lives</div><p className="text-sm text-muted">Create a branch to compare two versions of the same month side by side.</p></Card>;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="eyebrow">Compare</div>
        <span className="text-sm font-medium">{ta.label}</span><span className="text-muted text-sm">vs</span>
        <select aria-label="Compare against" className={cn(inputCls, "w-auto h-8")} value={b} onChange={(e) => setB(e.target.value)}>
          <option value="">Choose a life…</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>
      {sb && tb ? (<>
        <div className="mb-4 grid grid-cols-2 gap-3 rounded-lg bg-paper-2 p-4 text-sm">
          {[["Business cash difference", sb.business.balance - sa.business.balance], ["Personal cash difference", sb.personal.balance - sa.personal.balance]].map(([label, value]) => <div key={label}><div className="text-xs text-muted">{label}</div><div className="mt-1 font-serif text-2xl tabular">{Number(value) > 0 ? "+" : ""}{fmt(Number(value))}</div></div>)}
          {sa.business.balance === sb.business.balance && sa.personal.balance === sb.personal.balance && <p className="col-span-2 text-xs text-muted">Cash matches at these points. Compare recorded events below for consequences that have yet to change either ledger.</p>}
          {sa.day !== sb.day && <p className="col-span-2 text-xs text-muted">These lives are at different simulation days. Advance both to the same day for a like-for-like comparison.</p>}
        </div>
        <SummaryTable a={summarize(sa, cfg, ta.label)} b={summarize(sb, cfg, tb.label)} />
        <div className="flex flex-wrap gap-1 mt-5 mb-2">{METRICS.map((m, i) => <button key={m.k} onClick={() => setMetric(i)} className={cn("text-xs px-2.5 h-7 rounded-md", metric === i ? "bg-ink text-paper" : "bg-paper-2 text-ink-2")}>{m.label}</button>)}</div>
        <LineSeries data={data} series={[{ key: "a", label: ta.label }, { key: "b", label: tb.label }]} format={METRICS[metric].fmt} zero={METRICS[metric].money} />
        <Divergence sa={sa} sb={sb} la={ta.label} lb={tb.label} />
      </>) : <p className="text-sm text-muted">Pick another life to compare.</p>}
    </Card>
  );
}

function SummaryTable({ a, b }: { a: TimelineSummary; b: TimelineSummary }) {
  const rows: [string, (s: TimelineSummary) => number, (v: number) => string, boolean][] = [
    ["Business cash", (s) => s.businessCash, fmt, true],
    ["Personal savings", (s) => s.personalCash, fmt, true],
    ["Net revenue", (s) => s.revenue, fmt, true],
    ["Refunds", (s) => s.refunds, fmt, false],
    ["Ownership", (s) => s.ownershipPct, (v) => `${v.toFixed(1)}%`, true],
    ["Customers / orders", (s) => s.customers, String, true],
    ["Avg sleep", (s) => s.avgSleepH, (v) => `${v.toFixed(1)}h`, true],
    ["Avg business hours", (s) => s.avgBizH, (v) => `${v.toFixed(1)}h`, true],
    ["Commitments kept", (s) => s.commitmentsHonored, String, true],
    ["Commitments missed", (s) => s.commitmentsMissed, String, false],
    ["Open bugs", (s) => s.bugs, String, false],
  ];
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm tabular">
      <thead><tr className="text-xs text-muted text-left"><th className="py-1 font-normal" /><th className="font-normal text-right"><span className="inline-block w-3 h-[2px] align-middle mr-1.5" style={{ background: SERIES[0] }} />{a.label} (Day {a.day})</th><th className="font-normal text-right"><span className="inline-block w-3 h-[2px] align-middle mr-1.5" style={{ background: SERIES[1] }} />{b.label} (Day {b.day})</th><th className="font-normal text-right">Difference</th></tr></thead>
      <tbody>{rows.map(([l, f, fm, up]) => {
        const d = f(b) - f(a);
        const better = d === 0 ? null : (d > 0) === up;
        return <tr key={l} className="border-t border-line/60"><td className="py-1.5">{l}</td><td className="text-right">{fm(f(a))}</td><td className="text-right">{fm(f(b))}</td><td className={cn("text-right", better === true && "text-good", better === false && "text-bad")}>{d === 0 ? "—" : (d > 0 ? "+" : "") + fm(d)}</td></tr>;
      })}</tbody>
    </table></div>
  );
}

function Divergence({ sa, sb, la, lb }: { sa: SimState; sb: SimState; la: string; lb: string }) {
  const d = divergence(sa, sb);
  if (!d.onlyA.length && !d.onlyB.length) return <p className="text-sm text-muted mt-4">No notable events differ yet.</p>;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
      {([[la, d.onlyA], [lb, d.onlyB]] as const).map(([label, evs]) => (
        <div key={label}><div className="eyebrow mb-2">Only in “{label}”</div>
          {evs.length === 0 ? <div className="text-xs text-muted">Nothing unique.</div> : evs.map((e) => <div key={e.id} className="flex gap-2 text-sm py-1"><span className={cn(sevDot(e.severity), "mt-1.5")} /><span className="text-muted tabular w-11 shrink-0">D{e.day}</span><span>{e.title}</span></div>)}
        </div>
      ))}
    </div>
  );
}
