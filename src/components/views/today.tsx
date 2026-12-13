"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Bed, Briefcase, CalendarClock, Loader2, Megaphone, MessageSquare, Package, Plus, Rocket, Send, Users, Wallet } from "lucide-react";
import { validateAction } from "@/engine/actions";
import { fmt } from "@/engine/money";
import type { Interpretation } from "@/engine/nl";
import { housingCosts } from "@/engine/housing";
import { dayBlocks, findConflicts } from "@/engine/schedule";
import { dateForDay, fmtDuration, hhmm, hm } from "@/engine/time";
import type { Block, BlockKind } from "@/engine/types";
import { describeAction, interpret } from "@/lib/client";
import { useSim } from "@/lib/store";
import { AddBlockForm, MarketingForm, MeetingForm, OrderInventoryForm, RescheduleForm, TransferForm } from "@/components/forms";
import { Button, Card, cn, Pill, sevDot } from "@/components/ui";
import { useWorld } from "@/components/workspace";
import { DailyExperience } from "@/components/daily-experience";
import { dailyBurn, grossMarginPct, ownershipPct, payingCustomers, revenue, runwayDays, totalExpenses } from "@/engine/metrics";

const KIND_STYLE: Record<BlockKind, string> = {
  job: "border-l-ink-2 bg-paper-2/50", class: "border-l-ink-2 bg-paper-2/50", commute: "border-l-line", meal: "border-l-line",
  build: "border-l-accent", sales: "border-l-accent", ops: "border-l-accent", meeting: "border-l-[#2c3a78] bg-[#eef0f8]",
  personal: "border-l-good bg-good-soft/40", exercise: "border-l-good", rest: "border-l-good", household: "border-l-line", study: "border-l-ink-2",
};

export function TodayView() {
  const { state, cfg, go, run } = useWorld();
  const { status } = useSim();
  const [form, setForm] = useState<null | "order" | "marketing" | "transfer" | "meeting" | "block">(null);
  const [resched, setResched] = useState<string | null>(null);
  const blocks = dayBlocks(state).filter((b) => b.status !== "cancelled");
  const conflicts = findConflicts(state);
  const conflictIds = new Set(conflicts.flat().map((b) => b.id));
  const bedtime = Number(state.flags[`bedtime_${state.day}`] ?? state.bedtime);
  const last = state.records[state.records.length - 1];
  const unread = state.messages.filter((m) => !m.handled && m.day <= state.day).slice(-4).reverse();
  const openOffers = state.offers.filter((o) => o.status === "open");
  const upcoming = state.blocks.filter((b) => b.kind === "meeting" && b.status === "planned" && b.day > state.day && b.day <= state.day + 5).sort((a, b) => a.day - b.day || a.start - b.start);
  const yesterday = state.events.filter((e) => e.day === state.day - 1 && e.severity !== "info").slice(-5);
  const todayEvents = state.events.filter((e) => e.day === state.day && e.actor === "founder").slice(-4);
  const housing = housingCosts(state, cfg);
  const rentDays = (() => { for (let d = state.day; d <= Math.min(30, state.day + 7); d++) if (housing.rent > 0 && dateForDay(cfg.startDate, d).getUTCDate() === housing.rentDueDom) return d; return null; })();
  const lateOrders = state.orders.filter((o) => ["preorder", "backordered", "paid"].includes(o.status) && o.promisedDay < state.day).length;
  const mvp = cfg.business.venture ? state.features[0] : state.features.find((f) => f.name.startsWith("MVP"));
  const stock = cfg.business.venture ? cfg.business.venture.revenue === "stock" : cfg.business.archetype !== "tech";
  const hour = Math.floor(state.wake / 60);
  const nextMeeting = state.blocks.filter((b) => b.kind === "meeting" && b.status === "planned" && b.stakeholderId && state.stakeholders.some((person) => person.id === b.stakeholderId && person.kind === "business") && b.day >= state.day).sort((a, b) => a.day - b.day || a.start - b.start)[0];
  const runway = state.records.length ? runwayDays(state) : null;
  const businessPriorities = [
    ...(lateOrders ? [{ label: `${lateOrders} orders are past their promised date`, view: "business" as const }] : []),
    ...(openOffers.length ? [{ label: `Review ${openOffers.length} open offer${openOffers.length > 1 ? "s" : ""}`, view: "inbox" as const }] : []),
    ...(nextMeeting ? [{ label: `${nextMeeting.title} · Day ${nextMeeting.day}, ${hhmm(nextMeeting.start)}`, view: "calendar" as const }] : []),
    ...(mvp && !mvp.shippedDay ? [{ label: `${mvp.name} · ${Math.max(0, mvp.hoursNeeded - mvp.hoursDone).toFixed(1)} focused hours left`, view: "lab" as const }] : []),
    ...(state.inventory.lots.some((lot) => lot.etaDay !== lot.originalEtaDay && lot.status !== "arrived") ? [{ label: "Review revised supplier delivery dates", view: "business" as const }] : []),
    ...(state.business.balance < 0 ? [{ label: "Business cash is below zero", view: "business" as const }] : []),
  ];

  const briefing = useMemo(() => {
    const lines: { tone: "good" | "warning" | "critical" | "info"; text: string }[] = [];
    if (last) lines.push({ tone: last.sleepMin < 360 ? "critical" : last.sleepMin < 420 ? "warning" : "good", text: `You slept ${(last.sleepMin / 60).toFixed(1)} hours. Energy ${state.energy}/100.` });
    else lines.push({ tone: "info", text: `Day one. Energy ${state.energy}/100.` });
    if (conflicts.length) lines.push({ tone: "critical", text: `${conflicts.length} scheduling conflict${conflicts.length > 1 ? "s" : ""} today — decide before the day decides for you.` });
    if (rentDays) lines.push({ tone: state.personal.balance < housing.rent + cfg.founder.emergencyReserve ? "warning" : "info", text: `Rent of ${fmt(housing.rent)} is due ${rentDays === state.day ? "today" : `on Day ${rentDays}`}. Savings: ${fmt(state.personal.balance)}.` });
    if (lateOrders) lines.push({ tone: "critical", text: `${lateOrders} order${lateOrders > 1 ? "s are" : " is"} past the promised ship date.` });
    if (state.business.balance < 0) lines.push({ tone: "critical", text: `The business account is negative (${fmt(state.business.balance)}).` });
    for (const l of state.inventory.lots.filter((x) => x.status === "in_production")) lines.push({ tone: l.etaDay !== l.originalEtaDay ? "warning" : "info", text: `${l.units} units in production — ETA Day ${l.etaDay}${l.etaDay !== l.originalEtaDay ? ` (was Day ${l.originalEtaDay})` : ""}. ${fmt(l.balanceDueCents)} due on arrival.` });
    if (mvp && !mvp.shippedDay) lines.push({ tone: "info", text: `${mvp.name}: ${Math.round((mvp.hoursDone / mvp.hoursNeeded) * 100)}% (${mvp.hoursDone.toFixed(1)} of ${mvp.hoursNeeded} focused hours).` });
    if (openOffers.length) lines.push({ tone: "good", text: `${openOffers.length} open offer${openOffers.length > 1 ? "s" : ""} waiting for your answer.` });
    return lines;
  }, [last, state, conflicts.length, rentDays, lateOrders, mvp, openOffers.length, cfg, housing.rent]);

  return (
    <div className="space-y-6">
      <section aria-labelledby="company-heading" className="overflow-hidden rounded-xl bg-[#182125] p-5 text-white sm:p-8">
        <div className="eyebrow text-white/70">Company briefing · Day {state.day} of 30</div>
        <h1 id="company-heading" className="mt-2 font-serif text-4xl sm:text-5xl">{cfg.business.name}</h1>
        <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4 border-y border-white/20 py-4 md:grid-cols-4">
          {[["Business cash", fmt(state.business.balance)], ["Net revenue", fmt(revenue(state))], ["Estimated gross margin", `${grossMarginPct(state, cfg)}%`], ["Business runway", runway === null ? state.records.length ? "No net burn" : "Pending first day" : `${Math.max(0, runway)} days`]].map(([label, value]) => <div key={label}><div className="text-xs text-white/70">{label}</div><div className="mt-1 font-serif text-2xl tabular sm:text-3xl">{value}</div></div>)}
        </div>
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/75">
          <div><dt className="inline">Expenses </dt><dd className="inline text-white">{fmt(totalExpenses(state))}</dd></div>
          {state.records.length > 0 && <div><dt className="inline">Daily net burn </dt><dd className="inline text-white">{fmt(dailyBurn(state))}</dd></div>}
          <div><dt className="inline">{stock ? "Inventory" : "Paying customers"} </dt><dd className="inline text-white">{stock ? state.inventory.onHand : payingCustomers(state)}</dd></div>
          <div><dt className="inline">Founder ownership </dt><dd className="inline text-white">{ownershipPct(state).toFixed(1)}%</dd></div>
        </dl>
        <h2 className="mt-6 text-sm font-semibold">{state.ended ? "Month complete" : "What needs your attention"}</h2>
        {!state.ended && (businessPriorities.length ? <ul className="mt-2 divide-y divide-white/15">{businessPriorities.map((item) => <li key={item.label}><button type="button" onClick={() => go(item.view)} className="flex w-full items-center justify-between gap-3 rounded py-2 text-left text-sm hover:underline focus-visible:outline-2"><span>{item.label}</span><ArrowRight size={15} aria-hidden="true" /></button></li>)}</ul> : <p className="mt-2 text-sm text-white/70">No urgent business items. Use today to test a customer or product assumption.</p>)}
      </section>
      {!state.ended && <Composer />}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6">
        <Card className="p-6">
          <div className="eyebrow">{hhmm(state.wake)} · Morning briefing</div>
          <h2 className="font-serif text-[40px] leading-[1.05] mt-2">{state.ended ? "The month is over." : hour < 6 ? "It's early." : "Good morning."}</h2>
          <ul className="mt-5 space-y-2.5">
            {briefing.map((l, i) => <li key={i} className="flex items-start gap-3 text-[15px]"><span className={cn(sevDot(l.tone), "mt-2")} />{l.text}</li>)}
          </ul>
          {yesterday.length > 0 && (
            <div className="mt-6 pt-5 border-t border-line">
              <div className="eyebrow mb-2">Since yesterday</div>
              <ul className="space-y-1.5">{yesterday.map((e) => <li key={e.id} className="text-sm text-ink-2 flex gap-2"><span className={cn(sevDot(e.severity), "mt-1.5")} />{e.title}</li>)}</ul>
            </div>
          )}
        </Card>
        <Card className="p-5">
          <div className="eyebrow mb-3">Messages</div>
          {unread.length === 0 && <div className="text-sm text-muted">Inbox zero. Enjoy it.</div>}
          <ul className="space-y-3">
            {unread.map((m) => {
              const from = state.stakeholders.find((s) => s.id === m.fromId)?.name ?? "DAYZERO";
              return <li key={m.id}><button onClick={() => go("inbox")} className="text-left w-full"><div className="text-sm font-medium truncate">{from}</div><div className="text-sm text-muted truncate">{m.subject}</div></button></li>;
            })}
          </ul>
          <Button variant="quiet" size="sm" className="mt-3 px-0" onClick={() => go("inbox")}>Open inbox <ArrowRight size={14} /></Button>
          {upcoming.length > 0 && (
            <div className="mt-4 pt-4 border-t border-line">
              <div className="eyebrow mb-2">Coming up</div>
              {upcoming.slice(0, 3).map((b) => <div key={b.id} className="text-sm py-1"><span className="text-muted tabular">Day {b.day} {hhmm(b.start)}</span> · {b.title}</div>)}
            </div>
          )}
        </Card>
      </div>

      {conflicts.length > 0 && !state.ended && (
        <Card className="p-5 border-bad/40 bg-bad-soft/30">
          <div className="flex items-center gap-2 text-bad font-medium"><AlertTriangle size={17} /> You can&apos;t be in two places at once</div>
          <p className="text-sm text-ink-2 mt-1">If you don&apos;t choose, you&apos;ll default to the higher-stakes obligation and the other will be missed — without notice.</p>
          <div className="mt-4 space-y-4">
            {conflicts.map(([a, b]) => (
              <div key={a.id + b.id} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[a, b].map((x) => <ConflictSide key={x.id} b={x} onReschedule={setResched} />)}
              </div>
            ))}
          </div>
        </Card>
      )}

      <DailyExperience key={cfg.id + "-" + state.day} briefing={briefing.map((line) => line.text)} />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="eyebrow">Your day</div>
              <div className="text-sm text-muted mt-1 tabular">Awake {hhmm(state.wake)} – {hhmm(bedtime)} · {fmtDuration(24 * 60 - (bedtime - state.wake))} of sleep planned</div>
            </div>
            {!state.ended && <Button size="sm" onClick={() => setForm("block")}><Plus size={14} /> Add</Button>}
          </div>
          <ol className="relative">
            {blocks.map((b) => <BlockRow key={b.id} b={b} conflict={conflictIds.has(b.id)} onReschedule={setResched} />)}
            <li className="flex items-center gap-4 py-3 text-sm text-muted"><span className="w-[70px] tabular">{hhmm(bedtime)}</span><Bed size={15} /> Sleep</li>
          </ol>
        </Card>

        <div className="space-y-6">
          {!state.ended && (
            <Card className="p-5">
              <div className="eyebrow mb-3">Decisions</div>
              <div className="grid grid-cols-2 gap-2">
                {stock && <Button size="sm" onClick={() => setForm("order")}><Package size={14} /> Order stock</Button>}
                {state.product.salesMode === "none" && stock && <Button size="sm" onClick={() => run({ type: "launch_sales", mode: "preorder", promisedShipDays: 14 })}><Rocket size={14} /> Preorders</Button>}
                {state.product.salesMode === "none" && stock && state.inventory.onHand > 0 && <Button size="sm" onClick={() => run({ type: "launch_sales", mode: "in_stock" })}><Rocket size={14} /> Sell stock</Button>}
                {state.product.salesMode === "none" && !stock && cfg.business.archetype !== "tech" && <Button size="sm" onClick={() => run({ type: "launch_sales", mode: "in_stock" })}><Rocket size={14} /> Open bookings</Button>}
                {state.product.salesMode === "none" && cfg.business.archetype === "tech" && <Button size="sm" disabled={!!mvp && !mvp.shippedDay} onClick={() => run({ type: "launch_sales", mode: "subscription" })}><Rocket size={14} /> Launch</Button>}
                <Button size="sm" onClick={() => setForm("marketing")}><Megaphone size={14} /> Marketing</Button>
                <Button size="sm" onClick={() => setForm("meeting")}><Users size={14} /> Meet someone</Button>
                <Button size="sm" onClick={() => setForm("transfer")}><Wallet size={14} /> Move money</Button>
                {state.employed && <Button size="sm" onClick={() => run({ type: "set_employment", change: state.jobHoursReduced ? "restore_hours" : "reduce_hours" })}><Briefcase size={14} /> {state.jobHoursReduced ? "Full hours" : "Cut job hours"}</Button>}
              </div>
              <div className="mt-4">
                <div className="text-[13px] font-medium mb-2">How hard are you working this week?</div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-paper-2 rounded-lg">
                  {(["sustainable", "push", "crunch"] as const).map((m) => (
                    <button key={m} onClick={() => state.workMode !== m && run({ type: "set_work_mode", mode: m })} className={cn("h-8 rounded-md text-[13px] capitalize", state.workMode === m ? "bg-card shadow-sm font-medium" : "text-muted")}>{m}</button>
                  ))}
                </div>
                <p className="text-xs text-muted mt-2">{state.workMode === "crunch" ? "Later nights, more hours. Output per hour falls as sleep debt grows." : state.workMode === "push" ? "Evenings and weekends go to the business." : "Steady hours and protected sleep."} Takes effect from tomorrow&apos;s plan.</p>
              </div>
            </Card>
          )}
          {todayEvents.length > 0 && (
            <Card className="p-5">
              <div className="eyebrow mb-2">Today you decided</div>
              <ul className="space-y-1.5">{todayEvents.map((e) => <li key={e.id} className="text-sm">{e.title}</li>)}</ul>
            </Card>
          )}
          <p className="text-xs text-muted px-1">{status?.llm ? "People in your world are voiced by AI; every number is computed by the engine." : "AI is not configured, so people respond through DAYZERO's deterministic offline agents."}</p>
        </div>
      </div>

      {form === "order" && <OrderInventoryForm open onClose={() => setForm(null)} />}
      {form === "marketing" && <MarketingForm open onClose={() => setForm(null)} />}
      {form === "transfer" && <TransferForm open onClose={() => setForm(null)} />}
      {form === "meeting" && <MeetingForm open onClose={() => setForm(null)} />}
      {form === "block" && <AddBlockForm open onClose={() => setForm(null)} defaultStart={hm(19)} />}
      {resched && <RescheduleForm commitmentId={resched} onClose={() => setResched(null)} />}
    </div>
  );
}

function BlockRow({ b, conflict, onReschedule }: { b: Block; conflict: boolean; onReschedule: (id: string) => void }) {
  const { state, run } = useWorld();
  const [open, setOpen] = useState(false);
  const who = b.stakeholderId ? state.stakeholders.find((s) => s.id === b.stakeholderId) : undefined;
  const done = b.status !== "planned";
  return (
    <li className={cn("group flex items-stretch gap-4 py-1", done && "opacity-50")}>
      <span className="w-[70px] shrink-0 tabular text-sm text-muted pt-2.5">{hhmm(b.start)}</span>
      <div className={cn("flex-1 min-w-0 border-l-[3px] rounded-r-md px-3 py-2", KIND_STYLE[b.kind], conflict && "!border-l-bad !bg-bad-soft/60")}>
        <button className="w-full text-left" onClick={() => !state.ended && setOpen((o) => !o)}>
          <div className="flex items-baseline gap-2">
            <span className={cn("text-[14.5px] truncate", conflict && "text-bad font-medium")}>{b.title}</span>
            <span className="ml-auto text-xs text-muted tabular shrink-0">{fmtDuration(b.end - b.start)}</span>
          </div>
          <div className="text-xs text-muted mt-0.5 flex gap-2">
            {b.status !== "planned" && <span className="capitalize">{b.status}</span>}
            {b.source === "opportunity" && <span>Invitation</span>}
            {who && <span>{who.name}</span>}
            {conflict && <span className="text-bad">Overlaps another obligation</span>}
          </div>
        </button>
        {open && b.status === "planned" && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {b.commitmentId ? (
              <>
                <Button size="sm" onClick={() => onReschedule(b.commitmentId!)}>Ask to reschedule</Button>
                <Button size="sm" onClick={() => run({ type: "cancel_commitment", commitmentId: b.commitmentId!, notify: true })}>Cancel with notice</Button>
              </>
            ) : (
              <>
                {!b.fixed && b.kind !== "meeting" && <Button size="sm" onClick={() => run({ type: "move_block", blockId: b.id, start: b.start + 60 })}>Push 1h later</Button>}
                <Button size="sm" onClick={() => run({ type: "skip_block", blockId: b.id })}>Skip</Button>
                {state.team.length > 0 && ["build", "sales", "ops"].includes(b.kind) && <Button size="sm" onClick={() => run({ type: "delegate_block", blockId: b.id, toId: state.team[0].id })}>Delegate to {state.team[0].name}</Button>}
                {b.kind === "household" && state.stakeholders.some((s) => s.role === "roommate") && <Button size="sm" onClick={() => run({ type: "delegate_block", blockId: b.id, toId: state.stakeholders.find((s) => s.role === "roommate")!.id })}>Ask roommate</Button>}
              </>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function ConflictSide({ b, onReschedule }: { b: Block; onReschedule: (id: string) => void }) {
  const { state, run } = useWorld();
  const who = b.stakeholderId ? state.stakeholders.find((s) => s.id === b.stakeholderId) : undefined;
  return (
    <div className="bg-card border border-line rounded-lg p-3">
      <div className="text-xs text-muted tabular">{hhmm(b.start)}–{hhmm(b.end)}</div>
      <div className="font-medium text-[15px]">{b.title}</div>
      {who && <div className="text-xs text-muted">{who.title}</div>}
      <div className="flex flex-wrap gap-1.5 mt-2.5">
        {b.commitmentId ? (
          <>
            <Button size="sm" onClick={() => onReschedule(b.commitmentId!)}><CalendarClock size={13} /> Reschedule</Button>
            <Button size="sm" onClick={() => run({ type: "cancel_commitment", commitmentId: b.commitmentId!, notify: true })}>Cancel with notice</Button>
          </>
        ) : b.kind === "job" || b.kind === "class" ? (
          <Button size="sm" onClick={() => run({ type: "skip_block", blockId: b.id })}>Skip {b.kind === "job" ? "work" : "class"} for this</Button>
        ) : (
          <Button size="sm" onClick={() => run({ type: "skip_block", blockId: b.id })}>Decline / skip</Button>
        )}
        {b.kind === "meeting" && b.stakeholderId && <MoveMeeting b={b} />}
      </div>
    </div>
  );
}

function MoveMeeting({ b }: { b: Block }) {
  const { run } = useWorld();
  return <Button size="sm" variant="quiet" onClick={() => run({ type: "move_block", blockId: b.id, start: b.start + 60 })}>Try an hour later</Button>;
}

function Composer() {
  const { state, cfg, run } = useWorld();
  const { status } = useSim();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Interpretation | null>(null);
  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setResult(await interpret(text, state, cfg, !!status?.llm));
    setBusy(false);
  };
  return (
    <Card className="p-5">
      <label htmlFor="decision-composer" className="eyebrow mb-2 flex items-center gap-2"><MessageSquare size={12} aria-hidden="true" /> Decide in your own words</label>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex gap-2">
        <input id="decision-composer" data-testid="composer" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. move Maya's dinner to Day 7 at 7pm" className="min-w-0 flex-1 h-10 rounded-md border border-line bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
        <Button type="submit" variant="primary" disabled={busy} aria-label="Interpret">{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}</Button>
      </form>
      {result && (
        <div className="mt-3 space-y-2">
          {result.clarification && <div className="text-sm bg-paper-2 rounded-md px-3 py-2">{result.clarification}</div>}
          {result.notice && <p role="status" className="text-xs text-muted">{result.notice}</p>}
          {result.actions.map((a, i) => {
            const v = validateAction(state, cfg, a);
            return (
              <div key={i} className="border border-line rounded-md p-3">
                <div className="text-sm font-medium">{describeAction(a, state)}</div>
                {v.errors.map((e) => <div key={e} className="text-xs text-bad mt-1">{e}</div>)}
                {v.warnings.map((e) => <div key={e} className="text-xs text-warn mt-1">{e}</div>)}
                <div className="flex gap-2 mt-2">
                  <Button size="sm" variant="primary" disabled={!v.ok} onClick={async () => { if (await run(a, { source: "natural_language", note: text })) { setResult(null); setText(""); } }}>Confirm</Button>
                  <Button size="sm" variant="quiet" onClick={() => setResult(null)}>Discard</Button>
                </div>
              </div>
            );
          })}
          <div className="text-[11px] text-muted">Interpreted by {result.mode === "llm" ? "AI" : "rules"} · validated by the engine before anything changes</div>
        </div>
      )}
    </Card>
  );
}

export { Pill };
