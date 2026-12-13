import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/venture/route";
import { ledgerIntegrity } from "@/engine/core";
import { buildAgentContext } from "@/engine/agents/context";
import { debrief } from "@/engine/analysis";
import { defaultBusiness, defaultFounder, scenarioConsumer } from "@/engine/scenarios";
import { advanceDays, branch, commit, makeDecision, newSimulation, replay } from "@/engine/simulation";
import { finalizeVenture, localVenture, mechanicsFor, ventureSchema } from "@/engine/venture";
import type { SimConfig } from "@/engine/types";
import { digest, talkTo } from "@/lib/client";

const ideas = [
  ["A neighborhood bakery selling sourdough and pastries", "flour"],
  ["A robotics manufacturing company selling automated arms", "actuator"],
  ["A luxury fashion brand selling limited-run bags", "textile"],
  ["An AI software startup for small accounting teams", "infrastructure"],
  ["A late-night bookstore and coffee shop", "distributor"],
] as const;

function config(idea: string, index = 0): SimConfig {
  const venture = localVenture(idea);
  return {
    ...scenarioConsumer(), id: "venture-test-" + index, demo: null, seed: 2031, startDate: "2026-12-14",
    founder: defaultFounder({ employment: "unemployed", relationships: [], savings: 3_000_000 }),
    business: defaultBusiness(mechanicsFor[venture.revenue], {
      venture, name: venture.name, product: venture.product, idea, industry: venture.industry,
      targetCustomer: venture.targetCustomer, priceCents: venture.priceCents, initialCapital: venture.initialCapital,
      fixedMonthlyCents: venture.fixedMonthlyCents, unitCostCents: venture.unitCostCents, variableCostCents: venture.variableCostCents,
    }),
  };
}

describe("Venture generation and replay", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("generates five materially different worlds and uses the settings in the engine", () => {
    const worlds = ideas.map(([idea, role], index) => {
      const cfg = config(idea, index);
      const venture = ventureSchema.parse(cfg.business.venture);
      const original = newSimulation(cfg);
      const first = replay(cfg, []).state;
      expect(first.stakeholders.map((person) => person.title).join(" ").toLowerCase()).toContain(role);
      expect(first.blocks.some((block) => Object.values(venture.activities).includes(block.title))).toBe(true);
      if (venture.workWindow === "evening") expect(first.blocks.filter((block) => Object.values(venture.activities).includes(block.title)).every((block) => block.start >= 17 * 60)).toBe(true);
      const final = advanceDays(original, 11);
      const state = replay(cfg, final.timelines[final.activeTimelineId].decisions).state;
      expect(state.events).toContainEqual(expect.objectContaining({ type: "venture_risk", title: venture.risk.title }));
      expect(state.business.txns).toContainEqual(expect.objectContaining({ category: "fixed", amount: -Math.round(venture.fixedMonthlyCents * 12 / 365) }));
      expect(ledgerIntegrity(state).ok).toBe(true);
      return venture;
    });
    expect(new Set(worlds.map((world) => world.serviceMinutes)).size).toBe(5);
    expect(new Set(worlds.map((world) => world.fixedMonthlyCents)).size).toBe(5);
    expect(new Set(worlds.map((world) => world.stakeholders[0].title)).size).toBe(5);
  });

  it("keeps the same venture and exogenous risks when a price decision branches", () => {
    const cfg = config(ideas[1][0], 15);
    const initial = newSimulation(cfg);
    const live = advanceDays(commit(initial, makeDecision({ type: "set_price", priceCents: 590000 }, 1)).sim, 12);
    const alternate = branch(live, live.activeTimelineId, 0, "Alternative price", { replaceWith: { type: "set_price", priceCents: 680000 }, replayRest: true });
    const current = replay(cfg, live.timelines[live.activeTimelineId].decisions).state;
    const changed = replay(cfg, alternate.timelines[alternate.activeTimelineId].decisions).state;
    expect(current.priceCents).toBe(590000);
    expect(changed.priceCents).toBe(680000);
    expect(changed.stakeholders.map((person) => person.id)).toEqual(current.stakeholders.map((person) => person.id));
    for (const state of [current, changed]) {
      expect(state.events).toContainEqual(expect.objectContaining({ type: "venture_risk", day: 8 }));
      expect(ledgerIntegrity(state).ok).toBe(true);
    }
  });

  it("posts explicitly reviewed housing to the ledger without changing the original branch", () => {
    const cfg = config(ideas[0][0], 16);
    const initial = newSimulation(cfg);
    const alternative = branch(initial, initial.activeTimelineId, 0, "Reviewed housing", {
      replaceWith: { type: "apply_reviewed_housing", costs: { rent: 105050, rentDueDom: 14, monthlyLiving: 124000, monthlyDebt: 0 } },
    });
    const changed = advanceDays(alternative, 1);
    const original = advanceDays(initial, 1);
    expect(replay(cfg, changed.timelines[changed.activeTimelineId].decisions).state.personal.txns).toContainEqual(
      expect.objectContaining({ category: "rent", amount: -105050 }),
    );
    expect(replay(cfg, original.timelines[original.activeTimelineId].decisions).state.personal.txns.some((txn) => txn.category === "rent")).toBe(false);
  });

  it("keeps reviewed amounts authoritative in private dialogue and debriefs, outside outgoing AI context", async () => {
    const cfg = config(ideas[0][0], 17);
    cfg.founder.relationships.push({ role: "partner", name: "Fictional partner" });
    const edited = commit(newSimulation(cfg), makeDecision({ type: "apply_reviewed_housing", costs: {
      rent: 234567, rentDueDom: 14, monthlyLiving: 87654, monthlyDebt: 12345,
    } }, 1)).sim;
    const decisions = edited.timelines[edited.activeTimelineId].decisions;
    const { state } = replay(cfg, decisions);
    const agentId = state.stakeholders.find((person) => person.role === "partner")!.id;
    expect(buildAgentContext(state, cfg, agentId).roleFacts.join(" ")).toContain("$2,345.67");
    expect(debrief(state, cfg, decisions).validateNext.join(" ")).toContain("$7,037.01");
    expect(digest(state, cfg)).not.toHaveProperty("personalCashCents");
    expect(JSON.stringify(digest(state, cfg))).not.toMatch(/234567|87654|12345/);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const exchange = await talkTo({ state, cfg, agentId, history: [], text: "How much is rent?", llm: true });
      expect(exchange.reply).toMatchObject({ mode: "offline", text: expect.stringContaining("$2,345.67") });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { fetchSpy.mockRestore(); }
  });

  it("distinguishes rehabilitation exoskeletons from industrial automation offline", () => {
    const world = localVenture("I build robotics exoskeletons for outpatient physical therapy clinics.");
    expect(world.targetCustomer).toContain("Rehabilitation clinic");
    expect(world.activities.sales).toContain("clinic");
    expect(world.risk.title).toContain("independent review");
  });

  it("uses sourced market prices and labeled observations in the world and its stakeholder context", () => {
    const cfg = config(ideas[4][0], 18);
    const url = "https://example.com/fixture-menu";
    const competitor = { name: "Fixture coffee shop", priceCents: 1700, positioning: "Book readings", provenance: "sourced" as const, sourceUrl: url };
    cfg.business.competitors = [competitor];
    cfg.research = { provider: "string", query: "bookshop", retrievedAt: cfg.createdAt, sources: [], competitors: [competitor], notes: ["Events are listed (source: " + url + ")"] };
    const state = replay(cfg, []).state;
    const customer = state.stakeholders.find((person) => person.role === "customer")!;
    expect(state.market.competitorPrices[competitor.name]).toBe(1700);
    expect(buildAgentContext(state, cfg, customer.id).publicFacts).toEqual(expect.arrayContaining([
      "Competitor Fixture coffee shop: $17 (sourced).",
      "String-sourced research note: Events are listed (source: " + url + ")",
    ]));
  });

  it("rejects out-of-range model terms and labels an offline draft", async () => {
    const untrusted = { ...localVenture(ideas[0][0]), priceCents: -5 };
    expect(ventureSchema.safeParse(untrusted).success).toBe(false);
    vi.stubEnv("DAYZERO_LLM", "off");
    const response = await POST(new Request("http://localhost/api/venture", { method: "POST", body: JSON.stringify({ idea: ideas[4][0] }) }));
    expect(await response.json()).toMatchObject({ mode: "offline", venture: { modules: ["retail", "hospitality", "distribution"] } });
  });

  it("adds a business-specific judge when a valid draft omits one", () => {
    const generated = localVenture(ideas[1][0]);
    generated.stakeholders = generated.stakeholders.filter((person) => person.role !== "judge");
    const world = finalizeVenture(generated);
    const judges = world.stakeholders.filter((person) => person.role === "judge");
    expect(judges).toHaveLength(2);
    expect(judges[0].concern).toContain(generated.risk.title);
    expect(judges[1].concern).toContain(generated.targetCustomer);
  });
});
