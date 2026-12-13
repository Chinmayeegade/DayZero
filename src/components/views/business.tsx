"use client";

import { useState } from "react";
import { dailyBurn, expenses, grossMarginPct, grossRevenue, lateOrders, monthlyRevenueRunRate, mrr, payingCustomers, refundsTotal, revenue, runwayDays, totalExpenses } from "@/engine/metrics";
import { fmt } from "@/engine/money";
import { dollarsShort, LineSeries } from "@/components/charts";
import { MarketingForm, OrderInventoryForm, TransferForm } from "@/components/forms";
import { Button, Card, cn, Empty, inputCls, Pill, SectionTitle, sevDot, Stat } from "@/components/ui";
import { useWorld } from "@/components/workspace";

export function BusinessView() {
  const { state: s, cfg, run } = useWorld();
  const [form, setForm] = useState<"inv" | "mkt" | "xfer" | null>(null);
  const [price, setPrice] = useState(s.priceCents / 100);
  const consumer = cfg.business.archetype !== "tech";
  const burn = dailyBurn(s);
  const runway = runwayDays(s);
  const late = lateOrders(s);
  const exp = Object.entries(expenses(s)).sort((a, b) => b[1] - a[1]);
  const cashData = s.records.map((r) => ({ day: r.day, business: r.businessCash, personal: r.personalCash }));
  const revData = s.records.map((r) => ({ day: r.day, revenue: r.revenueToDate }));
  const bizTxns = s.business.txns.slice().reverse().slice(0, 20);
  const payable = s.inventory.lots.filter((l) => l.status !== "arrived").reduce((a, l) => a + l.balanceDueCents, 0);
  return (
    <div>
      <SectionTitle eyebrow="Business" title={cfg.business.name}>
        <Pill>{cfg.business.venture?.industry ?? cfg.business.archetype}</Pill>
        {s.product.launched ? <Pill tone="good">Selling · {s.product.salesMode.replace("_", " ")}</Pill> : <Pill>Not selling yet</Pill>}
      </SectionTitle>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat className="bg-card border border-line rounded-lg p-4" label="Business cash" value={fmt(s.business.balance)} tone={s.business.balance < 0 ? "bad" : undefined} sub="Separate from your savings" />
        <Stat className="bg-card border border-line rounded-lg p-4" label="Net revenue" value={fmt(revenue(s))} sub={`${fmt(grossRevenue(s))} gross · ${fmt(refundsTotal(s))} refunded`} />
        <Stat className="bg-card border border-line rounded-lg p-4" label={consumer ? "Gross margin / unit" : "Margin / subscriber"} value={`${grossMarginPct(s, cfg)}%`} tone={grossMarginPct(s, cfg) < 40 ? "warn" : undefined} sub={`Price ${fmt(s.priceCents)}`} />
        <Stat className="bg-card border border-line rounded-lg p-4" label="Runway" value={runway == null ? "Not burning" : `${runway} days`} sub={`Burn ${fmt(Math.max(0, burn))}/day (7-day avg)${payable ? ` · excludes ${fmt(payable)} due to supplier` : ""}`} tone={(runway != null && runway < 14) || payable > s.business.balance ? "bad" : undefined} />
        <Stat className="bg-card border border-line rounded-lg p-4" label={consumer ? "Orders" : "Paying customers"} value={consumer ? s.orders.filter((o) => o.status !== "refunded").length : payingCustomers(s)} sub={consumer ? `${late.length} late` : `MRR ${fmt(mrr(s, cfg))}`} tone={late.length ? "warn" : undefined} />
        <Stat className="bg-card border border-line rounded-lg p-4" label="Revenue run-rate" value={fmt(monthlyRevenueRunRate(s))} sub="per month, last 7 days" />
        <Stat className="bg-card border border-line rounded-lg p-4" label="Total expenses" value={fmt(totalExpenses(s))} />
        <Stat className="bg-card border border-line rounded-lg p-4" label="Your ownership" value={`${(s.founderEquityBps / 100).toFixed(1)}%`} sub={s.capTable.length > 1 ? `${s.capTable.length - 1} investor(s)` : "No outside investors"} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
        <Card className="p-5"><div className="eyebrow mb-3">Cash by ledger, end of each day</div><LineSeries data={cashData} series={[{ key: "business", label: "Business" }, { key: "personal", label: "Personal" }]} format={dollarsShort} zero /></Card>
        <Card className="p-5"><div className="eyebrow mb-3">Cumulative net revenue</div><LineSeries data={revData} series={[{ key: "revenue", label: "Net revenue" }]} format={dollarsShort} /></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mt-6">
        <Card className="p-5">
          <div className="eyebrow mb-3">Moves</div>
          <div className="grid gap-2">
            <Button onClick={() => setForm("xfer")}>Move money between ledgers</Button>
            {consumer && <Button onClick={() => setForm("inv")}>Order inventory</Button>}
            <Button onClick={() => setForm("mkt")}>Run marketing</Button>
            {!s.product.launched ? (
              consumer ? (<>
                <Button onClick={() => run({ type: "launch_sales", mode: "in_stock" })}>Start selling from stock</Button>
                <Button onClick={() => run({ type: "launch_sales", mode: "preorder", promisedShipDays: 14 })}>Open preorders (ship in 14 days)</Button>
              </>) : <Button onClick={() => run({ type: "launch_sales", mode: "subscription" })}>Open subscriptions</Button>
            ) : <Button variant="quiet" onClick={() => run({ type: "pause_sales" })}>Pause sales</Button>}
            {late.length > 0 && <Button variant="danger" onClick={() => run({ type: "refund_orders", scope: "late" })}>Refund {late.length} late order(s)</Button>}
          </div>
          <form className="mt-4 flex gap-2 items-end" onSubmit={(e) => { e.preventDefault(); run({ type: "set_price", priceCents: Math.round(price * 100) }); }}>
            <label className="text-xs flex-1">Price ($)<input type="number" min={1} step="1" className={inputCls} value={price} onChange={(e) => setPrice(parseFloat(e.target.value) || 0)} /></label>
            <Button type="submit" disabled={Math.round(price * 100) === s.priceCents}>Set price</Button>
          </form>
        </Card>

        <Card className="p-5">
          <div className="eyebrow mb-3">{consumer ? "Inventory & supply" : "Product build"}</div>
          {consumer ? (<>
            <div className="text-sm tabular">{s.inventory.onHand} on hand · {s.inventory.reserved} reserved for orders</div>
            <div className="mt-3 space-y-2">
              {s.inventory.lots.length === 0 && <div className="text-sm text-muted">No inventory ordered.</div>}
              {s.inventory.lots.map((l) => {
                const sup = s.stakeholders.find((x) => x.id === l.supplierId);
                return (
                  <div key={l.id} className="text-sm border-b border-line/70 pb-2">
                    <div className="flex justify-between"><span>{l.units} units · {sup?.name}</span><Pill tone={l.status === "arrived" ? "good" : l.etaDay > l.originalEtaDay ? "warning" : "neutral"}>{l.status === "arrived" ? "arrived" : `ETA day ${l.etaDay}`}</Pill></div>
                    <div className="text-xs text-muted tabular">{fmt(l.unitCostCents)}/unit{l.balanceDueCents > 0 ? ` · ${fmt(l.balanceDueCents)} due on arrival` : ""}{l.etaDay > l.originalEtaDay ? ` · was due day ${l.originalEtaDay}` : ""}</div>
                  </div>
                );
              })}
            </div>
          </>) : (<>
            <div className="text-sm">Quality {Math.round(s.product.quality)}/100 · {s.product.bugs} open bugs</div>
            <div className="mt-3 space-y-3">
              {s.features.map((f) => (
                <div key={f.id}><div className="flex justify-between text-sm"><span>{f.name}</span><span className="text-muted tabular">{f.shippedDay ? `shipped day ${f.shippedDay}` : `${Math.round(f.hoursDone)}/${f.hoursNeeded}h`}</span></div>
                  <div className="h-1.5 bg-paper-2 rounded mt-1"><div className={cn("h-full rounded", f.shippedDay ? "bg-good" : "bg-ink")} style={{ width: `${Math.min(100, (f.hoursDone / f.hoursNeeded) * 100)}%` }} /></div></div>
              ))}
            </div>
            <p className="text-xs text-muted mt-3">Build hours come from your calendar. Tired hours create bugs.</p>
          </>)}
          {s.team.length > 0 && <div className="mt-4"><div className="eyebrow mb-2">Team</div>{s.team.map((e) => <div key={e.id} className="flex justify-between text-sm py-1"><span>{e.name} · {e.role}</span><span className="tabular text-muted">{fmt(e.weeklyCostCents)}/wk <button className="ml-2 underline" onClick={() => run({ type: "let_go", employeeId: e.id })}>let go</button></span></div>)}</div>}
        </Card>

        <Card className="p-5">
          <div className="eyebrow mb-3">Where the money went</div>
          {exp.length === 0 ? <div className="text-sm text-muted">No business expenses yet.</div> : exp.map(([k, v]) => (
            <div key={k} className="py-1.5"><div className="flex justify-between text-sm"><span className="capitalize">{k.replace(/_/g, " ")}</span><span className="tabular">{fmt(v)}</span></div>
              <div className="h-1.5 bg-paper-2 rounded mt-1"><div className="h-full rounded bg-ink-2" style={{ width: `${(v / exp[0][1]) * 100}%` }} /></div></div>
          ))}
        </Card>
      </div>

      <Card className="p-5 mt-6">
        <div className="eyebrow mb-3">Business ledger · latest entries</div>
        {bizTxns.length === 0 ? <Empty title="No entries" /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm tabular">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1">Day</th><th>Memo</th><th>Category</th><th className="text-right">Amount</th></tr></thead>
            <tbody>{bizTxns.map((t) => <tr key={t.id} className="border-t border-line/60"><td className="py-1.5 pr-3">{t.day}</td><td className="pr-3">{t.memo}{t.transferId && <span className="text-xs text-muted"> · transfer</span>}</td><td className="text-muted capitalize pr-3">{t.category.replace(/_/g, " ")}</td><td className={cn("text-right", t.amount < 0 ? "text-bad" : "text-good")}>{fmt(t.amount)}</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>

      <RecentBusinessEvents />
      <OrderInventoryForm open={form === "inv"} onClose={() => setForm(null)} />
      <MarketingForm open={form === "mkt"} onClose={() => setForm(null)} />
      <TransferForm open={form === "xfer"} onClose={() => setForm(null)} />
    </div>
  );
}

function RecentBusinessEvents() {
  const { state } = useWorld();
  const ev = state.events.filter((e) => e.severity !== "info" && !["short_sleep", "commitment_missed", "commitment_honored", "personal_strain", "paycheck", "rent"].includes(e.type)).slice(-10).reverse();
  if (!ev.length) return null;
  return (
    <Card className="p-5 mt-6">
      <div className="eyebrow mb-3">What changed</div>
      {ev.map((e) => <div key={e.id} className="flex gap-3 py-1.5 text-sm"><span className={cn(sevDot(e.severity), "mt-1.5")} /><span className="text-muted tabular w-12 shrink-0">Day {e.day}</span><span><span className="font-medium">{e.title}</span> <span className="text-ink-2">{e.detail}</span></span></div>)}
    </Card>
  );
}
