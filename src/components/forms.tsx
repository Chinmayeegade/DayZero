"use client";

import { useState } from "react";
import { availability, validateAction, type Action } from "@/engine/actions";
import { dollars, fmt } from "@/engine/money";
import { hhmm, hm, isWeekend, SIM_DAYS, dayLabel } from "@/engine/time";
import type { MeetingPurpose } from "@/engine/types";
import { Button, Field, inputCls, Modal } from "@/components/ui";
import { useWorld } from "@/components/workspace";

function Validation({ a }: { a: Action | null }) {
  const { state, cfg } = useWorld();
  if (!a) return null;
  const v = validateAction(state, cfg, a);
  if (v.ok && !v.warnings.length) return <div className="text-xs text-good">Valid — ready to commit.</div>;
  return (
    <ul className="space-y-1">
      {v.errors.map((e) => <li key={e} className="text-xs text-bad">{e}</li>)}
      {v.warnings.map((e) => <li key={e} className="text-xs text-warn">{e}</li>)}
    </ul>
  );
}

const times = (from: number, to: number, step = 30) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

export function TimeSelect({ value, onChange, from = hm(6), to = hm(26) }: { value: number; onChange: (v: number) => void; from?: number; to?: number }) {
  return <select className={inputCls} value={value} onChange={(e) => onChange(parseInt(e.target.value))}>{times(from, to).map((t) => <option key={t} value={t}>{hhmm(t)}</option>)}</select>;
}

export function DaySelect({ value, onChange, min }: { value: number; onChange: (v: number) => void; min?: number }) {
  const { state, cfg } = useWorld();
  const days = Array.from({ length: SIM_DAYS - (min ?? state.day) + 1 }, (_, i) => (min ?? state.day) + i);
  return <select className={inputCls} value={value} onChange={(e) => onChange(parseInt(e.target.value))}>{days.map((d) => <option key={d} value={d}>Day {d} · {dayLabel(cfg.startDate, d).split(",")[0]}{isWeekend(cfg.startDate, d) ? " (weekend)" : ""}</option>)}</select>;
}

export function OrderInventoryForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, run } = useWorld();
  const suppliers = state.stakeholders.filter((s) => s.supplier);
  const [sid, setSid] = useState(suppliers[0]?.id ?? "");
  const sup = suppliers.find((s) => s.id === sid)?.supplier;
  const [units, setUnits] = useState(sup?.moq ?? 100);
  const [expedite, setExpedite] = useState(false);
  const a: Action | null = sid ? { type: "order_inventory", supplierId: sid, units, expedite } : null;
  const unit = sup ? Math.round(sup.unitCostCents * (expedite ? 1 + sup.expediteFeePct / 100 : 1)) : 0;
  return (
    <Modal open={open} onClose={onClose} title="Order inventory">
      <div className="space-y-4">
        <div className="grid gap-2">
          {suppliers.map((s) => (
            <button key={s.id} onClick={() => { setSid(s.id); setUnits(s.supplier!.moq); }} className={`text-left border rounded-lg p-3 ${sid === s.id ? "border-ink" : "border-line"}`}>
              <div className="font-medium text-sm">{s.name}</div>
              <div className="text-xs text-muted">{s.supplier!.location} · {fmt(s.supplier!.unitCostCents)}/unit · MOQ {s.supplier!.moq} · {s.supplier!.leadDays}-day lead · {s.supplier!.depositPct}% deposit</div>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Units"><input type="number" className={inputCls} value={units} min={1} onChange={(e) => setUnits(Math.max(1, parseInt(e.target.value) || 0))} /></Field>
          <Field label="Rush production"><select className={inputCls} value={expedite ? "y" : "n"} onChange={(e) => setExpedite(e.target.value === "y")}><option value="n">Standard</option><option value="y">Expedite (+{sup?.expediteFeePct}%)</option></select></Field>
        </div>
        {sup && <div className="text-sm tabular bg-paper-2/60 rounded-md p-3">Total {fmt(unit * units)} · deposit now {fmt(Math.round((unit * units * sup.depositPct) / 100))} · ETA Day {state.day + (expedite ? Math.max(2, Math.round(sup.leadDays * 0.6)) : sup.leadDays)} (if nothing goes wrong)</div>}
        <Validation a={a} />
        <div className="flex justify-end"><Button variant="primary" disabled={!a} onClick={async () => { if (a && (await run(a))) onClose(); }}>Place order</Button></div>
      </div>
    </Modal>
  );
}

export function MarketingForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run } = useWorld();
  const [channel, setChannel] = useState<"social_ads" | "creator" | "content" | "community">("social_ads");
  const [budget, setBudget] = useState(300);
  const a: Action = { type: "run_marketing", channel, budgetCents: dollars(budget) };
  return (
    <Modal open={open} onClose={onClose} title="Run marketing">
      <div className="space-y-4">
        <Field label="Channel"><select className={inputCls} value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}><option value="social_ads">Social ads</option><option value="creator">Creator / influencer</option><option value="content">Content</option><option value="community">Community</option></select></Field>
        <Field label="Budget ($)" hint="Reach builds over 3 days with diminishing returns. Lead cost is a simulation assumption."><input type="number" className={inputCls} value={budget} onChange={(e) => setBudget(Math.max(0, parseInt(e.target.value) || 0))} /></Field>
        <Validation a={a} />
        <div className="flex justify-end"><Button variant="primary" onClick={async () => { if (await run(a)) onClose(); }}>Launch campaign</Button></div>
      </div>
    </Modal>
  );
}

export function TransferForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, run } = useWorld();
  const [dir, setDir] = useState<"in" | "out">("in");
  const [amt, setAmt] = useState(1000);
  const a: Action = dir === "in" ? { type: "transfer_to_business", amountCents: dollars(amt) } : { type: "owner_draw", amountCents: dollars(amt) };
  return (
    <Modal open={open} onClose={onClose} title="Move money">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <Button variant={dir === "in" ? "primary" : "outline"} onClick={() => setDir("in")}>Savings → Business</Button>
          <Button variant={dir === "out" ? "primary" : "outline"} onClick={() => setDir("out")}>Business → You</Button>
        </div>
        <Field label="Amount ($)"><input type="number" className={inputCls} value={amt} onChange={(e) => setAmt(Math.max(0, parseInt(e.target.value) || 0))} /></Field>
        <div className="text-sm text-muted tabular">Savings {fmt(state.personal.balance)} · Business {fmt(state.business.balance)}</div>
        <Validation a={a} />
        <div className="flex justify-end"><Button variant="primary" onClick={async () => { if (await run(a)) onClose(); }}>Transfer</Button></div>
      </div>
    </Modal>
  );
}

export function MeetingForm({ open, onClose, stakeholderId, purpose: p0 }: { open: boolean; onClose: () => void; stakeholderId?: string; purpose?: MeetingPurpose }) {
  const { state, run } = useWorld();
  const biz = state.stakeholders.filter((s) => s.kind === "business");
  const [sid, setSid] = useState(stakeholderId ?? biz[0]?.id ?? "");
  const st = state.stakeholders.find((s) => s.id === sid);
  const defaultPurpose: MeetingPurpose = p0 ?? (st?.role === "investor" ? "pitch" : st?.role === "customer" ? "interview" : st?.role === "lender" || st?.role === "supplier" || st?.role === "distributor" ? "negotiate" : "catchup");
  const [purpose, setPurpose] = useState<MeetingPurpose>(defaultPurpose);
  const av = st ? availability(st.role, st.id) : { days: "any" as const, from: hm(9), to: hm(18) };
  const [day, setDay] = useState(Math.min(30, state.day + (purpose === "pitch" ? 2 : 1)));
  const [start, setStart] = useState(av.from);
  const [dur, setDur] = useState(45);
  const a: Action | null = st ? { type: "request_meeting", stakeholderId: sid, purpose, day, start, durationMin: dur } : null;
  const purposes: MeetingPurpose[] = st?.role === "investor" ? ["pitch", "catchup"] : st?.role === "customer" ? ["interview", "demo", "support"] : ["negotiate", "catchup"];
  return (
    <Modal open={open} onClose={onClose} title="Schedule a meeting">
      <div className="space-y-4">
        <Field label="With"><select className={inputCls} value={sid} onChange={(e) => { setSid(e.target.value); const s2 = state.stakeholders.find((x) => x.id === e.target.value); if (s2) { const av2 = availability(s2.role, s2.id); setStart(av2.from); setPurpose(s2.role === "investor" ? "pitch" : s2.role === "customer" ? "interview" : "negotiate"); } }}>{biz.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.role}</option>)}</select></Field>
        {st && <div className="text-xs text-muted">{st.title}. Available {hhmm(av.from)}–{hhmm(av.to)}{av.days === "weekday" ? " on weekdays" : av.days === "evenings_weekends" ? " (weekday evenings or weekends)" : ""}.</div>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Purpose"><select className={inputCls} value={purpose} onChange={(e) => setPurpose(e.target.value as MeetingPurpose)}>{purposes.map((p) => <option key={p} value={p}>{p}</option>)}</select></Field>
          <Field label="Length"><select className={inputCls} value={dur} onChange={(e) => setDur(parseInt(e.target.value))}>{[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
          <Field label="Day"><DaySelect value={day} onChange={setDay} /></Field>
          <Field label="Start"><TimeSelect value={start} onChange={setStart} /></Field>
        </div>
        <Validation a={a} />
        <p className="text-xs text-muted">Outcomes (offers, passes, insights) are decided by the simulation engine after the meeting, based on your actual numbers.</p>
        <div className="flex justify-end"><Button variant="primary" disabled={!a} onClick={async () => { if (a && (await run(a))) onClose(); }}>Schedule</Button></div>
      </div>
    </Modal>
  );
}

export function AddBlockForm({ open, onClose, defaultStart }: { open: boolean; onClose: () => void; defaultStart?: number }) {
  const { state, run } = useWorld();
  const [kind, setKind] = useState<"build" | "sales" | "ops" | "rest" | "exercise" | "personal" | "study" | "household">("build");
  const [start, setStart] = useState(defaultStart ?? hm(19));
  const [len, setLen] = useState(60);
  const [day, setDay] = useState(state.day);
  const a: Action = { type: "add_block", kind, start, end: start + len, day };
  return (
    <Modal open={open} onClose={onClose} title="Add to your schedule">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="What"><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="build">Product work</option><option value="sales">Sales & outreach</option><option value="ops">Operations</option><option value="rest">Rest</option><option value="exercise">Exercise</option><option value="personal">Personal time</option><option value="study">Study</option><option value="household">Household</option></select></Field>
          <Field label="Day"><DaySelect value={day} onChange={setDay} /></Field>
          <Field label="Start"><TimeSelect value={start} onChange={setStart} /></Field>
          <Field label="Length"><select className={inputCls} value={len} onChange={(e) => setLen(parseInt(e.target.value))}>{[30, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
        </div>
        <Validation a={a} />
        <div className="flex justify-end"><Button variant="primary" onClick={async () => { if (await run(a)) onClose(); }}>Add</Button></div>
      </div>
    </Modal>
  );
}

export function RescheduleForm({ commitmentId, onClose }: { commitmentId: string | null; onClose: () => void }) {
  const { state, run } = useWorld();
  const c = state.commitments.find((x) => x.id === commitmentId);
  const [day, setDay] = useState(c ? Math.min(30, c.day + 1) : state.day);
  const [start, setStart] = useState(c?.start ?? hm(19));
  if (!c) return null;
  const st = state.stakeholders.find((x) => x.id === c.stakeholderId);
  const a: Action = { type: "reschedule_commitment", commitmentId: c.id, day, start };
  return (
    <Modal open onClose={onClose} title={`Ask ${st?.name ?? "them"} to move it`}>
      <div className="space-y-4">
        <div className="text-sm">{c.title} — currently Day {c.day}, {hhmm(c.start)}</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="New day"><DaySelect value={day} onChange={setDay} /></Field>
          <Field label="New time"><TimeSelect value={start} onChange={setStart} /></Field>
        </div>
        <p className="text-xs text-muted">{st?.name} decides based on their flexibility, your relationship, and how much notice you give. They may say no.</p>
        <Validation a={a} />
        <div className="flex justify-end"><Button variant="primary" onClick={async () => { if (await run(a)) onClose(); }}>Ask</Button></div>
      </div>
    </Modal>
  );
}
