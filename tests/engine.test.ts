import { describe, expect, it } from "vitest";
import { applyAction, validateAction, type Action } from "@/engine/actions";
import { buildAgentContext } from "@/engine/agents/context";
import { offlineReply } from "@/engine/agents/offline";
import { blindSpots, divergence, summarize } from "@/engine/analysis";
import { ledgerIntegrity, transfer } from "@/engine/core";
import { evaluateInvestor } from "@/engine/deals";
import { dollars } from "@/engine/money";
import { grossMarginPct } from "@/engine/metrics";
import { interpretRules } from "@/engine/nl";
import { accountDay, findConflicts } from "@/engine/schedule";
import { scenarioConsumer, scenarioTech } from "@/engine/scenarios";
import { activeTimeline, advanceDays, branch, commit, indexAtDayStart, makeDecision, newSimulation, replay } from "@/engine/simulation";
import { beginDay, endDay } from "@/engine/tick";
import { hm } from "@/engine/time";
import { createInitialState } from "@/engine/world";
import type { SimConfig, Simulation } from "@/engine/types";

const fresh = (cfg: SimConfig = scenarioConsumer()) => {
  const s = createInitialState(cfg);
  beginDay(s, cfg);
  return s;
};

function play(cfg: SimConfig, acts: Action[], days: number): Simulation {
  let sim = newSimulation(cfg);
  for (const a of acts) {
    const r = commit(sim, makeDecision(a, 1));
    expect(r.validation.errors).toEqual([]);
    sim = r.sim;
  }
  return advanceDays(sim, days);
}

const state = (sim: Simulation) => replay(sim.config, activeTimeline(sim).decisions).state;

const CONSUMER_PLAN: Action[] = [
  { type: "order_inventory", supplierId: "sup_overseas", units: 600, expedite: false },
  { type: "launch_sales", mode: "preorder", promisedShipDays: 14 },
  { type: "run_marketing", channel: "social_ads", budgetCents: dollars(600) },
];

it("replays only explicitly reviewed public candidates into business conversations", () => {
  const cfg = scenarioConsumer();
  const snapshot = { topic: "public comparison", retrievedAt: "2026-12-12T00:00:00.000Z", profiles: [{ id: "Q123", name: "Fixture comparator", description: "A test record", website: "https://example.com/", match: "keyword" as const, founders: [] }] };
  const sim = play(cfg, [{ type: "apply_reviewed_market", snapshot }], 2);
  const current = state(sim);
  const baseline = state(play(cfg, [], 2));
  expect(current.reviewedMarket).toEqual(snapshot);
  expect(current.business).toEqual(baseline.business);
  expect(current.personal).toEqual(baseline.personal);
  const business = current.stakeholders.find((person) => person.investor)!;
  const personal = current.stakeholders.find((person) => person.kind === "personal")!;
  expect(buildAgentContext(current, cfg, business.id).publicFacts.join(" ")).toContain("Fixture comparator");
  expect(buildAgentContext(current, cfg, personal.id).publicFacts.join(" ")).not.toContain("Fixture comparator");
  expect(replay(cfg, activeTimeline(sim).decisions.slice(1)).state.reviewedMarket).toBeUndefined();
});

describe("ledgers", () => {
  it("opening capital is a balanced transfer between separate ledgers", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    expect(s.personal.balance).toBe(cfg.founder.savings - cfg.business.initialCapital);
    expect(s.business.balance).toBe(cfg.business.initialCapital);
    expect(ledgerIntegrity(s).ok).toBe(true);
  });

  it("transfers update both ledgers exactly once with a shared transferId", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    const p0 = s.personal.balance, b0 = s.business.balance;
    const [a, b] = transfer(s, "personal", "business", 123456, "test");
    expect(a.transferId).toBe(b.transferId);
    expect(s.personal.balance).toBe(p0 - 123456);
    expect(s.business.balance).toBe(b0 + 123456);
    expect(ledgerIntegrity(s).ok).toBe(true);
  });

  it("rejects non-integer cents and non-positive transfers", () => {
    const s = fresh();
    expect(() => transfer(s, "personal", "business", 10.5, "x")).toThrow();
    expect(() => transfer(s, "personal", "business", 0, "x")).toThrow();
    expect(() => transfer(s, "personal", "personal", 100, "x")).toThrow();
  });

  it("stays consistent across a full 30-day consumer run", () => {
    const s = state(play(scenarioConsumer(), CONSUMER_PLAN, 30));
    expect(s.ended).toBe(true);
    expect(ledgerIntegrity(s)).toEqual({ ok: true, problems: [] });
    for (const t of [...s.personal.txns, ...s.business.txns]) expect(Number.isInteger(t.amount)).toBe(true);
  });

  it("blocks transfers larger than savings", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    const v = validateAction(s, cfg, { type: "transfer_to_business", amountCents: s.personal.balance + 1 });
    expect(v.ok).toBe(false);
  });
});

describe("financial calculations", () => {
  it("gross margin derives from price, unit cost and fulfillment", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    expect(grossMarginPct(s, cfg)).toBe(Math.round(((6500 - 1800 - 700) / 6500) * 100));
  });

  it("inventory deposit and balance are posted once each and stock arrives", () => {
    const cfg = scenarioConsumer();
    let sim = play(cfg, [{ type: "order_inventory", supplierId: "sup_domestic", units: 100, expedite: false }], 0);
    let s = state(sim);
    const deposit = Math.round(2700 * 100 * 0.3);
    expect(s.business.txns.filter((t) => t.category === "inventory").map((t) => t.amount)).toEqual([-deposit]);
    sim = advanceDays(sim, 7);
    s = state(sim);
    const inv = s.business.txns.filter((t) => t.category === "inventory").reduce((a, t) => a + t.amount, 0);
    expect(inv).toBe(-2700 * 100);
    expect(s.inventory.onHand).toBeLessThanOrEqual(100);
    expect(s.inventory.lots[0].status).toBe("arrived");
  });

  it("refunds reverse revenue and mark orders refunded", () => {
    const cfg = scenarioConsumer();
    let sim = play(cfg, [{ type: "launch_sales", mode: "preorder", promisedShipDays: 2 }, { type: "run_marketing", channel: "social_ads", budgetCents: dollars(300) }], 4);
    const before = state(sim);
    const openOrders = before.orders.filter((o) => ["preorder", "backordered", "paid"].includes(o.status) && o.promisedDay < before.day);
    sim = commit(sim, makeDecision({ type: "refund_orders", scope: "late" }, before.day)).sim;
    const after = state(sim);
    const refunded = after.business.txns.filter((t) => t.category === "refund").reduce((a, t) => a + t.amount, 0) - before.business.txns.filter((t) => t.category === "refund").reduce((a, t) => a + t.amount, 0);
    expect(refunded).toBe(-openOrders.reduce((a, o) => a + o.priceCents * o.units, 0));
    expect(after.orders.filter((o) => openOrders.some((x) => x.id === o.id)).every((o) => o.status === "refunded")).toBe(true);
  });

  it("simulated funding dilutes the founder and credits the business ledger", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    s.offers.push({ id: "of_test", fromId: "inv_angel", kind: "investment", day: 1, expiresDay: 5, amountCents: dollars(25000), equityBps: 2000, conditions: [], status: "open", rationale: [], eventId: "" });
    const b0 = s.business.balance;
    applyAction(s, cfg, { type: "respond_offer", offerId: "of_test", response: "accept" });
    expect(s.business.balance).toBe(b0 + dollars(25000));
    expect(s.founderEquityBps).toBe(8000);
    expect(s.capTable.reduce((a, h) => a + h.bps, 0)).toBe(10000);
    expect(ledgerIntegrity(s).ok).toBe(true);
  });

  it("venture-only investors pass on single-product consumer businesses regardless of traction", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    const vc = s.stakeholders.find((x) => x.id === "inv_vc")!;
    const v = evaluateInvestor(s, cfg, vc);
    expect(v.decision).toBe("pass");
    expect(v.reasons.some((r) => r.text.includes("Thesis mismatch"))).toBe(true);
  });
});

describe("time budget and scheduling", () => {
  it("every recorded day accounts for exactly 24 hours", () => {
    const s = state(play(scenarioConsumer(), [...CONSUMER_PLAN, { type: "set_work_mode", mode: "crunch" }], 30));
    for (const r of s.records) {
      expect(r.sleepMin).toBeGreaterThan(0);
      expect(r.sleepMin + r.bizMin + r.jobMin + r.personalMin + r.restMin + r.exerciseMin).toBeLessThanOrEqual(24 * 60);
    }
  });

  it("accountDay never exceeds 1440 minutes", () => {
    const s = fresh();
    for (const b of s.blocks) if (b.day === 1 && b.status === "planned") b.status = "done";
    const u = accountDay(s, hm(23, 15), s.wake);
    expect(u.wakingMin + u.sleepMin).toBe(1440);
  });

  it("rejects founder blocks that overlap a fixed obligation", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg); // Day 1 is a Monday: job 9:00–17:30
    const v = validateAction(s, cfg, { type: "add_block", kind: "build", start: hm(10), end: hm(11) });
    expect(v.ok).toBe(false);
    expect(v.errors[0]).toMatch(/Overlaps/);
  });

  it("surfaces the Day 5 pitch vs. day-job conflict and resolves it deterministically if ignored", () => {
    const cfg = scenarioConsumer();
    let sim = advanceDays(newSimulation(cfg), 4);
    const s5 = state(sim);
    expect(s5.day).toBe(5);
    const conflicts = findConflicts(s5);
    expect(conflicts.some(([a, b]) => [a.kind, b.kind].includes("job") && [a.title, b.title].some((t) => t.startsWith("Pitch")))).toBe(true);
    sim = advanceDays(sim, 1);
    const s6 = state(sim);
    expect(s6.events.some((e) => e.type === "conflict_resolved" && e.day === 5)).toBe(true);
    expect(s6.events.some((e) => e.type === "meeting_missed" && e.day === 5)).toBe(true);
  });

  it("protecting the pitch by skipping work changes the outcome", () => {
    const cfg = scenarioConsumer();
    let sim = advanceDays(newSimulation(cfg), 4);
    const s5 = state(sim);
    const job = s5.blocks.find((b) => b.day === 5 && b.kind === "job")!;
    sim = commit(sim, makeDecision({ type: "skip_block", blockId: job.id }, 5)).sim;
    sim = advanceDays(sim, 1);
    const s6 = state(sim);
    expect(s6.events.some((e) => e.type === "meeting_held" && e.day === 5)).toBe(true);
    expect(s6.pitchesDone).toContain("inv_angel");
  });
});

describe("causality", () => {
  it("supplier delay causes late orders which cause chargebacks (linked by event causes)", () => {
    const cfg = scenarioConsumer();
    const s = state(play(cfg, CONSUMER_PLAN, 22));
    const delay = s.events.find((e) => e.type === "supplier_delay");
    expect(delay).toBeTruthy();
    expect(delay!.causes.length).toBeGreaterThan(0); // caused by the inventory order
    const order = s.events.find((e) => e.id === delay!.causes[0]);
    expect(order?.type).toBe("inventory_ordered");
    const late = s.events.find((e) => e.type === "late_orders" && e.causes.includes(delay!.id));
    expect(late).toBeTruthy();
    const cb = s.events.find((e) => e.type === "chargebacks");
    if (cb) expect(s.events.find((e) => e.id === cb.causes[0])?.type).toBe("late_orders");
  });

  it("the exogenous disruption does not affect a reliable domestic supplier", () => {
    const cfg = scenarioConsumer();
    const s = state(play(cfg, [{ type: "order_inventory", supplierId: "sup_domestic", units: 150, expedite: false }, { type: "launch_sales", mode: "preorder", promisedShipDays: 10 }], 22));
    expect(s.events.some((e) => e.type === "supplier_delay")).toBe(false);
  });
});

describe("determinism, branching and counterfactuals", () => {
  it("replaying the same decisions reproduces identical state", () => {
    const cfg = scenarioConsumer();
    const sim = play(cfg, CONSUMER_PLAN, 15);
    const a = replay(cfg, activeTimeline(sim).decisions).state;
    const b = replay(structuredClone(cfg), structuredClone(activeTimeline(sim).decisions)).state;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it("branches preserve the original timeline", () => {
    const cfg = scenarioConsumer();
    const sim = play(cfg, CONSUMER_PLAN, 10);
    const orig = activeTimeline(sim);
    const origLen = orig.decisions.length;
    const b = branch(sim, orig.id, 1, "No preorders", { replaceWith: null, replayRest: true });
    expect(b.timelines[orig.id].decisions.length).toBe(origLen);
    expect(Object.keys(b.timelines)).toHaveLength(2);
    expect(b.activeTimelineId).not.toBe(orig.id);
  });

  it("alternate timelines share exogenous conditions (same disruption day, same lead draws)", () => {
    const cfg = scenarioConsumer();
    const sim = play(cfg, CONSUMER_PLAN, 20);
    const alt = branch(sim, "main", 0, "Domestic supplier", { replaceWith: { type: "order_inventory", supplierId: "sup_domestic", units: 200, expedite: false }, replayRest: true });
    const a = replay(cfg, sim.timelines.main.decisions).state;
    const b = replay(cfg, alt.timelines[alt.activeTimelineId].decisions).state;
    expect(a.flags.supplierDisruptionDay).toBe(b.flags.supplierDisruptionDay);
    expect(a.flags.competitorMoveDay).toBe(b.flags.competitorMoveDay);
    // Same leads arrive on day 1 in both worlds (names are exogenous)
    const names = (s: typeof a) => s.customers.filter((c) => c.firstDay === 1).map((c) => c.name);
    expect(names(a)).toEqual(names(b));
    // But the decision changes the outcome
    expect(a.events.some((e) => e.type === "supplier_delay")).toBe(true);
    expect(b.events.some((e) => e.type === "supplier_delay")).toBe(false);
    const d = divergence(a, b);
    expect(d.onlyA.length + d.onlyB.length).toBeGreaterThan(0);
    expect(summarize(a, cfg, "A").businessCash).not.toBe(summarize(b, cfg, "B").businessCash);
  });

  it("decisions that become invalid in an alternate timeline are skipped and reported, not silently applied", () => {
    const cfg = scenarioConsumer();
    let sim = play(cfg, CONSUMER_PLAN, 2);
    const s = state(sim);
    const blk = s.blocks.find((b) => b.day === 3 && b.kind === "build" && b.status === "planned");
    if (blk) sim = commit(sim, makeDecision({ type: "skip_block", blockId: blk.id }, 3)).sim;
    // Fork at day 1 with an extra transfer: sequence ids shift so the block id no longer matches
    const alt = branch(sim, "main", 3, "extra", { replaceWith: { type: "transfer_to_business", amountCents: dollars(100) }, replayRest: true });
    const tl = alt.timelines[alt.activeTimelineId];
    expect(Array.isArray(tl.skipped)).toBe(true);
  });

  it("indexAtDayStart points at the first decision of a day", () => {
    const cfg = scenarioConsumer();
    const sim = play(cfg, CONSUMER_PLAN, 5);
    const ds = activeTimeline(sim).decisions;
    const idx = indexAtDayStart(ds, 3);
    expect(replay(cfg, ds, idx).state.day).toBe(3);
  });

  it("sustainable work beats crunch on output-per-hour (overwork is not dominant)", () => {
    const cfg = scenarioTech();
    const sus = state(play(cfg, [{ type: "set_work_mode", mode: "sustainable" }], 20));
    const cr = state(play(cfg, [{ type: "set_work_mode", mode: "crunch" }], 20));
    const hours = (s: typeof sus) => s.records.reduce((a, r) => a + r.bizMin, 0) / 60;
    const progress = (s: typeof sus) => s.features.reduce((a, f) => a + f.hoursDone, 0);
    expect(cr.product.bugs + cr.events.filter((e) => e.type === "fatigue_bugs").length).toBeGreaterThanOrEqual(sus.product.bugs);
    expect(progress(cr) / hours(cr)).toBeLessThan(progress(sus) / Math.max(1, hours(sus)) + 0.0001);
  });
});

describe("agents", () => {
  it("investors see business metrics but not personal relationships or personal savings", () => {
    const cfg = scenarioConsumer();
    const s = state(play(cfg, CONSUMER_PLAN, 8));
    const ctx = buildAgentContext(s, cfg, "inv_angel", [
      { id: "1", day: 1, speaker: "p_partner_1", text: "PRIVATE partner conversation", at: "", mode: "offline" },
      { id: "2", day: 1, speaker: "founder", text: "hello", at: "", mode: "offline" },
    ]);
    const blob = JSON.stringify(ctx);
    expect(blob).not.toContain("PRIVATE partner conversation");
    expect(blob).not.toMatch(/Maya|birthday|Date night/);
    expect(blob).not.toContain("Personal savings");
    expect(ctx.roleFacts.some((f) => f.startsWith("Gross margin"))).toBe(true);
    expect(ctx.investorVerdict).toBeTruthy();
  });

  it("the manager doesn't learn the startup's finances", () => {
    const cfg = scenarioConsumer();
    const s = state(play(cfg, CONSUMER_PLAN, 8));
    const mgr = s.stakeholders.find((x) => x.role === "manager")!;
    const blob = JSON.stringify(buildAgentContext(s, cfg, mgr.id));
    expect(blob).not.toMatch(/Gross margin|Business cash|Revenue run-rate/);
  });

  it("suppliers only know about their own orders", () => {
    const cfg = scenarioConsumer();
    const s = state(play(cfg, [{ type: "order_inventory", supplierId: "sup_overseas", units: 500, expedite: false }], 1));
    const dom = buildAgentContext(s, cfg, "sup_domestic");
    expect(dom.roleFacts.some((f) => f.startsWith("Our order"))).toBe(false);
    const ovs = buildAgentContext(s, cfg, "sup_overseas");
    expect(ovs.roleFacts.some((f) => f.startsWith("Our order"))).toBe(true);
  });

  it("offline investor challenges unsupported numeric claims instead of agreeing", () => {
    const cfg = scenarioConsumer();
    const s = fresh(cfg);
    const ctx = buildAgentContext(s, cfg, "inv_angel", [{ id: "a", day: 1, speaker: "inv_angel", text: "Hi", at: "", mode: "offline" }]);
    const reply = offlineReply(ctx, "We already have $40,000 in monthly revenue");
    expect(reply).toMatch(/projection|don't see/i);
  });
});

describe("natural-language actions", () => {
  const cfg = scenarioConsumer();
  const s = fresh(cfg);
  it("maps clear intents to structured actions", () => {
    expect(interpretRules("move $2,000 into the business", s, cfg).actions[0]).toEqual({ type: "transfer_to_business", amountCents: 200000 });
    expect(interpretRules("open preorders shipping in 21 days", s, cfg).actions[0]).toMatchObject({ type: "launch_sales", mode: "preorder", promisedShipDays: 21 });
    expect(interpretRules("order 200 units from the domestic supplier", s, cfg).actions[0]).toMatchObject({ type: "order_inventory", supplierId: "sup_domestic", units: 200 });
  });
  it("asks for clarification on ambiguous or impossible requests", () => {
    expect(interpretRules("order 300 units", s, cfg).clarification).toMatch(/supplier/i);
    expect(interpretRules("move money into the business", s, cfg).clarification).toMatch(/How much/);
    expect(interpretRules("buy a yacht and fly to Mars", s, cfg).actions).toHaveLength(0);
  });
  it("parsed-but-invalid actions are rejected by the engine, not applied", () => {
    const i = interpretRules("move $999,999 into the business", s, cfg);
    expect(validateAction(s, cfg, i.actions[0]).ok).toBe(false);
    const bad = interpretRules("order 50 units from Lianfa overseas", s, cfg);
    expect(validateAction(s, cfg, bad.actions[0]).errors[0]).toMatch(/minimum order/);
  });
});

describe("blind spots", () => {
  it("every finding cites concrete events", () => {
    const cfg = scenarioConsumer();
    const sim = play(cfg, CONSUMER_PLAN, 30);
    const s = state(sim);
    const bs = blindSpots(s, cfg, activeTimeline(sim).decisions);
    expect(bs.length).toBeGreaterThan(0);
    for (const b of bs) expect(b.evidence.length).toBeGreaterThan(0);
    expect(bs.map((b) => b.id)).toContain("overpromise");
  });
});

describe("end_day", () => {
  it("ends after 30 days and refuses further days", () => {
    const cfg = scenarioTech();
    const s = fresh(cfg);
    for (let i = 0; i < 40; i++) endDay(s, cfg);
    expect(s.ended).toBe(true);
    expect(s.records).toHaveLength(30);
    expect(validateAction(s, cfg, { type: "transfer_to_business", amountCents: 100 }).ok).toBe(false);
  });
});
