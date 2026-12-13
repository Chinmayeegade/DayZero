"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Lock, ShieldCheck, Trash2, Unplug } from "lucide-react";
import { dollars, fmt } from "@/engine/money";
import { housingCosts } from "@/engine/housing";
import { dailyBurn, runwayDays } from "@/engine/metrics";
import type { HousingCosts } from "@/engine/types";
import { useSim } from "@/lib/store";
import { Button, Card, cn, Field, inputCls, Pill, SectionTitle } from "@/components/ui";
import { useWorld } from "@/components/workspace";

interface Fact { key: string; label: string; value: string; included: boolean; provenance: "imported" | "synthetic" }
interface Saved { importedAt: string; mode: "live" | "synthetic"; facts: Fact[] }
interface ToolInfo { name: string; description: string; readOnly: boolean; inputSchema?: { required?: string[] } }

const KEY = (id: string) => `dayzero.bilt.${id}`;

function biltSignInMessage() {
  const result = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("bilt");
  if (result === "denied") return "Bilt sign-in was canceled or declined. Connect again when you’re ready.";
  if (result === "no_session" || result === "bad_state" || result === "no_code") return "Bilt sign-in couldn’t finish. Start again from Connect Bilt in this browser.";
  if (result === "token_error") return "DAYZERO couldn’t finish connecting to Bilt. Try connecting again.";
  return null;
}

/** Flatten a tool payload into reviewable leaf facts (bounded, nothing hidden). */
function flatten(tool: string, data: unknown, max = 25): Fact[] {
  const out: Fact[] = [];
  const walk = (v: unknown, path: string[]) => {
    if (out.length >= max) return;
    if (v == null) return;
    if (typeof v === "object") {
      if (Array.isArray(v)) v.slice(0, 6).forEach((x, i) => walk(x, [...path, String(i + 1)]));
      else for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
      return;
    }
    const value = String(v).slice(0, 160);
    out.push({ key: `${tool}.${path.join(".")}`, label: `${tool.replace(/_/g, " ")} · ${path.join(" › ") || "value"}`, value, included: false, provenance: "imported" });
  };
  walk(data, []);
  return out;
}

const SYNTHETIC: Fact[] = [
  { key: "syn.rent", label: "Monthly rent (synthetic example)", value: "$2,100", included: true, provenance: "synthetic" },
  { key: "syn.neighborhood", label: "Neighborhood (synthetic example)", value: "Brooklyn, NY", included: true, provenance: "synthetic" },
  { key: "syn.dining", label: "Dining out per month (synthetic example)", value: "$380", included: true, provenance: "synthetic" },
  { key: "syn.fitness", label: "Fitness classes per week (synthetic example)", value: "2", included: false, provenance: "synthetic" },
];

export function BiltView() {
  const { sim, status } = useSim();
  const { state, cfg, toast, run } = useWorld();
  const [bilt, setBilt] = useState<{ connected: boolean; accessNotEnabled: boolean } | null>(null);
  const [tools, setTools] = useState<ToolInfo[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(biltSignInMessage);
  const costs = housingCosts(state, cfg);
  const [editCosts, setEditCosts] = useState(false);
  // Views render only client-side after load, so browser storage is available in the initializer.
  const [saved, setSaved] = useState<Saved | null>(() => {
    try { const raw = sim ? localStorage.getItem(KEY(sim.id)) : null; return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const persist = (s: Saved | null) => { if (!sim) return; setSaved(s); if (s) localStorage.setItem(KEY(sim.id), JSON.stringify(s)); else localStorage.removeItem(KEY(sim.id)); };

  const refresh = useCallback(() => fetch("/api/bilt/status").then((r) => r.json()).then(setBilt, () => setBilt({ connected: false, accessNotEnabled: false })), []);
  useEffect(() => { if (status?.biltMcpLocal) void refresh(); }, [status?.biltMcpLocal, refresh]);

  const loadTools = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/bilt/tools");
      const j = await r.json();
      if (!r.ok) {
        if (j.error === "access_not_enabled") setBilt({ connected: true, accessNotEnabled: true });
        else setErr(j.error === "rate_limited" ? "Rate limit reached. Try again in a minute." : "Couldn’t list Bilt tools. Try again.");
        return;
      }
      setTools(j.tools);
    } catch { setErr("Couldn’t list Bilt tools. Try again."); }
    finally { setBusy(false); }
  };

  const importChosen = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/bilt/context", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tools: [...chosen] }) });
      const j = await r.json();
      if (!r.ok) { setErr(`Import failed (${j.error}).`); return; }
      const facts: Fact[] = [];
      const problems: string[] = [];
      for (const [name, res] of Object.entries(j.results as Record<string, { ok: boolean; data?: unknown; error?: string }>)) {
        if (res.ok) facts.push(...flatten(name, res.data)); else problems.push(`${name}: ${res.error}`);
      }
      if (problems.length) setErr(problems.join(" · "));
      if (problems.length && !facts.length) return;
      persist({ importedAt: j.importedAt, mode: "live", facts });
      toast(`Imported ${facts.length} fields for your review. Nothing is used until you include it.`, "good");
    } catch { setErr("Couldn’t read your selected Bilt tools. Try again."); }
    finally { setBusy(false); }
  };

  const disconnect = async () => {
    await fetch("/api/bilt/disconnect", { method: "POST" });
    setTools(null); setChosen(new Set());
    await refresh();
    toast("Disconnected from Bilt. Server-side tokens were discarded.");
  };

  return (
    <div>
      <SectionTitle eyebrow="Bilt Life Context" title="Ground the simulation in your real life — on your terms">
        {saved && <Pill tone={saved.mode === "live" ? "accent" : "neutral"}>{saved.mode === "live" ? "Imported from Bilt" : "Synthetic demo"}</Pill>}
      </SectionTitle>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="eyebrow mb-3">Connection</div>
            {!status?.biltMcpLocal ? (
              <div className="text-sm space-y-3">
                <p className="flex gap-2"><Lock size={16} aria-hidden="true" className="shrink-0 mt-0.5" /><span>Try reviewing housing and living costs with a fictional example. Live Bilt sign-in uses the approved local callback on <code className="text-xs bg-paper-2 px-1 rounded">localhost:45454</code>.</span></p>
                <Button onClick={() => persist({ importedAt: new Date().toISOString(), mode: "synthetic", facts: SYNTHETIC })}>Load synthetic demo context</Button>
              </div>
            ) : !bilt?.connected ? (
              <div className="text-sm space-y-3">
                <p>Sign in through Bilt&apos;s own consent page. DAYZERO never sees your password, and it never asks for codes or tokens in chat.</p>
                <a href="/api/bilt/login" className="inline-flex h-10 items-center px-4 rounded-md bg-ink text-paper text-sm">Connect Bilt</a>
                <button className="block text-xs underline text-muted" onClick={() => persist({ importedAt: new Date().toISOString(), mode: "synthetic", facts: SYNTHETIC })}>Or use synthetic demo context</button>
              </div>
            ) : (
              <div className="text-sm space-y-3">
                <div className="flex items-center gap-2"><ShieldCheck size={16} className="text-good" /> Connected (read-only use). <button className="ml-auto text-xs underline inline-flex items-center gap-1" onClick={disconnect}><Unplug size={12} /> Disconnect</button></div>
                {bilt.accessNotEnabled && <p className="text-bad">This account lacks MCP access. DAYZERO won&apos;t retry.</p>}
                {!tools ? <Button onClick={loadTools} disabled={busy || bilt.accessNotEnabled}>{busy && <Loader2 size={14} className="animate-spin" />} See what DAYZERO could read</Button> : (
                  <div>
                    <p className="text-xs text-muted mb-2">Choose each tool you consent to. Tools that change your account (reservations, bookings, card freeze) are never callable from DAYZERO.</p>
                    <div className="divide-y divide-line/60 border border-line rounded-md">
                      {tools.map((t) => {
                        const needsArgs = !!t.inputSchema?.required?.length;
                        const disabled = !t.readOnly || needsArgs;
                        return (
                          <label key={t.name} className={cn("flex gap-3 p-2.5 text-sm", disabled && "opacity-50")}>
                            <input type="checkbox" disabled={disabled} checked={chosen.has(t.name)} onChange={(e) => { const n = new Set(chosen); if (e.target.checked) { if (n.size < 8) n.add(t.name); } else n.delete(t.name); setChosen(n); }} />
                            <span className="flex-1"><span className="font-medium">{t.name}</span>{!t.readOnly && <Pill tone="critical" className="ml-2">writes — blocked</Pill>}{t.readOnly && needsArgs && <Pill className="ml-2">needs input — skipped</Pill>}<span className="block text-xs text-muted">{t.description}</span></span>
                          </label>
                        );
                      })}
                    </div>
                    <Button className="mt-3" variant="primary" disabled={!chosen.size || busy} onClick={importChosen}>{busy && <Loader2 size={14} className="animate-spin" />} Read {chosen.size} selected</Button>
                  </div>
                )}
              </div>
            )}
            {err && <p role="alert" className="text-xs text-bad mt-3">{err}</p>}
          </Card>

          {saved && (
            <Card className="p-5">
              <div className="flex items-center gap-2 mb-3"><div className="eyebrow">Review what DAYZERO may use</div><button className="ml-auto text-xs underline inline-flex items-center gap-1 text-bad" onClick={() => { persist(null); toast("Imported context deleted from this browser."); }}><Trash2 size={12} /> Delete imported data</button></div>
              <p className="text-xs text-muted mb-3">Stored only in this browser. Unchecked items are ignored. Imported {new Date(saved.importedAt).toLocaleString()}.</p>
              {saved.facts.length === 0 ? <p className="text-sm text-muted">No readable fields were returned.</p> : (
                <div className="divide-y divide-line/60">
                  {saved.facts.map((f, i) => (
                    <label key={f.key} className="flex items-start gap-3 py-2 text-sm">
                      <input type="checkbox" checked={f.included} onChange={(e) => persist({ ...saved, facts: saved.facts.map((x, j) => (j === i ? { ...x, included: e.target.checked } : x)) })} className="mt-1" />
                      <span className="flex-1 min-w-0"><span className="text-xs text-muted block truncate">{f.label}</span><span className="break-words">{f.value}</span></span>
                      <Pill>{f.provenance}</Pill>
                    </label>
                  ))}
                </div>
              )}
            </Card>
          )}
          {(saved || state.reviewedHousing || editCosts) && (
            <Card className="p-5">
              <h3 className="font-serif text-2xl">Use reviewed costs in this timeline</h3>
              <p className="mt-2 text-sm text-muted">Current monthly amounts are {fmt(costs.rent)} for housing, {fmt(costs.monthlyLiving)} for other living costs, and {fmt(costs.monthlyDebt)} for debt. Each amount replaces the corresponding simulation input from this day forward.</p>
              {editCosts ? <ApplyCosts costs={costs} facts={saved?.facts.filter((f) => f.included) ?? []} onCancel={() => setEditCosts(false)} onApply={async (next) => {
                if (await run({ type: "apply_reviewed_housing", costs: next })) setEditCosts(false);
              }} /> : <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => setEditCosts(true)}>Review costs for this timeline</Button>
                {state.reviewedHousing && <Button onClick={() => void run({ type: "apply_reviewed_housing", costs: null })}>Restore onboarding amounts</Button>}
              </div>}
              <p className="mt-3 text-xs text-muted">Imported details stay in the browser. The decision log keeps only the totals you confirm. Deleting the import removes the raw fields. Restore the onboarding amounts to stop applying the updates on future days.</p>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card className="bg-[#182125] p-5 text-white"><h3 className="font-serif text-2xl">Business runway</h3><p className="mt-2 font-serif text-3xl">{fmt(state.business.balance)}</p><p className="text-xs text-white/70">Business cash</p><p className="mt-3 border-t border-white/20 pt-3 text-sm text-white/80">{!state.records.length ? "A runway estimate appears after a completed day." : dailyBurn(state) <= 0 ? "No net business burn over the recent simulation days." : `${Math.max(0, runwayDays(state) ?? 0)} days at ${fmt(dailyBurn(state))} daily net burn.`}</p></Card>
          <FounderRunway key={[state.personal.balance, costs.rent, costs.monthlyLiving, costs.monthlyDebt].join("-")} included={saved?.facts.filter((f) => f.included) ?? []} defaults={{ savings: state.personal.balance, rent: costs.rent, living: costs.monthlyLiving, debt: costs.monthlyDebt, income: state.employed ? Math.round(cfg.founder.monthlyIncome * (state.jobHoursReduced ? 0.6 : 1)) : 0, reserve: cfg.founder.emergencyReserve }} />
        </div>
      </div>
    </div>
  );
}

const COST_FIELDS = { rent: "Housing per month", monthlyLiving: "Other living costs per month", monthlyDebt: "Debt payments per month" } as const;
function ApplyCosts({ costs, facts, onCancel, onApply }: { costs: HousingCosts; facts: Fact[]; onCancel: () => void; onApply: (next: HousingCosts) => Promise<void> }) {
  const [draft, setDraft] = useState({ rent: String(costs.rent / 100), monthlyLiving: String(costs.monthlyLiving / 100), monthlyDebt: String(costs.monthlyDebt / 100), rentDueDom: String(costs.rentDueDom) });
  const [consent, setConsent] = useState(false);
  const moneyFacts = facts.flatMap((f) => {
    const text = f.value.trim();
    if (!/^\$?\d+(?:,\d{3})*(?:\.\d{1,2})?$/.test(text)) return [];
    if (!text.startsWith("$") && !/(rent|payment|amount|total|expense|invoice)/i.test(f.label)) return [];
    const value = dollars(Number(text.replace(/[$,]/g, "")));
    return value <= 10_000_000 ? [{ ...f, cents: value }] : [];
  });
  return <form className="mt-4 space-y-3" onSubmit={(e) => {
    e.preventDefault();
    if (consent) void onApply({ rent: dollars(Number(draft.rent)), monthlyLiving: dollars(Number(draft.monthlyLiving)), monthlyDebt: dollars(Number(draft.monthlyDebt)), rentDueDom: Number(draft.rentDueDom) });
  }}>
    <div className="grid gap-3 lg:grid-cols-3">
      {(Object.keys(COST_FIELDS) as (keyof typeof COST_FIELDS)[]).map((key) => <div key={key} className="space-y-1">
        <Field label={COST_FIELDS[key]}><input type="number" min={0} max={100000} step="0.01" required className={inputCls} value={draft[key]}
          onChange={(e) => { setConsent(false); setDraft({ ...draft, [key]: e.target.value }); }} /></Field>
        {moneyFacts.length > 0 && <select aria-label={"Use a reviewed value for " + COST_FIELDS[key]} className={inputCls} value="" onChange={(e) => {
          const selected = moneyFacts[Number(e.target.value)];
          if (e.target.value && selected) { setConsent(false); setDraft({ ...draft, [key]: String(selected.cents / 100) }); }
        }}><option value="">Use a reviewed value…</option>{moneyFacts.map((f, i) => <option key={f.key + i} value={i}>{f.label} · {fmt(f.cents)}</option>)}</select>}
      </div>)}
    </div>
    <Field label="Housing due day"><input type="number" min={1} max={28} required className={inputCls} value={draft.rentDueDom} onChange={(e) => { setConsent(false); setDraft({ ...draft, rentDueDom: e.target.value }); }} /></Field>
    <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I reviewed these monthly totals, excluded duplicates, and want them applied to this simulation timeline.</label>
    <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" disabled={!consent}>Confirm simulation costs</Button><Button onClick={onCancel}>Cancel</Button></div>
  </form>;
}

function FounderRunway({ included, defaults }: { included: Fact[]; defaults: Record<"savings" | "rent" | "living" | "debt" | "income" | "reserve", number> }) {
  const [v, setV] = useState(() => Object.fromEntries(Object.entries(defaults).map(([k, x]) => [k, Math.round(x / 100)])) as Record<keyof typeof defaults, number>);
  const [incomeAfter, setIncomeAfter] = useState(0);
  const burn = v.rent + v.living + v.debt - incomeAfter;
  const usable = v.savings - v.reserve;
  const months = burn > 0 ? usable / burn : Infinity;
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: parseInt(e.target.value) || 0 });
  return (
    <Card className="p-5 h-fit">
      <div className="eyebrow mb-1">Founder Runway</div>
      <p className="text-xs text-muted mb-4">If you left your job to go full-time, how long could your personal life run?</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Savings ($)"><input type="number" className={inputCls} value={v.savings} onChange={set("savings")} /></Field>
        <Field label="Keep as reserve ($)"><input type="number" className={inputCls} value={v.reserve} onChange={set("reserve")} /></Field>
        <Field label="Rent / month ($)"><input type="number" className={inputCls} value={v.rent} onChange={set("rent")} /></Field>
        <Field label="Living / month ($)"><input type="number" className={inputCls} value={v.living} onChange={set("living")} /></Field>
        <Field label="Debt / month ($)"><input type="number" className={inputCls} value={v.debt} onChange={set("debt")} /></Field>
        <Field label="Income after quitting ($/mo)"><input type="number" className={inputCls} value={incomeAfter} onChange={(e) => setIncomeAfter(parseInt(e.target.value) || 0)} /></Field>
      </div>
      <div className="mt-5 border-t border-line pt-4">
        <div className="text-xs text-muted">Personal runway beyond your reserve</div>
        <div className={cn("font-serif text-5xl leading-none mt-1", months < 3 ? "text-bad" : months < 6 ? "text-warn" : "")}>{months === Infinity ? "∞" : usable <= 0 ? "0" : months.toFixed(1)}<span className="text-lg text-muted font-sans"> months</span></div>
        <div className="text-xs text-muted mt-2 tabular">{fmt(Math.max(0, usable) * 100)} usable ÷ {fmt(Math.max(0, burn) * 100)}/month net burn. Current job income: {fmt(defaults.income)}/mo.</div>
      </div>
      {included.length > 0 && <div className="mt-4 text-xs"><div className="eyebrow mb-1">Context you included</div>{included.slice(0, 8).map((f) => <div key={f.key} className="truncate">• {f.label}: {f.value}</div>)}<p className="text-muted mt-1">Use these to compare scenarios here, or confirm a timeline update under reviewed costs.</p></div>}
      <p className="text-[11px] text-muted mt-4">A planning aid, not financial advice. Check real benefits and costs in your own accounts.</p>
    </Card>
  );
}
