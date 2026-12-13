import type { Action } from "./actions";
import { fmt } from "./money";
import { housingCosts } from "./housing";
import { commitmentStats, grossMarginPct, grossRevenue, ownershipPct, payingCustomers, refundsTotal, revenue, timeTotals, totalExpenses } from "./metrics";
import type { ConversationTurn, Decision, JudgingResult, SimConfig, SimEvent, SimState, Stakeholder } from "./types";

export interface BlindSpot {
  id: string;
  title: string;
  pattern: string;
  evidence: { eventId?: string; day: number; text: string }[];
  suggestion: string;
  /** An alternative decision the founder can test in a new timeline. */
  experiment?: { label: string; atDecisionId?: string; replaceWith?: Action | null };
}

const ev = (e: SimEvent) => ({ eventId: e.id, day: e.day, text: e.title });

export function blindSpots(s: SimState, cfg: SimConfig, decisions: Decision[]): BlindSpot[] {
  const out: BlindSpot[] = [];
  const E = (t: string) => s.events.filter((e) => e.type === t);

  // Overpromising delivery
  const launch = E("launch").find((e) => e.title.includes("preorders"));
  const lots = s.inventory.lots;
  if (launch && lots.length) {
    const promised = launch.day + s.product.promisedShipDays;
    const lateLot = lots.find((l) => l.originalEtaDay + 2 > promised || l.etaDay > promised);
    if (lateLot) {
      const late = E("late_orders");
      const launchDecision = decisions.find((d) => d.id === launch.decisionId);
      out.push({
        id: "overpromise", title: "Promised delivery faster than supply could deliver",
        pattern: `Preorders promised shipping by about Day ${promised}, but inventory was scheduled for Day ${lateLot.originalEtaDay}${lateLot.etaDay !== lateLot.originalEtaDay ? ` and actually arrived Day ${lateLot.etaDay}` : ""} — no buffer for supplier risk.`,
        evidence: [ev(launch), ...late.slice(0, 2).map(ev), ...E("chargebacks").slice(0, 1).map(ev), ...E("supplier_delay").map(ev)],
        suggestion: "Set ship promises from the supplier's worst case, not best case, and communicate delays before customers ask.",
        experiment: launchDecision ? { label: "Preorders with a 24-day promise", atDecisionId: launchDecision.id, replaceWith: { type: "launch_sales", mode: "preorder", promisedShipDays: 24 } } : undefined,
      });
    }
  }
  // Spending before validating
  const bigSpend = s.events.filter((e) => (e.type === "inventory_ordered" || e.type === "marketing") && e.actor === "founder");
  const firstInterview = E("interview")[0] ?? E("demo")[0];
  const early = bigSpend.filter((e) => !firstInterview || e.day < firstInterview.day);
  if (early.length && s.interviewsDone < 3) {
    const d = decisions.find((x) => x.id === early[0].decisionId);
    out.push({
      id: "spend_before_validate", title: "Committed money before talking to customers",
      pattern: `${early.length} major spending decision(s) before ${firstInterview ? `the first customer conversation on Day ${firstInterview.day}` : "any customer interview"}; ${s.interviewsDone} interview(s) total.`,
      evidence: early.slice(0, 3).map(ev),
      suggestion: "Run 3–5 customer interviews or demos before large inventory or ad spend; they cost hours, not dollars.",
      experiment: d ? { label: "Skip this spend and validate first", atDecisionId: d.id, replaceWith: null } : undefined,
    });
  }
  // Neglecting commitments
  const missed = E("commitment_missed").concat(E("commitment_cancelled"));
  if (missed.length >= 2) out.push({
    id: "neglect_commitments", title: "Personal commitments absorbed the cost of the business",
    pattern: `${missed.length} commitments missed or cancelled. ${s.stakeholders.filter((x) => x.kind === "personal" && x.relationship < 55).map((x) => `${x.name} is at ${x.relationship}/100`).join("; ") || ""}`,
    evidence: missed.slice(0, 4).map(ev),
    suggestion: "Decide which commitments are protected before the week starts; reschedule early instead of missing late.",
  });
  // Conflicts left unresolved
  const conflicts = E("conflict_resolved");
  if (conflicts.length >= 2) out.push({
    id: "unresolved_conflicts", title: "Let double-bookings resolve themselves",
    pattern: `${conflicts.length} times the schedule overlapped and you didn't choose — the higher-stakes default won and something else was dropped.`,
    evidence: conflicts.slice(0, 4).map(ev),
    suggestion: "Check Today each morning for overlaps and decide: reschedule, delegate or decline — with notice.",
  });
  // Ignoring messages
  const ignored = s.messages.filter((m) => m.actionable && !m.handled && m.day < s.day - 2 && m.fromId !== "system");
  if (ignored.length >= 3) out.push({
    id: "ignored_messages", title: "Left stakeholders waiting",
    pattern: `${ignored.length} messages that needed a reply went unanswered for 3+ days.`,
    evidence: ignored.slice(0, 4).map((m) => ({ eventId: m.eventId, day: m.day, text: `${m.subject}` })),
    suggestion: "Batch replies once a day; a short honest update preserves trust better than silence.",
  });
  // Ignoring price objections
  const demand = E("demand");
  const declined = demand.reduce((a, e) => a + Number((e.data as { tooExpensive?: number })?.tooExpensive ?? 0), 0);
  const bought = demand.reduce((a, e) => a + Number((e.data as { sold?: number })?.sold ?? 0), 0);
  if (declined > bought * 2 && declined >= 8 && !E("price_change").length && !E("product_update").length) out.push({
    id: "price_objections", title: "Kept the price despite repeated value objections",
    pattern: `${declined} prospects declined on price/value vs ${bought} who bought; the price and positioning never changed.`,
    evidence: demand.filter((e) => Number((e.data as { tooExpensive?: number })?.tooExpensive ?? 0) > 0).slice(0, 3).map(ev),
    suggestion: "Either prove the value (guarantee, demo, evidence) or test a lower price in a parallel timeline.",
  });
  // Overwork that hurt output
  const tt = timeTotals(s);
  const bugs = E("fatigue_bugs");
  if (tt.shortSleepNights >= 3 || bugs.length) out.push({
    id: "overwork", title: "Worked past the point of usefulness",
    pattern: `${tt.shortSleepNights} nights under 6h of sleep; ${bugs.length} episode(s) of bugs introduced while exhausted. Average sleep ${tt.avgSleepH.toFixed(1)}h.`,
    evidence: [...bugs.slice(0, 3).map(ev), ...E("short_sleep").slice(0, 2).map(ev), ...E("manager_notice").map(ev)],
    suggestion: "In this model, output per hour falls with sleep debt. Sustainable mode often ships more by Day 30 — test it.",
    experiment: (() => { const d = decisions.find((x) => x.action.type === "set_work_mode" && (x.action as { mode: string }).mode === "crunch"); return d ? { label: "Same month in sustainable mode", atDecisionId: d.id, replaceWith: { type: "set_work_mode", mode: "sustainable" } as Action } : undefined; })(),
  });
  // Not delegating
  if (s.team.length && !s.events.some((e) => e.type === "delegate") && tt.avgBizH > 4) out.push({
    id: "no_delegation", title: "Hired help but kept doing everything",
    pattern: `${s.team.length} team member(s) on payroll, yet no tasks were delegated while you averaged ${tt.avgBizH.toFixed(1)}h/day on the business.`,
    evidence: E("hire").map(ev),
    suggestion: "Delegate ops and build blocks to your team; protect your hours for customers and investors.",
  });
  // Ignoring investor feedback
  const passes = E("investor_pass");
  if (passes.length >= 2) out.push({
    id: "investor_fit", title: "Pitched investors whose criteria didn't fit",
    pattern: `${passes.length} investor passes. Recurring reason: ${(passes[0].data as { reasons?: { ok: boolean; text: string }[] })?.reasons?.find((r) => !r.ok)?.text ?? "criteria mismatch"}`,
    evidence: passes.map(ev),
    suggestion: "Match capital to the business: lenders, distributors or customers' preorders may fit better than venture funds.",
  });
  // Cash management
  const crunch = E("cash_crunch")[0] ?? E("overdraft")[0];
  if (crunch) out.push({
    id: "cash", title: "Ran out of cash before obligations came due",
    pattern: `${crunch.title} on Day ${crunch.day}.`,
    evidence: [ev(crunch), ...crunch.causes.map((c) => s.events.find((e) => e.id === c)).filter(Boolean).map((e) => ev(e!))],
    suggestion: "Map every committed outflow (deposits, balances due, rent) on a calendar before committing to the next one.",
  });
  return out;
}

export interface TimelineSummary {
  label: string;
  businessCash: number;
  personalCash: number;
  revenue: number;
  grossRevenue: number;
  refunds: number;
  expenses: number;
  profit: number;
  ownershipPct: number;
  customers: number;
  ordersLate: number;
  avgSleepH: number;
  avgBizH: number;
  commitmentsHonored: number;
  commitmentsMissed: number;
  relationships: { name: string; value: number }[];
  bugs: number;
  quality: number;
  day: number;
  keyEvents: { day: number; title: string; severity: string }[];
}

export function summarize(s: SimState, cfg: SimConfig, label: string): TimelineSummary {
  const tt = timeTotals(s);
  const cs = commitmentStats(s);
  return {
    label,
    businessCash: s.business.balance,
    personalCash: s.personal.balance,
    revenue: revenue(s),
    grossRevenue: grossRevenue(s),
    refunds: refundsTotal(s),
    expenses: totalExpenses(s),
    profit: revenue(s) - totalExpenses(s),
    ownershipPct: ownershipPct(s),
    customers: payingCustomers(s) + s.orders.filter((o) => o.status !== "refunded").length,
    ordersLate: s.events.filter((e) => e.type === "chargebacks").reduce((a, e) => a + Number(e.title.match(/\d+/)?.[0] ?? 0), 0),
    avgSleepH: tt.avgSleepH,
    avgBizH: tt.avgBizH,
    commitmentsHonored: cs.honored,
    commitmentsMissed: cs.missed + cs.cancelled,
    relationships: s.stakeholders.filter((x) => x.kind === "personal").map((x) => ({ name: x.name, value: x.relationship })),
    bugs: s.product.bugs,
    quality: Math.round(s.product.quality),
    day: s.day,
    keyEvents: s.events.filter((e) => e.severity === "critical" || e.severity === "good").filter((e) => !["demand", "fulfillment", "paycheck"].includes(e.type)).slice(-12).map((e) => ({ day: e.day, title: e.title, severity: e.severity })),
  };
}

/** Diff two event logs to find where the lives diverged. */
export function divergence(a: SimState, b: SimState) {
  const keyOf = (e: SimEvent) => `${e.day}|${e.type}|${e.title}`;
  const ka = new Set(a.events.map(keyOf));
  const kb = new Set(b.events.map(keyOf));
  const notable = (e: SimEvent) => e.severity !== "info" && !["demand", "fulfillment"].includes(e.type);
  return {
    onlyA: a.events.filter((e) => !kb.has(keyOf(e)) && notable(e)).slice(0, 14),
    onlyB: b.events.filter((e) => !ka.has(keyOf(e)) && notable(e)).slice(0, 14),
  };
}

export const JUDGE_DIMENSIONS = [
  { key: "customer", label: "Customer usefulness", judge: "Target customer" },
  { key: "differentiation", label: "Product differentiation", judge: "Industry expert" },
  { key: "technical", label: "Technical feasibility", judge: "Technical expert" },
  { key: "market", label: "Market opportunity", judge: "Investor" },
  { key: "financial", label: "Financial viability", judge: "Financial analyst" },
  { key: "operations", label: "Operational sustainability", judge: "Operations specialist" },
  { key: "evidence", label: "Evidence quality", judge: "Industry expert" },
  { key: "understanding", label: "Founder understanding", judge: "Investor" },
] as const;

/** Evidence-grounded evaluation from the simulation record. No arbitrary scores. */
export function offlineJudging(s: SimState, cfg: SimConfig, transcriptFounderTurns: string[]): JudgingResult[] {
  const at = new Date().toISOString();
  const E = (t: string) => s.events.filter((e) => e.type === t);
  const demand = E("demand");
  const sold = demand.reduce((a, e) => a + Number((e.data as { sold?: number })?.sold ?? 0), 0);
  const leads = demand.reduce((a, e) => a + Number((e.data as { total?: number })?.total ?? 0), 0);
  const declined = demand.reduce((a, e) => a + Number((e.data as { tooExpensive?: number })?.tooExpensive ?? 0), 0);
  const gm = grossMarginPct(s, cfg);
  const profile = [...s.product.versions].reverse().find((v) => v.profile)?.profile;
  const r = (dimension: string, judgeId: string, verdict: JudgingResult["verdict"], findings: JudgingResult["findings"]): JudgingResult => ({ id: `j_${dimension}_${s.day}`, day: s.day, at, dimension, judgeId, verdict, findings, mode: "offline" });
  const out: JudgingResult[] = [];
  out.push(r("Customer usefulness", "Target customer", s.interviewsDone >= 3 && sold > 0 ? "mixed" : leads === 0 ? "insufficient_evidence" : sold / Math.max(1, leads) > 0.25 ? "strong" : "weak", [
    { text: `${sold} of ${leads} simulated leads bought (${leads ? Math.round((sold / leads) * 100) : 0}%). ${declined} declined on price/value. Synthetic leads are not market validation.`, evidence: demand.slice(-3).map((e) => e.id) },
    { text: `${s.interviewsDone} customer interview(s)/demo(s) completed. ${s.interviewsDone < 5 ? "Too few to generalize — run real interviews." : "Enough to spot patterns; confirm with real customers."}`, evidence: E("interview").concat(E("demo")).map((e) => e.id) },
  ]));
  out.push(r("Product differentiation", "Industry expert", profile ? "mixed" : "insufficient_evidence", [
    profile ? { text: `Visual evidence shows: ${profile.observed.slice(0, 3).join("; ")}. Unverified claims: ${profile.claims.slice(0, 2).join("; ") || "none stated"}.`, evidence: [] } : { text: "No product evidence captured in Product Lab. Differentiation is asserted, not shown.", evidence: [] },
    { text: `Competitor anchors: ${Object.entries(s.market.competitorPrices).map(([n, p]) => `${n} at ${fmt(p)}`).join(", ") || "none recorded"} vs your ${fmt(s.priceCents)}.`, evidence: E("competitor_price").map((e) => e.id) },
  ]));
  out.push(r("Technical feasibility", "Technical expert", cfg.business.archetype === "tech" ? (s.product.launched && s.product.bugs <= 2 ? "strong" : s.product.launched ? "mixed" : "weak") : (profile ? "mixed" : "insufficient_evidence"), [
    cfg.business.archetype === "tech"
      ? { text: `${s.features.filter((f) => f.shippedDay).length} milestone(s) shipped; ${s.product.bugs} open bugs; ${E("fatigue_bugs").length} fatigue-related bug episodes.`, evidence: [...E("feature_shipped"), ...E("fatigue_bugs")].map((e) => e.id) }
      : { text: `${E("return").length} defect returns recorded. Durability and materials are not verifiable from photos — get lab or field testing.`, evidence: E("return").map((e) => e.id) },
    ...(E("outage").length ? [{ text: E("outage")[0].title + ". " + E("outage")[0].detail, evidence: E("outage").map((e) => e.id) }] : []),
  ]));
  const passes = E("investor_pass");
  const offers = E("offer_received").filter((e) => e.title.includes("investment"));
  out.push(r("Market opportunity", "Investor", offers.length ? "mixed" : passes.length ? "weak" : "insufficient_evidence", [
    { text: `${offers.length} simulated investment offer(s), ${passes.length} pass(es). These are fictional and not real investor interest.`, evidence: [...offers, ...passes].map((e) => e.id) },
    ...passes.slice(0, 2).map((p) => ({ text: p.detail, evidence: [p.id] })),
  ]));
  out.push(r("Financial viability", "Financial analyst", gm >= 55 && s.business.balance > 0 ? "mixed" : "weak", [
    { text: `Gross margin ${gm}% at ${fmt(s.priceCents)} (unit ${fmt(s.unitCostCents)}, fulfillment ${fmt(cfg.business.variableCostCents)}). Revenue ${fmt(revenue(s))}, expenses ${fmt(totalExpenses(s))}, refunds ${fmt(refundsTotal(s))}.`, evidence: [] },
    { text: `Business cash ${fmt(s.business.balance)}; personal ${fmt(s.personal.balance)}${s.personal.balance < cfg.founder.emergencyReserve ? ` — below your ${fmt(cfg.founder.emergencyReserve)} reserve` : ""}.`, evidence: [...E("cash_crunch"), ...E("overdraft")].map((e) => e.id) },
  ]));
  const late = E("late_orders"), cb = E("chargebacks");
  const tt = timeTotals(s);
  out.push(r("Operational sustainability", "Operations specialist", cb.length || tt.shortSleepNights > 4 ? "weak" : late.length ? "mixed" : "strong", [
    { text: late.length ? `${late.length} day(s) with late orders; ${cb.length} chargeback event(s).` : "No late-order days recorded.", evidence: [...late.slice(0, 2), ...cb].map((e) => e.id) },
    { text: `Founder averaged ${tt.avgBizH.toFixed(1)}h/day on the business and ${tt.avgSleepH.toFixed(1)}h sleep; ${tt.shortSleepNights} short nights.`, evidence: E("short_sleep").map((e) => e.id) },
  ]));
  const numericAnswers = transcriptFounderTurns.filter((t) => /\d/.test(t)).length;
  out.push(r("Evidence quality", "Industry expert", profile && s.interviewsDone >= 3 ? "mixed" : "weak", [
    { text: `${profile ? "Product images analyzed" : "No product images"}; ${s.interviewsDone} interviews; ${cfg.research?.sources.length ?? 0} sourced market facts.`, evidence: [] },
    { text: "All customer and investor reactions here are simulated. Treat them as hypotheses to test.", evidence: [] },
  ]));
  out.push(r("Founder understanding", "Investor", transcriptFounderTurns.length === 0 ? "insufficient_evidence" : numericAnswers >= Math.ceil(transcriptFounderTurns.length / 2) ? "strong" : "mixed", [
    { text: transcriptFounderTurns.length ? `${numericAnswers} of ${transcriptFounderTurns.length} answers used specific numbers.` : "No pitch answers recorded yet — pitch the panel first.", evidence: [] },
  ]));
  return out;
}

/** Keeps each panelist's feedback tied to the answer, follow-up and evidence actually on record. */
export function evaluateJudgingSession(
  state: SimState, cfg: SimConfig, judges: Stakeholder[], turns: ConversationTurn[],
): JudgingResult[] {
  const profile = [...state.product.versions].reverse().find((version) => version.profile)?.profile;
  const events = state.events.filter((event) => ["evidence", "interview", "demo", "feature_shipped", "late_orders", "demand"].includes(event.type)).slice(-3);
  const quote = (text: string) => "“" + text.trim().slice(0, 400) + (text.trim().length > 400 ? "…" : "") + "”";
  return judges.map((judge) => {
    const latest = turns.findLastIndex((turn) => turn.speaker === judge.id);
    const reply = turns[latest];
    const pitch = latest < 1 ? undefined : turns.slice(0, latest).findLast((turn) => turn.speaker === "founder");
    const observations = profile?.observed.filter(Boolean) ?? [];
    const answered = latest >= 0 && turns.slice(latest + 1).some((turn) => turn.speaker === "founder");
    return {
      id: "session_" + (reply?.id ?? turns[0]?.id) + "_" + judge.id,
      judgeId: judge.name, dimension: judge.title, day: state.day, at: reply?.at ?? turns[0]?.at ?? new Date().toISOString(),
      mode: reply?.mode === "llm" ? "llm" : "offline",
      verdict: pitch && observations.length ? "mixed" : "insufficient_evidence",
      findings: [
        { text: pitch ? "Founder said " + quote(pitch.text) : "This judge has not heard an answer yet.", evidence: [] },
        { text: reply ? (answered ? "Panel follow-up " : "Open follow-up ") + quote(reply.text) : "Invite this reviewer to ask a question before closing the room.", evidence: [] },
        { text: observations.length ? "Recorded visual evidence: " + observations.slice(0, 2).join("; ") : "No visual observations were recorded. Demonstrate the specific claim before treating it as established.", evidence: events.filter((event) => /evidence|demo/.test(event.type)).map((event) => event.id) },
        { text: `${cfg.business.name} recorded ${state.interviewsDone} customer interview(s) or demos, and ${fmt(revenue(state))} in simulated net revenue.`, evidence: events.map((event) => event.id) },
      ],
    };
  });
}

export interface Debrief {
  summary: ReturnType<typeof summarize>;
  blindSpots: BlindSpot[];
  criticalDecisions: { day: number; title: string; eventId: string }[];
  uncertainties: string[];
  validateNext: string[];
}

export function debrief(s: SimState, cfg: SimConfig, decisions: Decision[]): Debrief {
  const crit = s.events.filter((e) => e.actor === "founder" && ["inventory_ordered", "launch", "offer_accepted", "quit_job", "hire", "work_mode", "price_change", "commitment_cancelled", "transfer", "marketing", "respond_offer", "job_hours"].includes(e.type));
  const uncertainties = [
    `Real willingness to pay at ${fmt(s.priceCents)} — simulated buyers are drawn around your own price assumption.`,
    cfg.business.archetype === "consumer" ? "Actual supplier lead times, defect rates and landed cost." : "Real API/infrastructure cost per active user and churn.",
    "Customer acquisition cost on real channels.",
    "How your actual relationships and energy respond — the simulation uses simple, fictional models.",
  ];
  const validateNext = [
    `Talk to 10 real ${cfg.business.targetCustomer || "target customers"} before committing more than ${fmt(Math.round(cfg.founder.savings * 0.15))}.`,
    cfg.business.archetype === "consumer" ? "Get two written supplier quotes with lead times and a sample run before a full order." : "Ship the smallest version to 5 real users and measure weekly return.",
    `Protect ${fmt(housingCosts(s, cfg).rent * 3)} (3 months of rent) before further transfers into the business.`,
  ];
  return { summary: summarize(s, cfg, "This timeline"), blindSpots: blindSpots(s, cfg, decisions), criticalDecisions: crit.map((e) => ({ day: e.day, title: e.title, eventId: e.id })), uncertainties, validateNext };
}
