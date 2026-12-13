import { emit, message, nextId, remember } from "./core";
import { dollars, fmt } from "./money";
import { grossMarginPct, monthlyRevenueRunRate, payingCustomers } from "./metrics";
import type { Offer, SimConfig, SimState, Stakeholder } from "./types";

export interface InvestorVerdict {
  decision: "offer" | "conditional" | "pass";
  reasons: { ok: boolean; text: string }[];
  amountCents: number;
  valuationCents: number;
  equityBps: number;
  conditions: string[];
}

/** Deterministic investment evaluation. The LLM may voice it; it never decides it. */
export function evaluateInvestor(s: SimState, cfg: SimConfig, inv: Stakeholder): InvestorVerdict {
  const p = inv.investor!;
  const arch = cfg.business.archetype;
  const gm = grossMarginPct(s, cfg);
  const runRate = monthlyRevenueRunRate(s);
  const customers = payingCustomers(s) + s.orders.filter((o) => o.status !== "refunded").length;
  const shippedFeatures = s.features.filter((f) => f.shippedDay).length;
  const reasons: InvestorVerdict["reasons"] = [];
  let hard = 0, soft = 0;

  if (p.ventureOnly && (arch === "consumer" || arch === "service")) {
    reasons.push({ ok: false, text: `Thesis mismatch: ${inv.name} invests in venture-scale platforms; a single-product ${arch} business can be a good business without fitting a venture fund.` });
    hard++;
  }
  if (p.ventureOnly && arch === "tech" && s.employed && !s.jobHoursReduced) {
    reasons.push({ ok: false, text: "Founder is still employed full-time; this fund only backs full-time founders." });
    hard++;
  }
  if (runRate >= p.minMonthlyRevenue) reasons.push({ ok: true, text: `Revenue run-rate ${fmt(runRate)}/mo meets the ${fmt(p.minMonthlyRevenue)}/mo bar.` });
  else {
    const close = runRate >= p.minMonthlyRevenue * 0.4;
    reasons.push({ ok: false, text: `Revenue run-rate ${fmt(runRate)}/mo is below the ${fmt(p.minMonthlyRevenue)}/mo bar.` });
    if (close || p.minMonthlyRevenue <= dollars(1000)) soft++;
    else hard++;
  }
  if (gm >= p.minGrossMarginPct) reasons.push({ ok: true, text: `Gross margin ${gm}% meets the ${p.minGrossMarginPct}% bar.` });
  else { reasons.push({ ok: false, text: `Gross margin ${gm}% is below the ${p.minGrossMarginPct}% bar (price ${fmt(s.priceCents)}, unit cost ${fmt(s.unitCostCents)}).` }); soft++; }
  if (s.interviewsDone >= p.wantsInterviews) reasons.push({ ok: true, text: `${s.interviewsDone} customer interviews completed.` });
  else { reasons.push({ ok: false, text: `Only ${s.interviewsDone} of ${p.wantsInterviews} expected customer interviews.` }); soft++; }
  if (arch === "tech") {
    if (s.product.launched) reasons.push({ ok: true, text: `Working product with ${shippedFeatures} shipped milestone(s).` });
    else { reasons.push({ ok: false, text: "No working MVP yet." }); soft++; }
  }
  if (customers > 0) reasons.push({ ok: true, text: `${customers} paying customer(s)/orders on record.` });
  if (s.product.bugs > 4) { reasons.push({ ok: false, text: `${s.product.bugs} open quality issues logged.` }); soft++; }

  const decision: InvestorVerdict["decision"] = hard > 0 ? "pass" : soft === 0 ? "offer" : soft <= 2 ? "conditional" : "pass";
  // Valuation scales with traction inside the investor's band
  const traction = Math.min(1, runRate / Math.max(1, p.minMonthlyRevenue * 3));
  const valuation = Math.round((p.minValuation + (p.maxValuation - p.minValuation) * traction) / 100000) * 100000;
  const amount = decision === "offer" ? p.checkMax : p.checkMin;
  const equityBps = Math.round((amount / (valuation + amount)) * 10000);
  const conditions = decision === "conditional" ? reasons.filter((r) => !r.ok).map((r) => `Resolve: ${r.text}`) : [];
  return { decision, reasons, amountCents: amount, valuationCents: valuation, equityBps, conditions };
}

export function makeOffer(s: SimState, from: Stakeholder, o: Omit<Offer, "id" | "day" | "status" | "fromId" | "eventId">, causes: string[]): Offer {
  const ev = emit(s, { type: "offer_received", title: `${from.name}: ${o.kind} offer`, detail: `${fmt(o.amountCents)}${o.equityBps ? ` for ${(o.equityBps / 100).toFixed(1)}%` : ""}${o.aprBps ? ` at ${(o.aprBps / 100).toFixed(1)}% APR` : ""}. ${o.conditions.join(" ")}`, actor: from.id, severity: "good", causes });
  const offer: Offer = { ...o, id: nextId(s, "of"), day: s.day, status: "open", fromId: from.id, eventId: ev.id };
  s.offers.push(offer);
  message(s, { fromId: from.id, channel: "email", subject: `${o.kind === "investment" ? "Term sheet (simulated)" : o.kind === "loan" ? "Loan offer (simulated)" : "Proposal"} — ${from.name}`, body: [o.rationale.join(" "), ...o.conditions.map((c) => `• ${c}`), `Expires end of Day ${o.expiresDay}.`].filter(Boolean).join("\n"), actionable: { kind: "offer", refId: offer.id }, causes: [ev.id], eventId: ev.id });
  remember(s, from.id, `Made a ${o.kind} offer of ${fmt(o.amountCents)}`, ev.id);
  return offer;
}

export function runPitch(s: SimState, cfg: SimConfig, inv: Stakeholder, causes: string[]) {
  const v = evaluateInvestor(s, cfg, inv);
  s.pitchesDone.push(inv.id);
  if (v.decision === "pass") {
    const ev = emit(s, { type: "investor_pass", title: `${inv.name} passed`, detail: v.reasons.filter((r) => !r.ok).map((r) => r.text).join(" "), actor: inv.id, severity: "warning", causes, data: { reasons: v.reasons } });
    message(s, { fromId: inv.id, channel: "email", subject: "Thanks for the pitch", body: `Thank you for walking me through ${cfg.business.name}. I'm going to pass for now. Candidly:\n${v.reasons.filter((r) => !r.ok).map((r) => `• ${r.text}`).join("\n")}\n${v.reasons.some((r) => r.ok) ? `What worked: ${v.reasons.filter((r) => r.ok).map((r) => r.text).join(" ")}` : ""}`, causes: [ev.id], eventId: ev.id });
    remember(s, inv.id, `Heard the pitch and passed: ${v.reasons.filter((r) => !r.ok).map((r) => r.text).join(" ")}`, ev.id);
    return v;
  }
  makeOffer(s, inv, {
    kind: "investment",
    amountCents: v.amountCents,
    equityBps: v.equityBps,
    expiresDay: Math.min(30, s.day + 5),
    conditions: v.conditions,
    rationale: [`Simulated ${v.decision === "conditional" ? "conditional " : ""}offer at a ${fmt(v.valuationCents)} pre-money valuation.`, ...v.reasons.filter((r) => r.ok).map((r) => r.text)],
  }, causes);
  return v;
}

export function runLenderReview(s: SimState, cfg: SimConfig, lender: Stakeholder, causes: string[]) {
  const employed = s.employed && !s.jobHoursReduced;
  const amount = employed ? dollars(10000) : dollars(5000);
  const apr = employed ? 1150 : 1450;
  if (s.personal.balance < 0) {
    const ev = emit(s, { type: "loan_declined", title: `${lender.name} declined the loan`, detail: "Personal account is overdrawn; repayment capacity can't be shown.", actor: lender.id, severity: "warning", causes });
    message(s, { fromId: lender.id, channel: "email", subject: "Loan application", body: "We can't approve at this time. Your personal account shows a negative balance, so we can't establish repayment capacity.", causes: [ev.id] });
    return;
  }
  makeOffer(s, lender, { kind: "loan", amountCents: amount, aprBps: apr, termDays: 365, expiresDay: Math.min(30, s.day + 7), conditions: [employed ? "Personal guarantee required." : "Personal guarantee required; rate +3 pts without W-2 income."], rationale: [`Small-business term loan for ${cfg.business.name}.`] }, causes);
}

export function runDistributorReview(s: SimState, cfg: SimConfig, d: Stakeholder, causes: string[]) {
  const sold = s.orders.filter((o) => o.status !== "refunded").length;
  const returnsRate = sold ? s.orders.filter((o) => o.status === "refunded").length / sold : 0;
  if (sold < 12 || returnsRate > 0.15) {
    const why = sold < 12 ? `only ${sold} direct sales so far — they want to see at least a dozen` : `a ${(returnsRate * 100).toFixed(0)}% refund rate`;
    const ev = emit(s, { type: "distributor_pass", title: `${d.name} isn't ready to stock you`, detail: `Buyer cited ${why}.`, actor: d.id, severity: "info", causes });
    message(s, { fromId: d.id, channel: "email", subject: "Following up", body: `Appreciate the samples. We're not ready to place a PO — ${why}. Come back when you have more sell-through.`, causes: [ev.id] });
    return;
  }
  const units = 120;
  const wholesale = Math.round(s.priceCents * 0.5);
  makeOffer(s, d, { kind: "contract", amountCents: units * wholesale, expiresDay: Math.min(30, s.day + 4), conditions: [`${units} units at ${fmt(wholesale)} wholesale (50% of retail).`, "Net-30 payment: cash arrives after the simulation window.", "Units ship from your inventory within 5 days."], rationale: [`Sell-through looks real (${sold} orders).`] }, causes);
}
