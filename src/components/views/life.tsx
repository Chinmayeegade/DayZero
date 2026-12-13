"use client";

import { useState } from "react";
import { commitmentStats, timeTotals } from "@/engine/metrics";
import { fmt } from "@/engine/money";
import { hhmm, hm } from "@/engine/time";
import { LineSeries } from "@/components/charts";
import { Conversation } from "@/components/conversation";
import { RescheduleForm, TimeSelect } from "@/components/forms";
import { Bar, Button, Card, cn, Initials, Modal, Pill, SectionTitle, Stat } from "@/components/ui";
import { useWorld } from "@/components/workspace";

const tile = "bg-card border border-line rounded-lg p-4";

export function LifeView() {
  const { state: s, cfg, run } = useWorld();
  const [talk, setTalk] = useState<string | null>(null);
  const [resched, setResched] = useState<string | null>(null);
  const [bed, setBed] = useState(s.bedtime);
  const tt = timeTotals(s);
  const cs = commitmentStats(s);
  const people = s.stakeholders.filter((x) => x.kind === "personal");
  const sleepData = s.records.map((r) => ({ day: r.day, sleep: Math.round((r.sleepMin / 60) * 10) / 10, business: Math.round((r.bizMin / 60) * 10) / 10 }));
  const energyData = s.records.map((r) => ({ day: r.day, energy: r.energyEnd }));
  const upcoming = s.commitments.filter((c) => c.status === "pending" && c.day >= s.day).sort((a, b) => a.day - b.day || a.start - b.start).slice(0, 8);
  const reserve = cfg.founder.emergencyReserve;
  const personalTx = s.personal.txns.slice().reverse().slice(0, 14);
  return (
    <div>
      <SectionTitle eyebrow="Personal life" title="The rest of your life is still happening" />
      <p className="text-sm text-muted -mt-3 mb-5 max-w-2xl">Everyone here is a fictional character with their own plans. This models trade-offs — please don&apos;t reproduce simulated sleep loss or financial strain in real life.</p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat className={tile} label="Energy" value={`${Math.round(s.energy)}/100`} tone={s.energy < 40 ? "bad" : s.energy < 60 ? "warn" : undefined} sub={s.sleepDebtMin > 0 ? `${Math.round(s.sleepDebtMin / 60)}h sleep debt` : "Rested"} />
        <Stat className={tile} label="Avg sleep" value={`${tt.avgSleepH.toFixed(1)}h`} tone={tt.avgSleepH && tt.avgSleepH < 6.5 ? "warn" : undefined} sub={`${tt.shortSleepNights} nights under 6h`} />
        <Stat className={tile} label="Commitments" value={`${cs.honored} kept`} sub={`${cs.missed} missed · ${cs.cancelled} cancelled · ${cs.rescheduled} moved`} tone={cs.missed > 1 ? "warn" : undefined} />
        <Stat className={tile} label="Personal savings" value={fmt(s.personal.balance)} tone={s.personal.balance < reserve ? "bad" : undefined} sub={`Reserve goal ${fmt(reserve)}`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
        <Card className="p-5"><div className="eyebrow mb-3">Hours per day: sleep vs. business work</div><LineSeries data={sleepData} series={[{ key: "sleep", label: "Sleep" }, { key: "business", label: "Business work" }]} format={(v) => `${v}h`} /></Card>
        <Card className="p-5"><div className="eyebrow mb-3">Energy at end of day</div><LineSeries data={energyData} series={[{ key: "energy", label: "Energy" }]} format={(v) => `${Math.round(v)}`} /></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-5 mt-6">
        <Card className="p-5">
          <div className="eyebrow mb-3">People</div>
          <div className="divide-y divide-line/70">
            {people.map((p) => (
              <div key={p.id} className="py-3 flex items-center gap-3">
                <Initials name={p.name} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">{p.name} <span className="text-muted font-normal">· {p.title}</span></div>
                  <div className="flex items-center gap-2 mt-1"><Bar value={p.relationship} tone={p.relationship < 40 ? "bad" : p.relationship < 60 ? "warn" : "good"} className="w-32" /><span className="text-xs text-muted tabular">{Math.round(p.relationship)}</span></div>
                  {p.memory.length > 0 && <div className="text-xs text-muted mt-1 truncate">Remembers: {p.memory[p.memory.length - 1].text}</div>}
                </div>
                <Button size="sm" variant="quiet" onClick={() => setTalk(p.id)}>Talk</Button>
              </div>
            ))}
          </div>
        </Card>
        <div className="space-y-5">
          <Card className="p-5">
            <div className="eyebrow mb-3">Coming up</div>
            {upcoming.length === 0 && <div className="text-sm text-muted">No personal commitments ahead.</div>}
            {upcoming.map((c) => {
              const who = s.stakeholders.find((x) => x.id === c.stakeholderId);
              return (
                <div key={c.id} className="py-2 border-b border-line/60 text-sm flex items-center gap-2">
                  <div className="flex-1"><div>{c.title} {c.importance === 3 && <Pill tone="accent">matters a lot</Pill>}</div><div className="text-xs text-muted">Day {c.day} · {hhmm(c.start)}–{hhmm(c.end)} · {who?.name}</div></div>
                  <button className="text-xs underline text-muted" onClick={() => setResched(c.id)}>move</button>
                  <button className="text-xs underline text-muted" onClick={() => run({ type: "cancel_commitment", commitmentId: c.id, notify: true })}>cancel</button>
                </div>
              );
            })}
          </Card>
          <Card className="p-5">
            <div className="eyebrow mb-3">Sleep & pace</div>
            <div className="flex gap-2 items-end">
              <label className="text-xs flex-1">Bedtime<TimeSelect value={bed} onChange={setBed} from={hm(21)} to={hm(26)} /></label>
              <Button disabled={bed === s.bedtime} onClick={() => run({ type: "set_bedtime", bedtime: bed })}>Set</Button>
            </div>
            <div className="text-xs text-muted mt-2">Wake {hhmm(s.wake)}. Current mode: <b className="text-ink">{s.workMode}</b>.</div>
          </Card>
          <Card className="p-5">
            <div className="eyebrow mb-3">Personal ledger</div>
            {personalTx.map((t) => <div key={t.id} className="flex justify-between text-sm py-1 tabular"><span className="truncate pr-2"><span className="text-muted">D{t.day}</span> {t.memo}</span><span className={cn(t.amount < 0 ? "text-bad" : "text-good")}>{fmt(t.amount)}</span></div>)}
          </Card>
        </div>
      </div>

      <Modal open={!!talk} onClose={() => setTalk(null)} title={s.stakeholders.find((x) => x.id === talk)?.name ?? ""} wide>{talk && <Conversation agentId={talk} />}</Modal>
      <RescheduleForm commitmentId={resched} onClose={() => setResched(null)} />
    </div>
  );
}
