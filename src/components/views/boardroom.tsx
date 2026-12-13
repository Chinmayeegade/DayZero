"use client";

import { useState } from "react";
import { Gavel, Users } from "lucide-react";
import { evaluateInvestor } from "@/engine/deals";
import { evaluateJudgingSession, offlineJudging } from "@/engine/analysis";
import { fmt } from "@/engine/money";
import type { ConversationTurn, JudgingResult } from "@/engine/types";
import { useSim } from "@/lib/store";
import { Meeting } from "@/components/meeting";
import { MeetingForm } from "@/components/forms";
import { Button, cn, Initials, Pill } from "@/components/ui";
import { useWorld } from "@/components/workspace";

const VERDICT: Record<JudgingResult["verdict"], string> = { strong: "Strong", mixed: "Mixed", weak: "Weak", insufficient_evidence: "Not enough evidence" };

export function BoardroomView() {
  const { state, cfg, toast } = useWorld();
  const { timeline, status, saveJudging } = useSim();
  const investors = state.stakeholders.filter((s) => s.investor);
  const contacts = [...investors, ...state.stakeholders.filter((person) => person.kind === "business" && ["customer", "supplier", "mentor", "distributor"].includes(person.role))];
  const [tab, setTab] = useState<"panel" | "one" | "judging">("panel");
  const [one, setOne] = useState(contacts[0]?.id ?? "");
  const [meet, setMeet] = useState<string | null>(null);
  const judges = state.stakeholders.filter((person) => person.role === "judge");
  const judging = timeline?.judging ?? [];
  const latestJ = judging.filter((j) => j.day === Math.max(...judging.map((x) => x.day)));
  const solo = contacts.find((person) => person.id === one);

  const runJudging = (turns?: ConversationTurn[]) => {
    if (turns?.length) {
      saveJudging(evaluateJudgingSession(state, cfg, judges, turns));
      toast("Assessment saved to the simulation record.", "good");
      return;
    }
    const founderTurns = Object.values(timeline?.conversations ?? {}).flat().filter((t) => t.speaker === "founder").map((t) => t.text);
    saveJudging(offlineJudging(state, cfg, founderTurns));
    toast("Mock panel evaluated the simulation record.", "good");
  };
  return (
    <div className="-mx-4 sm:-mx-6 -mt-6 -mb-44 lg:-mb-24 px-4 sm:px-6 pt-8 pb-44 lg:pb-24 bg-night text-white min-h-[calc(100vh-56px)]">
      <div className="flex flex-wrap items-end gap-4 mb-6">
        <div><div className="eyebrow text-white/50">Boardroom</div><h2 className="font-serif text-[40px] leading-none mt-1">Face the room</h2></div>
        <div className="ml-auto flex gap-1 p-1 bg-white/5 rounded-lg text-[13px]">
          {([["panel", "Investor panel"], ["one", "One-on-one"], ["judging", "Mock judging"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("px-3 h-8 rounded-md", tab === k ? "bg-white text-ink" : "text-white/70")}>{l}</button>)}
        </div>
      </div>
      <p className="text-xs text-white/60 mb-6 max-w-2xl">Investors and judges are fictional. Formal investment decisions come from the simulation record. {status?.llm ? `Dialogue by ${status.llmModel}. Spoken replies use browser voices.` : "Offline dialogue is available."}</p>

      {tab === "panel" && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">
          <div>
            <Meeting key={timeline?.id} participants={investors} agenda="Pitch, proof, and terms" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
              {investors.map((inv) => <InvestorCard key={inv.id} id={inv.id} onBook={() => setMeet(inv.id)} />)}
            </div>
          </div>
          <aside className="space-y-4">
            <div className="rounded-xl border border-white/10 p-4">
              <div className="eyebrow text-white/50 mb-2">Your numbers in the room</div>
              <Row k="Business cash" v={fmt(state.business.balance)} />
              <Row k="Revenue (net)" v={fmt(state.business.txns.filter((t) => t.category === "revenue" || t.category === "refund").reduce((a, t) => a + t.amount, 0))} />
              <Row k="Customer interviews" v={String(state.interviewsDone)} />
              <Row k="Ownership" v={`${(state.founderEquityBps / 100).toFixed(1)}%`} />
              <Row k="Product evidence" v={state.product.versions.some((v) => v.profile) ? "Recorded" : "None yet"} />
            </div>
            <p className="text-xs text-white/40">A conversation here is practice. To get a real (simulated) decision, book a formal pitch — it happens on the calendar and the result is computed by the engine.</p>
          </aside>
        </div>
      )}

      {tab === "one" && (
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6">
          <div className="max-h-64 space-y-1 overflow-y-auto lg:max-h-[38rem]">{contacts.map((person) => <button key={person.id} onClick={() => setOne(person.id)} aria-pressed={one === person.id} className={cn("w-full text-left px-3 py-2.5 rounded-md text-sm", one === person.id ? "bg-white text-ink" : "text-white/70 hover:bg-white/5")}><div className="font-medium">{person.name}</div><div className="text-xs opacity-75">{person.title}</div></button>)}</div>
          {solo && <Meeting key={solo.id + timeline?.id} participants={[solo]} agenda={solo.role === "customer" ? "Customer discovery" : solo.role === "supplier" ? "Supplier terms and delivery" : solo.role === "investor" ? "Investor follow-up" : "Venture discussion"} />}
        </div>
      )}

      {tab === "judging" && (
        <div>
          <Meeting key={"judging" + timeline?.id} participants={judges} agenda="Pitch, product evidence, and questions" onFinish={runJudging} />
          <div className="flex flex-wrap items-center gap-3 my-5">
            <Button variant="night" onClick={() => runJudging()}><Gavel size={15} /> Review simulation record</Button>
            <span className="text-xs text-white/45">Fictional judges, evidence-based verdicts from your simulation record. Not affiliated with any real hackathon judging.</span>
          </div>
          {latestJ.length === 0 ? <div className="text-sm text-white/45 border border-dashed border-white/15 rounded-xl p-10 text-center"><Users className="mx-auto mb-2 opacity-50" />No evaluation yet.</div> : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {latestJ.map((j) => (
                <div key={j.id} className="rounded-xl border border-white/10 p-4">
                  <div className="flex items-center gap-2"><div className="text-sm font-medium">{j.dimension}</div><span className={cn("ml-auto text-[11px] px-2 py-0.5 rounded-full", j.verdict === "strong" ? "bg-good/30" : j.verdict === "mixed" ? "bg-warn/30" : j.verdict === "weak" ? "bg-bad/30" : "bg-white/10")}>{VERDICT[j.verdict]}</span></div>
                  <div className="text-[11px] text-white/40 mb-2">{j.judgeId} · Day {j.day} · {j.mode}</div>
                  <ul className="space-y-1.5 text-sm text-white/80">{j.findings.map((f, i) => <li key={i}>{f.text}{f.evidence.length > 0 && <span className="text-white/35 text-xs"> ({f.evidence.map((id) => state.events.find((event) => event.id === id)?.title ?? id).join(" ? ")})</span>}</li>)}</ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <MeetingForm open={!!meet} onClose={() => setMeet(null)} stakeholderId={meet ?? undefined} purpose="pitch" />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between text-sm py-1 tabular"><span className="text-white/55">{k}</span><span>{v}</span></div>;
}

function InvestorCard({ id, onBook }: { id: string; onBook: () => void }) {
  const { state, cfg } = useWorld();
  const inv = state.stakeholders.find((s) => s.id === id)!;
  const v = evaluateInvestor(state, cfg, inv);
  const pitched = state.pitchesDone.includes(id);
  return (
    <div className="rounded-xl border border-white/10 p-4 bg-white/[0.02]">
      <div className="flex items-center gap-3"><Initials dark name={inv.name} /><div className="min-w-0"><div className="font-medium text-sm">{inv.name}</div><div className="text-xs text-white/50 truncate">{inv.title}</div></div></div>
      <div className="text-xs text-white/50 mt-3">Checks {fmt(inv.investor!.checkMin)}–{fmt(inv.investor!.checkMax)}{inv.investor!.ventureOnly ? " · venture-scale only" : ""}</div>
      <div className="mt-3 space-y-1">{v.reasons.slice(0, 3).map((r, i) => <div key={i} className="text-xs flex gap-1.5"><span className={r.ok ? "text-good" : "text-bad"}>{r.ok ? "✓" : "✕"}</span><span className="text-white/70">{r.text}</span></div>)}</div>
      <div className="flex items-center gap-2 mt-3">
        <Pill className={cn("bg-white/10 text-white border-transparent")}>Leaning: {v.decision}</Pill>
        {pitched ? <span className="text-xs text-white/40 ml-auto">Pitched</span> : <button onClick={onBook} className="ml-auto text-xs underline text-white/70">Book formal pitch</button>}
      </div>
    </div>
  );
}
