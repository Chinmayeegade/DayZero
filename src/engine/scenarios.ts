import { ARCHETYPES } from "./archetypes";
import type { Action } from "./actions";
import { dollars } from "./money";
import { hm } from "./time";
import type { Archetype, BusinessConfig, FounderProfile, SimConfig } from "./types";

export function defaultFounder(over: Partial<FounderProfile> = {}): FounderProfile {
  return {
    name: "You",
    employment: "full_time",
    jobTitle: "Analyst",
    jobDays: [1, 2, 3, 4, 5],
    jobStart: hm(9),
    jobEnd: hm(17, 30),
    commuteMin: 35,
    monthlyIncome: dollars(5200),
    savings: dollars(18000),
    rent: dollars(1850),
    rentDueDom: 1,
    monthlyLiving: dollars(1400),
    monthlyDebt: dollars(150),
    emergencyReserve: dollars(4000),
    wake: hm(6, 45),
    bedtime: hm(23, 15),
    exerciseDays: [1, 3, 6],
    hobbies: ["climbing", "cooking"],
    household: ["Laundry & groceries"],
    risk: "medium",
    protectEvenings: false,
    maxWorkHoursPerDay: 12,
    nonNegotiables: [],
    relationships: [
      { name: "Maya", role: "friend" },
      { name: "Sam", role: "partner" },
      { name: "Mom", role: "family" },
      { name: "Elena Ruiz", role: "manager" },
    ],
    ...over,
  };
}

export function defaultBusiness(archetype: Archetype, over: Partial<BusinessConfig> = {}): BusinessConfig {
  const d = ARCHETYPES[archetype].defaults;
  return {
    name: "Untitled venture",
    idea: "",
    archetype,
    product: "",
    industry: "",
    targetCustomer: "",
    market: "United States",
    model: archetype === "tech" ? "Monthly subscription" : "Direct-to-consumer",
    priceCents: d.priceCents,
    unitCostCents: d.unitCostCents,
    variableCostCents: d.variableCostCents,
    fixedMonthlyCents: d.fixedMonthlyCents,
    stage: "idea",
    competitors: [],
    initialCapital: d.initialCapital,
    equipment: [],
    cofounders: [],
    wantsInvestment: archetype === "tech",
    goalShort: "",
    goalLong: "",
    ...over,
  };
}

/** Next Monday from a date, as YYYY-MM-DD (UTC). */
export function nextMonday(from = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const add = (8 - d.getUTCDay()) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}

export function scenarioConsumer(): SimConfig {
  return {
    id: "demo-consumer",
    createdAt: "2026-12-11T00:00:00.000Z",
    seed: 20270104,
    startDate: "2027-01-04",
    demo: "consumer",
    founder: defaultFounder({ name: "Jordan (demo)", jobTitle: "Marketing coordinator" }),
    business: defaultBusiness("consumer", {
      name: "Tidewell",
      idea: "A premium insulated bottle with a one-hand, leak-proof flip lid and a replaceable seal.",
      product: "Tidewell 24oz insulated bottle",
      industry: "Drinkware / outdoor goods",
      targetCustomer: "Commuters and climbers who've had a bottle leak in their bag",
      market: "United States (online DTC)",
      priceCents: dollars(65),
      unitCostCents: dollars(18),
      variableCostCents: dollars(7),
      stage: "prototype",
      competitors: [
        { name: "Generic steel bottle (fictional benchmark)", priceCents: dollars(25), positioning: "Cheap, ubiquitous, mediocre lids", provenance: "synthetic" },
        { name: "PeakFlask (fictional)", priceCents: dollars(45), positioning: "Outdoor brand, strong retail presence", provenance: "synthetic" },
      ],
      initialCapital: dollars(9000),
      equipment: ["3 hand-finished prototypes", "Laptop", "Phone camera"],
      goalShort: "Validate that people pay $65 before a big manufacturing run",
      goalLong: "A profitable drinkware brand with a loyal niche",
    }),
    assumptions: {
      price: { value: "$65", provenance: "user" },
      unitCost: { value: "$18 overseas / $27 domestic", provenance: "synthetic", note: "Fictional demo supplier quotes" },
      fulfillment: { value: "$7 per order", provenance: "assumption" },
      competitors: { value: "Fictional benchmarks", provenance: "synthetic" },
    },
  };
}

export function scenarioTech(): SimConfig {
  return {
    id: "demo-tech",
    createdAt: "2026-12-11T00:00:00.000Z",
    seed: 20270111,
    startDate: "2027-01-04",
    demo: "tech",
    founder: defaultFounder({
      name: "Riley (demo)",
      employment: "student",
      jobTitle: "Part-time TA",
      jobDays: [2, 4],
      jobStart: hm(13),
      jobEnd: hm(17),
      commuteMin: 15,
      monthlyIncome: dollars(1600),
      savings: dollars(7500),
      rent: dollars(1250),
      monthlyLiving: dollars(900),
      monthlyDebt: 0,
      emergencyReserve: dollars(2000),
      classes: [
        { day: 1, start: hm(9, 30), end: hm(11), title: "Distributed Systems" },
        { day: 3, start: hm(9, 30), end: hm(11), title: "Distributed Systems" },
        { day: 2, start: hm(10), end: hm(11, 15), title: "Entrepreneurial Finance" },
        { day: 4, start: hm(10), end: hm(11, 15), title: "Entrepreneurial Finance" },
      ],
      relationships: [
        { name: "Maya", role: "friend" },
        { name: "Dad", role: "family" },
        { name: "Chris", role: "roommate" },
        { name: "Prof. Okafor", role: "professor" },
      ],
    }),
    business: defaultBusiness("tech", {
      name: "Handoff",
      idea: "An AI assistant that turns messy Slack threads into client-ready status updates for agencies.",
      product: "Handoff (Slack app + web dashboard)",
      industry: "B2B SaaS / agency operations",
      targetCustomer: "Operations leads at 20–100 person agencies",
      market: "United States",
      priceCents: dollars(29),
      variableCostCents: 4,
      stage: "prototype",
      competitors: [
        { name: "Legacy PM suite (fictional)", priceCents: dollars(49), positioning: "Feature-heavy project management", provenance: "synthetic" },
        { name: "DIY with ChatGPT (fictional benchmark)", priceCents: dollars(20), positioning: "General-purpose AI, manual copy-paste", provenance: "synthetic" },
      ],
      initialCapital: dollars(2500),
      equipment: ["Laptop", "Figma prototype"],
      wantsInvestment: true,
      goalShort: "Get 10 paying agencies",
      goalLong: "Become the default client-communication layer for agencies",
    }),
    assumptions: {
      price: { value: "$29/seat/month", provenance: "user" },
      infra: { value: "~$0.04/user/day API + hosting", provenance: "assumption" },
      competitors: { value: "Fictional benchmarks", provenance: "synthetic" },
    },
  };
}

export interface DemoStep {
  title: string;
  narration: string;
  action?: Action;
  /** Resolve IDs at runtime against the current state. */
  resolve?: "pitch_conflict" | "demo_conflict";
  endDays?: number;
}

/** Guided demo: a suggested path. Every outcome is computed live by the engine. */
export const CONSUMER_DEMO_STEPS: DemoStep[] = [
  { title: "Commit savings", narration: "Jordan already moved $9,000 into the business on Day 1. Now the big call: a 600-unit overseas run to get the $18 unit cost.", action: { type: "order_inventory", supplierId: "sup_overseas", units: 600, expedite: false } },
  { title: "Open preorders", narration: "To start collecting cash while the bottles are made, Jordan opens preorders promising delivery in 14 days.", action: { type: "launch_sales", mode: "preorder", promisedShipDays: 14 } },
  { title: "Spend on ads", narration: "A $600 social campaign to fill preorders.", action: { type: "run_marketing", channel: "social_ads", budgetCents: dollars(600) } },
  { title: "Live a week", narration: "Advance through the week. Watch the investor pitch collide with the day job on Day 5, and the only demo slot collide with Maya's birthday.", endDays: 7 },
  { title: "Keep going", narration: "The supplier disruption is an exogenous event. Its consequences depend on Jordan's decisions.", endDays: 10 },
];

export const TECH_DEMO_STEPS: DemoStep[] = [
  { title: "Talk to a customer first", narration: "Riley books an evening interview with an operations lead before writing more code.", action: { type: "request_meeting", stakeholderId: "cust_ops", purpose: "interview", day: 2, start: hm(19), durationMin: 45 } },
  { title: "Push a little harder", narration: "Riley switches to 'push' mode to finish the MVP — more build hours, later nights.", action: { type: "set_work_mode", mode: "push" } },
  { title: "Live the week", narration: "Advance five days. Watch classes, TA duties and an investor intro compete for the same hours.", endDays: 5 },
  { title: "Open subscriptions", narration: "With an MVP in hand, Riley opens paid subscriptions.", action: { type: "launch_sales", mode: "subscription" } },
  { title: "Keep going", narration: "An infrastructure incident is exogenous; how bad it gets depends on Riley's choices.", endDays: 10 },
];
