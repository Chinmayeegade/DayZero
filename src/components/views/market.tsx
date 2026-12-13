"use client";

import { useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { fmt } from "@/engine/money";
import { housingCosts } from "@/engine/housing";
import { Button, Card, Empty, inputCls, Pill, ProvenanceTag, SectionTitle } from "@/components/ui";
import { useWorld } from "@/components/workspace";
import { marketSourceUrl, MarketSnapshotSchema, type MarketSnapshot } from "@/engine/market-evidence";

export function MarketView() {
  const { state: s, cfg } = useWorld();
  const r = cfg.research;
  const comps = cfg.business.competitors;
  const customers = s.customers.slice(-24).reverse();
  const counts = s.customers.reduce<Record<string, number>>((a, c) => ((a[c.status] = (a[c.status] ?? 0) + 1), a), {});
  const housing = housingCosts(s, cfg);
  return (
    <div>
      <SectionTitle eyebrow="Market Intelligence" title="Find your competition. Test your edge." />
      <PublicDiscovery />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="eyebrow mb-3">Competitors</div>
          {comps.length === 0 ? <p className="text-sm text-muted">No competitors recorded.</p> : comps.map((c) => {
            const now = s.market.competitorPrices[c.name];
            return (
              <div key={c.name} className="py-2.5 border-b border-line/60 last:border-0">
                <div className="flex items-center gap-2 text-sm"><span className="font-medium">{c.name}</span><ProvenanceTag p={c.provenance} /><span className="ml-auto tabular">{fmt(now ?? c.priceCents)}{now != null && now !== c.priceCents && <span className="text-xs text-bad ml-1">(was {fmt(c.priceCents)})</span>}</span></div>
                <div className="text-xs text-muted mt-0.5">{c.positioning}</div>
                {c.sourceUrl && <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline text-ink-2 inline-flex items-center gap-1 mt-0.5">source <ExternalLink size={10} /></a>}
              </div>
            );
          })}
          <div className="text-sm mt-3">Your price: <b className="tabular">{fmt(s.priceCents)}</b></div>
        </Card>
        <Card className="p-5">
          <div className="eyebrow mb-3">Opening assumptions</div>
          <div className="divide-y divide-line/60">
            {Object.entries(cfg.assumptions).map(([k, f]) => (
              <div key={k} className="py-2 flex items-start gap-2 text-sm">
                <span className="flex-1 capitalize">{k.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}</span>
                <span className="tabular text-right">{typeof f.value === "number" && /cents|price|cost|rent|income|savings|capital/i.test(k) ? fmt(f.value) : String(f.value)}</span>
                <ProvenanceTag p={f.provenance} />
              </div>
            ))}
          </div>
          {s.reviewedHousing && <p className="mt-3 border-t border-line pt-3 text-sm">This timeline uses reviewed monthly totals of {fmt(housing.rent)} housing, {fmt(housing.monthlyLiving)} living costs and {fmt(housing.monthlyDebt)} debt.</p>}
          <p className="text-xs text-muted mt-3">“Assumption” and “synthetic” values drive the simulation but are not facts about the real market.</p>
        </Card>
      </div>

      <Card className="p-5 mt-6">
        <div className="eyebrow mb-3">Research</div>
        {!r || r.sources.length === 0 ? (
          <Empty title="No sourced research">{r?.provider === "none" || !r ? "Market research via String wasn't run or isn't configured. Competitors and prices above come from your inputs or labeled assumptions." : "The search returned no usable sources."}</Empty>
        ) : (<>
          <div className="text-xs text-muted mb-3">Query “{r.query}” · retrieved {new Date(r.retrievedAt).toLocaleString()} via String</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {r.sources.map((src) => (
              <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer" className="block border border-line rounded-lg p-3 hover:bg-paper-2">
                <div className="text-sm font-medium flex items-center gap-1">{src.title} <ExternalLink size={11} /></div>
                <div className="text-xs text-muted truncate">{src.url}</div>
                <div className="text-xs text-ink-2 mt-1 line-clamp-3">{src.snippet}</div>
              </a>
            ))}
          </div>
          {r.notes.length > 0 && <ul className="mt-4 text-sm space-y-1">{r.notes.map((n) => <li key={n}>• {n}</li>)}</ul>}
        </>)}
      </Card>

      <Card className="p-5 mt-6">
        <div className="flex items-center gap-2 mb-3"><div className="eyebrow">Simulated customers</div><Pill className="ml-auto">synthetic</Pill></div>
        <div className="flex flex-wrap gap-4 text-sm mb-3">{Object.entries(counts).map(([k, v]) => <span key={k}><b className="tabular">{v}</b> <span className="text-muted">{k}</span></span>)}{!s.customers.length && <span className="text-muted">No simulated leads yet — start selling or marketing.</span>}</div>
        {customers.length > 0 && (
          <div className="overflow-x-auto"><table className="w-full text-sm tabular">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1 font-normal">Name</th><th className="font-normal">Segment</th><th className="font-normal text-right">Would pay</th><th className="font-normal">Status</th><th className="font-normal">Why</th></tr></thead>
            <tbody>{customers.map((c) => <tr key={c.id} className="border-t border-line/60"><td className="py-1.5">{c.name}</td><td className="text-muted">{c.segment}</td><td className="text-right">{fmt(c.wtpCents)}</td><td>{c.status}</td><td className="text-xs text-muted">{c.reason ?? ""}</td></tr>)}</tbody>
          </table></div>
        )}
        <p className="text-xs text-muted mt-3">Simulated buyers are generated from your own price and market assumptions. They are useful for exploring consequences — never evidence of real demand.</p>
      </Card>
    </div>
  );
}

function PublicDiscovery() {
  const { state, run, go } = useWorld();
  const approved = state.reviewedMarket;
  const [term, setTerm] = useState(approved?.topic ?? "");
  const [result, setResult] = useState<MarketSnapshot | null>(approved ?? null);
  const [checked, setChecked] = useState<string[]>(() => approved?.profiles.map((profile) => profile.id) ?? []);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(() => Boolean(approved && Date.now() - Date.parse(approved.retrievedAt) >= 3600_000));
  const [error, setError] = useState("");
  const [compare, setCompare] = useState(false);
  const profiles = result?.profiles ?? [];
  const selected = profiles.filter((profile) => checked.includes(profile.id));
  const visible = profiles.filter((profile) => `${profile.name} ${profile.description}`.toLowerCase().includes(filter.toLowerCase().trim()));

  async function search() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/market-intelligence", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic: term.trim() }), signal: AbortSignal.timeout(17_000) });
      const answer = await res.json();
      if (!res.ok) {
        setError(res.status === 429 ? "The shared research limit was reached. Try again later." : res.status === 400 ? answer.error : "Public discovery is temporarily unavailable. Your existing evidence is still available.");
        return;
      }
      const snapshot = MarketSnapshotSchema.parse(answer.snapshot);
      setResult(snapshot);
      setStale(answer.stale === true);
      setChecked([]);
      setFilter("");
      setCompare(false);
    } catch { setError("Public discovery is temporarily unavailable. Your existing evidence is still available."); }
    finally { setBusy(false); }
  }

  return <Card className="mb-5 overflow-hidden">
    <div className="bg-[#182125] p-5 text-white sm:p-7">
      <h2 className="font-serif text-3xl">Public competitor discovery</h2>
      <p className="mt-2 max-w-2xl text-sm text-white/75">Search Wikidata for a product or industry term. Review each candidate before using it in stakeholder conversations. Only the search term leaves DAYZERO.</p>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <label htmlFor="public-market-term" className="sr-only">Public market search term</label>
        <input className="h-10 min-w-0 flex-1 rounded border border-white/30 bg-black/25 px-3 text-sm" id="public-market-term" maxLength={80} value={term} onChange={(event) => setTerm(event.target.value)} placeholder="e.g. appointment scheduling" />
        <Button type="submit" variant="night" disabled={busy || term.trim().length < 2}><Search size={15} />{busy ? "Searching…" : result ? "Search again" : "Search public records"}</Button>
      </form>
    </div>
    <div className="p-5 sm:p-7">
      {error && <p role="alert" className="mb-3 text-sm text-bad">{error}</p>}
      {approved && <div className="mb-4 flex flex-wrap items-center gap-3 border-b border-line pb-4 text-sm"><Pill tone="good">Approved for this life</Pill><span>{approved.profiles.map((profile) => profile.name).join(", ")}</span><Button size="sm" variant="quiet" disabled={state.ended} onClick={() => void run({ type: "apply_reviewed_market", snapshot: null })}>Remove approval</Button></div>}
      {result && <>
        <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-muted">
          <span>Wikidata · “{result.topic}” · retrieved {new Date(result.retrievedAt).toLocaleString()}</span>
          {stale && <Pill>Older result</Pill>}
        </div>
        {profiles.length === 0 ? <Empty title="No comparable records found">Try a broader product term. Search coverage varies by market.</Empty> : <>
          <label className="mb-3 block max-w-sm text-xs text-muted">Filter results<input className={inputCls} value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
          <div className="grid gap-3 lg:grid-cols-2">
            {visible.map((profile) => <article key={profile.id} className="min-w-0 rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-center gap-2"><h3 className="font-serif text-xl">{profile.name}</h3><Pill>{profile.match === "industry" ? "Industry match" : "Keyword match"}</Pill></div>
              <p className="mt-1 text-sm text-muted">{profile.description || "No public catalog description."}</p>
              <details className="mt-3 text-sm"><summary className="cursor-pointer underline">Public profile and source</summary>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs"><dt>Founded</dt><dd>{profile.inception ?? "Not publicly disclosed in this source"}</dd><dt>Headquarters</dt><dd>{profile.headquarters ?? "Not publicly disclosed in this source"}</dd><dt>Founders</dt><dd>{profile.founders.join(", ") || "Not publicly disclosed in this source"}</dd><dt>Pricing and funding</dt><dd>Insufficient sourced data</dd></dl>
                <div className="mt-2 flex flex-wrap gap-3 text-xs"><a className="underline" href={marketSourceUrl(profile.id)} target="_blank" rel="noreferrer">Wikidata item</a><a className="underline" href={profile.website} target="_blank" rel="noreferrer">Listed website</a></div>
              </details>
              <label className="mt-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={checked.includes(profile.id)} onChange={(event) => setChecked(event.target.checked ? [...checked, profile.id] : checked.filter((key) => key !== profile.id))} />Review {profile.name} for comparison</label>
            </article>)}
          </div>
          {!visible.length && <p className="text-sm text-muted">No profiles match this filter.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={selected.length < 2} aria-expanded={compare} onClick={() => setCompare(!compare)}>Compare selected</Button>
            <Button size="sm" variant="primary" disabled={state.ended || !selected.length} onClick={() => void run({ type: "apply_reviewed_market", snapshot: { ...result, profiles: selected } })}>Approve selected for this timeline</Button>
            {approved && <Button size="sm" variant="quiet" onClick={() => go("boardroom")}>Discuss in the Boardroom <ExternalLink size={13} aria-hidden="true" /></Button>}
          </div>
          {compare && selected.length > 1 && <div className="mt-4 overflow-x-auto"><table className="w-full border-collapse text-left text-sm"><caption className="mb-2 text-left font-medium">Public catalog comparison</caption><thead><tr className="border-b border-line"><th scope="col" className="py-2">Candidate</th><th scope="col" className="p-2">What they offer</th><th scope="col" className="p-2">Founded</th><th scope="col" className="p-2">Price and funding</th></tr></thead><tbody>{selected.map((profile) => <tr key={profile.id} className="border-b border-line"><th scope="row" className="py-2 font-medium"><a href={marketSourceUrl(profile.id)} className="underline">{profile.name}</a></th><td className="p-2">{profile.description || "Not publicly disclosed in this source"}</td><td className="p-2">{profile.inception ?? "Insufficient data"}</td><td className="p-2">Insufficient comparable data</td></tr>)}</tbody></table></div>}
          <p className="mt-4 text-xs text-muted">Approval records a dated snapshot for future discussions and debriefs. Prices and financial assumptions are changed through the normal simulation decisions.</p>
        </>}
      </>}
    </div>
  </Card>;
}
