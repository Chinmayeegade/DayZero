import type { Cents } from "./money";
import type { SimConfig, SimState, TxnCategory } from "./types";

const sumCat = (s: SimState, cats: TxnCategory[], ledger: "business" | "personal" = "business", fromDay = 0): Cents =>
  s[ledger].txns.filter((t) => cats.includes(t.category) && t.day >= fromDay).reduce((a, t) => a + t.amount, 0);

export function revenue(s: SimState, fromDay = 0): Cents {
  return sumCat(s, ["revenue"], "business", fromDay) + sumCat(s, ["refund"], "business", fromDay);
}
export const grossRevenue = (s: SimState) => sumCat(s, ["revenue"]);
export const refundsTotal = (s: SimState) => -sumCat(s, ["refund"]);

export function expenses(s: SimState): Record<string, Cents> {
  const out: Record<string, Cents> = {};
  for (const t of s.business.txns) if (t.amount < 0 && t.category !== "transfer" && t.category !== "refund") out[t.category] = (out[t.category] ?? 0) - t.amount;
  return out;
}

export const totalExpenses = (s: SimState) => Object.values(expenses(s)).reduce((a, b) => a + b, 0);

/** Contribution margin per unit/subscription as a percent, from current price & cost assumptions. */
export function grossMarginPct(s: SimState, cfg: SimConfig): number {
  if (s.priceCents <= 0) return 0;
  if (cfg.business.archetype === "tech") {
    const infraPerUserMonth = cfg.business.variableCostCents * 30;
    return Math.round(((s.priceCents - infraPerUserMonth) / s.priceCents) * 100);
  }
  return Math.round(((s.priceCents - s.unitCostCents - cfg.business.variableCostCents) / s.priceCents) * 100);
}

export function payingCustomers(s: SimState): number {
  return s.customers.filter((c) => c.status === "customer").length;
}

export function mrr(s: SimState, cfg: SimConfig): Cents {
  return cfg.business.archetype === "tech" ? payingCustomers(s) * s.priceCents : 0;
}

/** Average daily net burn over the last `window` days (business), excluding transfers and funding. */
export function dailyBurn(s: SimState, window = 7): Cents {
  const from = Math.max(1, s.day - window);
  const txns = s.business.txns.filter((t) => t.day >= from && t.day < s.day && !["transfer", "capital", "funding", "loan", "owner_draw"].includes(t.category));
  const days = Math.max(1, s.day - from);
  const net = txns.reduce((a, t) => a + t.amount, 0);
  return Math.round(-net / days);
}

export function runwayDays(s: SimState): number | null {
  const burn = dailyBurn(s);
  if (burn <= 0) return null; // not burning
  return Math.floor(s.business.balance / burn);
}

export function monthlyRevenueRunRate(s: SimState): Cents {
  const from = Math.max(1, s.day - 7);
  const r = s.business.txns.filter((t) => (t.category === "revenue" || t.category === "refund") && t.day >= from).reduce((a, t) => a + t.amount, 0);
  const days = Math.max(1, s.day - from + 1);
  return Math.round((r / days) * 30);
}

export function ownershipPct(s: SimState): number {
  return s.founderEquityBps / 100;
}

export function commitmentStats(s: SimState) {
  const done = s.commitments.filter((c) => c.day < s.day || s.ended);
  return {
    honored: done.filter((c) => c.status === "honored").length,
    missed: done.filter((c) => c.status === "missed").length,
    cancelled: done.filter((c) => c.status === "cancelled").length,
    rescheduled: s.commitments.filter((c) => c.status === "rescheduled").length,
  };
}

export function timeTotals(s: SimState) {
  const r = s.records;
  const sum = (k: keyof (typeof r)[number]) => r.reduce((a, x) => a + (x[k] as number), 0);
  return {
    days: r.length,
    sleepMin: sum("sleepMin"),
    bizMin: sum("bizMin"),
    jobMin: sum("jobMin"),
    personalMin: sum("personalMin"),
    restMin: sum("restMin"),
    exerciseMin: sum("exerciseMin"),
    avgSleepH: r.length ? sum("sleepMin") / r.length / 60 : 0,
    avgBizH: r.length ? sum("bizMin") / r.length / 60 : 0,
    shortSleepNights: r.filter((x) => x.sleepMin < 360).length,
  };
}

export function lateOrders(s: SimState) {
  return s.orders.filter((o) => (o.status === "preorder" || o.status === "backordered" || o.status === "paid") && o.promisedDay < s.day);
}
