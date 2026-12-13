"use client";

import { useMemo, useState } from "react";
import { Download, FlaskConical } from "lucide-react";
import type { Action } from "@/engine/actions";
import { debrief, type Debrief } from "@/engine/analysis";
import { fmt } from "@/engine/money";
import { marketSourceUrl } from "@/engine/market-evidence";
import type { JudgingResult, SimConfig } from "@/engine/types";
import { useSim } from "@/lib/store";
import { Button, Card, cn, Empty, SectionTitle, Stat } from "@/components/ui";
import { useWorld } from "@/components/workspace";

const tile = "bg-card border border-line rounded-lg p-4";

export function DebriefView() {
  const { state, cfg, go, toast } = useWorld();
  const { timeline, branchFrom, status } = useSim();
  const [reflecting, setReflecting] = useState(false);
  const [reflection, setReflection] = useState<{ key: string; insights: { finding: string; nextExperiment: string; evidenceIds: string[] }[] }>();
  const d = useMemo(() => debrief(state, cfg, timeline!.decisions), [state, cfg, timeline]);
  const s = d.summary;
  const market = state.reviewedMarket;
  const currentKey = timeline?.id + "/" + timeline?.decisions.length;
  const evidence = state.events.filter((event) => /^(supplier_delay|late_orders|chargebacks|interview|demo|evidence|demand|launch|inventory_ordered|feature_shipped|venture_risk|marketing|offer_accepted|price_change)$/.test(event.type)).slice(-24);

  async function reflect() {
    setReflecting(true);
    try {
      const data = evidence.map(({ id, day, title, detail, causes }) => ({ id, day, title: title.slice(0, 220), detail: detail.slice(0, 360), causes: causes.slice(0, 8) }));
      const res = await fetch("/api/debrief", {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(47_000),
        body: JSON.stringify({ business: cfg.business.name.slice(0, 120), evidence: data }),
      });
      if (!res.ok) throw new Error("Reflection unavailable");
      const result = await res.json();
      setReflection({ key: currentKey, insights: result.insights });
    } catch { toast("AI reflection is unavailable. Your evidence-based debrief is still below."); }
    finally { setReflecting(false); }
  }

  const test = (atDecisionId: string | undefined, replaceWith: Action | null, label: string) => {
    const idx = atDecisionId ? timeline!.decisions.findIndex((x) => x.id === atDecisionId) : -1;
    if (idx < 0) { toast("That decision isn't in this timeline.", "bad"); return; }
    branchFrom(idx, `Test: ${label}`, { replaceWith, replayRest: true });
    toast("New life created with the alternative — same world, everything else replayed.", "good");
    go("timeline");
  };

  const exportFile = (kind: "md" | "json") => {
    const body = kind === "json" ? JSON.stringify({ config: { ...cfg, biltContext: undefined, openingImage: undefined }, timeline: timeline!.label, debrief: d, judging: timeline!.judging ?? [] }, null, 2) : toMarkdown(d, cfg, timeline!.label, timeline!.judging ?? []);
    const url = URL.createObjectURL(new Blob([body], { type: kind === "json" ? "application/json" : "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `dayzero-${cfg.business.name.toLowerCase().replace(/\W+/g, "-")}-debrief.${kind}` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <SectionTitle eyebrow={`Debrief · ${timeline!.label} · Day ${s.day}${state.ended ? " (complete)" : ""}`} title="What this month taught you">
        <Button size="sm" onClick={() => exportFile("md")}><Download size={14} /> Markdown</Button>
        <Button size="sm" onClick={() => exportFile("json")}><Download size={14} /> JSON</Button>
      </SectionTitle>
      {!state.ended && <p className="text-sm text-muted -mt-3 mb-5">The month isn&apos;t over — this is a progress debrief. It updates as you go.</p>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat className={tile} label="Business cash" value={fmt(s.businessCash)} tone={s.businessCash < 0 ? "bad" : undefined} />
        <Stat className={tile} label="Personal savings" value={fmt(s.personalCash)} tone={s.personalCash < cfg.founder.emergencyReserve ? "warn" : undefined} />
        <Stat className={tile} label="Net revenue" value={fmt(s.revenue)} sub={`${fmt(s.refunds)} refunded`} />
        <Stat className={tile} label="Ownership" value={`${s.ownershipPct.toFixed(1)}%`} />
        <Stat className={tile} label="Avg sleep" value={`${s.avgSleepH.toFixed(1)}h`} />
        <Stat className={tile} label="Avg business hours" value={`${s.avgBizH.toFixed(1)}h/day`} />
        <Stat className={tile} label="Commitments" value={`${s.commitmentsHonored} kept`} sub={`${s.commitmentsMissed} missed or cancelled`} />
        <Stat className={tile} label="Customers / orders" value={s.customers} />
      </div>
      {status?.llm && evidence.length > 0 && <Card className="mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-serif text-2xl">Reflect on the record</h3>
          <Button size="sm" disabled={reflecting} onClick={() => void reflect()}>{reflecting ? "Reading events…" : "Generate AI reflection"}</Button>
        </div>
        <p className="mt-2 text-xs text-muted">Shares selected simulation events with the configured model. The underlying debrief is computed by the engine.</p>
        {reflection?.key === currentKey && <ol className="mt-3 space-y-3">
          {reflection.insights.map((insight, index) => <li className="border-t border-line pt-3 text-sm" key={index}>
            <p>{insight.finding}</p><p className="mt-1 text-ink-2">Test next · {insight.nextExperiment}</p>
            <p className="mt-1 text-xs text-muted">{insight.evidenceIds.map((id) => state.events.find((event) => event.id === id)).filter((event) => !!event).map((event) => "Day " + event.day + " · " + event.title).join(" / ")}</p>
          </li>)}
        </ol>}
      </Card>}

      <h3 className="font-serif text-3xl mt-10 mb-4">Blind spots</h3>
      {d.blindSpots.length === 0 ? <Empty title="No clear patterns yet">Blind spots appear when the record shows a repeated pattern with consequences.</Empty> : (
        <div className="space-y-4">
          {d.blindSpots.map((b) => (
            <Card key={b.id} className="p-5">
              <div className="font-medium text-lg">{b.title}</div>
              <p className="text-sm text-ink-2 mt-1">{b.pattern}</p>
              {b.evidence.length > 0 && <div className="mt-3"><div className="eyebrow mb-1">Evidence</div><ul className="text-sm space-y-0.5">{b.evidence.map((e, i) => <li key={i} className="flex gap-2"><span className="text-muted tabular w-12 shrink-0">Day {e.day}</span>{e.text}</li>)}</ul></div>}
              <p className="text-sm mt-3"><b>Try:</b> {b.suggestion}</p>
              {b.experiment && b.experiment.replaceWith !== undefined && <Button className="mt-3" onClick={() => test(b.experiment!.atDecisionId, b.experiment!.replaceWith ?? null, b.experiment!.label)}><FlaskConical size={15} /> Test it: {b.experiment.label}</Button>}
            </Card>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-10">
        <Card className="p-5">
          <div className="eyebrow mb-3">Decisions that shaped the month</div>
          {d.criticalDecisions.length === 0 ? <p className="text-sm text-muted">None yet.</p> : d.criticalDecisions.map((c) => <div key={c.eventId} className="flex gap-2 text-sm py-1"><span className="text-muted tabular w-12 shrink-0">Day {c.day}</span>{c.title}</div>)}
        </Card>
        <Card className="p-5">
          <div className="eyebrow mb-3">What the simulation can&apos;t tell you</div>
          <ul className="text-sm space-y-1.5">{d.uncertainties.map((u) => <li key={u}>• {u}</li>)}</ul>
          <div className="eyebrow mt-5 mb-2">Validate next, in real life</div>
          <ul className="text-sm space-y-1.5">{d.validateNext.map((u) => <li key={u}>→ {u}</li>)}</ul>
        </Card>
      </div>

      <Card className="p-5 mt-5">
        <div className="eyebrow mb-3">Key moments</div>
        {s.keyEvents.length === 0 ? <p className="text-sm text-muted">Nothing critical yet.</p> : s.keyEvents.map((e, i) => <div key={i} className="flex gap-2 text-sm py-1"><span className={cn("size-2 rounded-full mt-1.5 shrink-0", e.severity === "good" ? "bg-good" : "bg-bad")} /><span className="text-muted tabular w-12 shrink-0">Day {e.day}</span>{e.title}</div>)}
      </Card>
      {market && <Card className="mt-5 p-5"><h3 className="font-serif text-2xl">Validate your competitive edge</h3><p className="mt-2 text-sm text-muted">These public records supplied comparison leads. Test the difference with real buyers who have tried one of the alternatives.</p><ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">{market.profiles.map((profile) => <li key={profile.id}><a href={marketSourceUrl(profile.id)} target="_blank" rel="noreferrer" className="underline">{profile.name}</a></li>)}</ul></Card>}
      <p className="text-xs text-muted mt-6 max-w-3xl">Characters, investors, customers and judges are fictional. Results depend on the assumptions in Market Intelligence.</p>
    </div>
  );
}

function toMarkdown(d: Debrief, cfg: SimConfig, label: string, judging: JudgingResult[]) {
  const s = d.summary;
  const L: string[] = [
    `# DAYZERO debrief — ${cfg.business.name}`, "", `_Timeline: ${label} · Day ${s.day} · simulation, not prediction. All characters are fictional._`, "",
    "## Outcome", `- Business cash: ${fmt(s.businessCash)}`, `- Personal savings: ${fmt(s.personalCash)}`, `- Net revenue: ${fmt(s.revenue)} (refunds ${fmt(s.refunds)})`, `- Ownership: ${s.ownershipPct.toFixed(1)}%`, `- Avg sleep: ${s.avgSleepH.toFixed(1)}h · avg business hours: ${s.avgBizH.toFixed(1)}h`, `- Commitments kept/missed: ${s.commitmentsHonored}/${s.commitmentsMissed}`, "",
    "## Blind spots", ...d.blindSpots.flatMap((b) => [`### ${b.title}`, b.pattern, ...b.evidence.map((e) => `- Day ${e.day}: ${e.text}`), `**Try:** ${b.suggestion}`, ""]),
    "## Critical decisions", ...d.criticalDecisions.map((c) => `- Day ${c.day}: ${c.title}`), "",
    "## Uncertainties", ...d.uncertainties.map((u) => `- ${u}`), "", "## Validate next", ...d.validateNext.map((u) => `- ${u}`), "",
  ];
  if (judging.length) L.push("## Mock judging (fictional panel)", ...judging.map((j) => `- **${j.dimension}** (${j.verdict.replace("_", " ")}, Day ${j.day}): ${j.findings.map((f) => f.text).join(" ")}`));
  return L.join("\n");
}
