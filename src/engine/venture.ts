import { z } from "zod";
import type { Archetype, Stakeholder } from "./types";

const label = z.string().trim().min(1).max(120);
const detail = z.string().trim().min(1).max(360);
const amount = z.number().int().min(0).max(100_000_000);
const stakeholderRole = z.enum(["customer", "supplier", "investor", "distributor", "lender", "expert", "judge"]);
const stakeholderSchema = z.strictObject({
  name: label, title: label, role: stakeholderRole, personality: detail, concern: detail,
  budgetCents: amount, leadDays: z.number().int().min(1).max(30),
  minimumOrder: z.number().int().min(1).max(5000), reliability: z.number().min(0.3).max(1),
});

export const ventureDraftSchema = z.strictObject({
  name: label, product: label, industry: label, targetCustomer: label, summary: detail,
  revenue: z.enum(["stock", "recurring", "service", "project"]),
  modules: z.array(z.enum(["manufacturing", "retail", "hospitality", "appointments", "contracts", "marketplace", "research", "licensing", "distribution", "regulatory", "staffing", "financing"])).max(7),
  priceCents: amount.min(100), unitCostCents: amount, variableCostCents: amount, fixedMonthlyCents: amount, initialCapital: amount,
  leadsPerDay: z.number().min(0.2).max(35), acquisitionCents: amount.min(100), serviceMinutes: z.number().int().min(5).max(720),
  fulfillmentPerHour: z.number().int().min(1).max(120), deliveryDays: z.number().int().min(0).max(14),
  activities: z.strictObject({ build: label, sales: label, ops: label }),
  workWindow: z.enum(["flexible", "morning", "daytime", "evening"]),
  milestone: z.strictObject({ name: label, hours: z.number().int().min(1).max(120) }),
  risk: z.strictObject({ title: label, detail, day: z.number().int().min(2).max(25), effect: z.enum(["demand", "capacity", "disruption"]) }),
  stakeholders: z.array(stakeholderSchema).min(3).max(10),
  competitors: z.array(z.strictObject({ name: label, priceCents: amount.min(1), positioning: detail })).max(4),
  questions: z.array(detail).min(1).max(4),
  limitation: detail,
});

export const ventureSchema = ventureDraftSchema.superRefine((venture, ctx) => {
  for (const required of ["customer", "judge", ...(venture.revenue === "stock" ? ["supplier"] : [])]) {
    if (venture.stakeholders.filter((person) => person.role === required).length < (required === "judge" ? 2 : 1)) {
      ctx.addIssue({ code: "custom", path: ["stakeholders"], message: "Missing simulated role: " + required });
    }
  }
});

export type Venture = z.infer<typeof ventureSchema>;

export function finalizeVenture(draft: Venture): Venture {
  const people = [...draft.stakeholders];
  const add = (role: z.infer<typeof stakeholderRole>, name: string, title: string, concern: string, budgetCents = 0) => {
    people.push({ name, title: title.slice(0, 120), role, personality: "Practical and specific. Looks for evidence and clear trade-offs.",
      concern: concern.slice(0, 360), budgetCents, leadDays: Math.max(1, draft.deliveryDays), minimumOrder: 1, reliability: 0.75 });
  };
  if (!people.some((person) => person.role === "customer")) {
    add("customer", "Quinn Morgan", draft.targetCustomer, "What changes for me if I use " + draft.product + "?", draft.priceCents);
  }
  if (draft.revenue === "stock" && !people.some((person) => person.role === "supplier")) {
    add("supplier", "Sam Rivera", draft.industry + " production partner", "We need to confirm the work involved in " + draft.activities.ops + ".", draft.unitCostCents);
  }
  const judgeCount = people.filter((person) => person.role === "judge").length;
  if (judgeCount < 1) add("judge", "Jamie Park", draft.industry + " operations reviewer", draft.risk.title + ". Show the plan for " + draft.activities.ops + ".");
  if (judgeCount < 2) add("judge", "Taylor Ellis", draft.industry + " customer evidence reviewer", "Show why " + draft.targetCustomer + " would choose " + draft.product + ".");
  return ventureSchema.parse({ ...draft, stakeholders: people });
}

export const mechanicsFor: Record<Venture["revenue"], Archetype> = {
  stock: "consumer", recurring: "tech", service: "service", project: "freelance",
};

export function ventureStakeholders(venture: Venture, unitCostCents: number, wantsInvestment: boolean): Stakeholder[] {
  const people = [...venture.stakeholders];
  if (wantsInvestment && !people.some((person) => person.role === "investor")) {
    people.push({ name: "Morgan Reyes", title: "Early-stage investor in " + venture.industry, role: "investor",
      personality: "Direct and skeptical about timing, demand and capital needs.",
      concern: "Show how " + venture.product + " earns repeatable paid demand and how you will manage " + venture.risk.title.toLowerCase() + ".",
      budgetCents: Math.max(2_000_000, venture.initialCapital * 2), leadDays: 1, minimumOrder: 1, reliability: 0.9 });
  }
  return people.flatMap((person, index) => {
    if (person.role === "investor" && !wantsInvestment) return [];
    const stake: Stakeholder = {
      id: "venture_" + index, kind: "business", synthetic: true, memory: [],
      name: person.name, title: person.title, role: person.role, personality: person.personality,
      priorities: [person.concern], boundaries: [], criteria: [person.concern], privateKnowledge: [],
      relationship: 50, trust: 50, flexibility: 0.5,
    };
    if (person.role === "customer") stake.customer = {
      segment: person.title, wtpCents: person.budgetCents || venture.priceCents, alternative: venture.competitors[0]?.name ?? "Current approach",
      alternativePriceCents: venture.competitors[0]?.priceCents ?? venture.priceCents, priceSensitivity: 0.65, needs: [person.concern],
    };
    if (person.role === "supplier") stake.supplier = {
      unitCostCents: Math.max(1, person.budgetCents || unitCostCents), moq: person.minimumOrder,
      leadDays: person.leadDays, depositPct: 40, reliability: person.reliability, location: "Simulated supplier", expediteFeePct: 22,
    };
    if (person.role === "investor") {
      const check = Math.max(2_000_000, person.budgetCents);
      stake.investor = { checkMin: Math.round(check / 2), checkMax: check, minValuation: check * 3, maxValuation: check * 12,
        ventureOnly: false, minMonthlyRevenue: venture.priceCents * 5, minGrossMarginPct: 25, wantsInterviews: 2, thesis: person.concern };
    }
    return [stake];
  });
}

type LocalProfile = {
  match: RegExp; industry: string; revenue: Venture["revenue"]; modules: Venture["modules"];
  activities: Venture["activities"]; buyer: string; supplier: string; judge: string;
  question: string; risk: string; effect: Venture["risk"]["effect"];
  price: number; unit: number; variable: number; fixed: number; capital: number; leads: number; minutes: number; rate: number; delivery: number;
};

const profiles: LocalProfile[] = [
  { match: /\b(bookstore|bookshop|bookseller)\b/i, industry: "Book retail & hospitality", revenue: "stock", modules: ["retail", "hospitality", "distribution"], activities: { build: "Curate the opening shelf and drinks menu", ops: "Receive inventory and prepare the evening counter", sales: "Invite regulars to a late-night reading" }, buyer: "Late-evening readers", supplier: "Independent book and café distributor", judge: "Bookshop operations reviewer", question: "Which brings visitors in after dinner, books, coffee or events? What does one purchase usually include?", risk: "Reading-night rush exceeds counter capacity", effect: "capacity", price: 1600, unit: 550, variable: 150, fixed: 410000, capital: 600000, leads: 17, minutes: 12, rate: 10, delivery: 0 },
  { match: /\b(bakery|bakehouse|pastry|baking|bread|bakeshop)\b/i, industry: "Neighborhood bakery", revenue: "stock", modules: ["manufacturing", "retail", "hospitality", "regulatory"], activities: { build: "Test a batch and update the bake sheet", ops: "Plan production and receive ingredients", sales: "Take neighborhood pickup orders" }, buyer: "Neighborhood breakfast regulars", supplier: "Regional flour and ingredient mill", judge: "Bakery production reviewer", question: "What will you bake first, how many portions fit in a batch, and when do they stop being sellable?", risk: "Ingredient delivery misses the morning bake", effect: "disruption", price: 900, unit: 250, variable: 80, fixed: 260000, capital: 450000, leads: 22, minutes: 8, rate: 28, delivery: 0 },
  { match: /\b(exoskeletons?|rehabilitation robotics|assistive robotics|mobility assistance|wearable robots?)\b/i, industry: "Assistive robotics and rehabilitation", revenue: "stock", modules: ["manufacturing", "research", "contracts", "regulatory", "financing"], activities: { build: "Prepare a supervised prototype demonstration and document limitations", ops: "Coordinate wearable components and independent review", sales: "Interview rehabilitation clinics about pilot procurement" }, buyer: "Rehabilitation clinic procurement teams", supplier: "Wearable robotics component supplier", judge: "Rehabilitation procurement and usability reviewer", question: "Who would buy the first supervised pilot, and what evidence would their rehabilitation team need before procurement?", risk: "A clinic postpones its pilot pending an independent review", effect: "demand", price: 940000, unit: 420000, variable: 52000, fixed: 820000, capital: 1500000, leads: 1.1, minutes: 300, rate: 1, delivery: 7 },
  { match: /\b(robotics|robots?|actuators?|hardware|manufacturing|machinery)\b/i, industry: "Robotics & hardware", revenue: "stock", modules: ["manufacturing", "research", "contracts", "regulatory", "financing"], activities: { build: "Run prototype cycle and load tests", ops: "Qualify components and coordinate assembly", sales: "Arrange an on-site engineering pilot" }, buyer: "Industrial automation buyers", supplier: "Precision actuator and controls supplier", judge: "Mechatronics validation reviewer", question: "Which process must the first prototype automate, and which sourced part or qualification test can hold up the pilot?", risk: "Qualification bench or precision component is delayed", effect: "disruption", price: 640000, unit: 310000, variable: 42000, fixed: 670000, capital: 1200000, leads: 1.5, minutes: 240, rate: 2, delivery: 4 },
  { match: /\b(fashion|apparel|couture|clothing|garments?|handbags?)\b/i, industry: "Fashion & apparel", revenue: "stock", modules: ["manufacturing", "retail", "distribution"], activities: { build: "Fit the first sample and refine the pattern", ops: "Check fabric lots and prepare sizing exchanges", sales: "Show the collection to stylists and buyers" }, buyer: "Independent fashion clients", supplier: "Textile mill and small-run atelier", judge: "Merchandising and fit reviewer", question: "What piece anchors the first collection, and will you produce on order or hold sizes in stock?", risk: "Fit adjustments cut small-run production capacity", effect: "capacity", price: 39000, unit: 14000, variable: 2500, fixed: 210000, capital: 650000, leads: 7, minutes: 90, rate: 4, delivery: 3 },
  { match: /\b(software|saas|ai|application|app|platform|api|subscription)\b/i, industry: "Software", revenue: "recurring", modules: ["research", "licensing", "financing"], activities: { build: "Prototype the core workflow and test failures", ops: "Review reliability and per-account compute cost", sales: "Run onboarding pilots with prospective users" }, buyer: "Early workflow adopters", supplier: "Infrastructure provider", judge: "Software reliability and product reviewer", question: "Which manual workflow disappears, what does one successful run cost, and who owns the subscription budget?", risk: "Pilot demand reveals a reliability bottleneck", effect: "disruption", price: 4900, unit: 0, variable: 35, fixed: 80000, capital: 200000, leads: 9, minutes: 25, rate: 20, delivery: 0 },
  { match: /\b(restaurant|cafe|café|coffee|bar|food truck|catering)\b/i, industry: "Food & hospitality", revenue: "service", modules: ["hospitality", "appointments", "staffing", "regulatory"], activities: { build: "Test the opening menu and service sequence", ops: "Prep stations and plan shift coverage", sales: "Talk to nearby diners about the first service" }, buyer: "Local diners", supplier: "Foodservice wholesaler", judge: "Hospitality operations reviewer", question: "How many orders can your smallest shift handle, and what usually sells in one visit?", risk: "A busy service stretches shift coverage", effect: "capacity", price: 2600, unit: 0, variable: 900, fixed: 400000, capital: 650000, leads: 14, minutes: 22, rate: 10, delivery: 0 },
  { match: /\b(marketplace|market place|two.sided|matchmaking)\b/i, industry: "Marketplace", revenue: "service", modules: ["marketplace", "contracts", "licensing"], activities: { build: "Test the matching and dispute workflow", ops: "Verify listings and provider availability", sales: "Recruit both sides of the first market" }, buyer: "Early marketplace buyers", supplier: "Independent marketplace provider", judge: "Marketplace trust reviewer", question: "What does a completed transaction look like, and who pays your fee?", risk: "Too few active providers for the first buyers", effect: "capacity", price: 3000, unit: 0, variable: 600, fixed: 70000, capital: 160000, leads: 5, minutes: 40, rate: 6, delivery: 0 },
];

const generic: Omit<LocalProfile, "match"> = {
  industry: "Independent venture", revenue: "project", modules: ["contracts"],
  activities: { build: "Prepare the first deliverable", ops: "Estimate delivery time and confirm dependencies", sales: "Interview potential clients" },
  buyer: "First prospective client", supplier: "Contract delivery partner", judge: "Delivery and economics reviewer",
  question: "What is the first thing a buyer will pay for, how long does it take to deliver, and what needs to happen first?",
  risk: "First delivery needs an extra handoff", effect: "capacity",
  price: 50000, unit: 0, variable: 8500, fixed: 65000, capital: 200000, leads: 2, minutes: 210, rate: 3, delivery: 0,
};

/** A deterministic starting point when the live model is unavailable. Facts remain assumptions. */
export function localVenture(idea: string): Venture {
  const p = profiles.find(({ match }) => match.test(idea)) ?? generic;
  const summary = idea.trim().replace(/\s+/g, " ").slice(0, 340);
  const shortName = (summary.split(/[.!?]/)[0].match(/^(?:i (?:want|plan|hope) to (?:open|start|build|launch) (?:an? )?)/i)
    ? summary.replace(/^(?:i (?:want|plan|hope) to (?:open|start|build|launch) (?:an? )?)/i, "") : summary).split(/\s+/).slice(0, 5).join(" ").slice(0, 72);
  const product = shortName || "First offering";
  const person = (name: string, title: string, role: Venture["stakeholders"][number]["role"], concern: string, budgetCents: number) => ({
    name, title, role, concern, budgetCents, personality: "Direct and curious. Asks for concrete evidence.",
    leadDays: p.delivery + (p.modules.includes("research") ? 10 : 2), minimumOrder: p.rate, reliability: p.effect === "disruption" ? 0.72 : 0.88,
  });
  return {
    name: product[0].toUpperCase() + product.slice(1), product, industry: p.industry, targetCustomer: p.buyer, summary: summary || "Founder venture",
    revenue: p.revenue, modules: [...p.modules], priceCents: p.price, unitCostCents: p.unit, variableCostCents: p.variable, fixedMonthlyCents: p.fixed,
    initialCapital: p.capital, leadsPerDay: p.leads, acquisitionCents: Math.max(200, Math.round(p.price * 0.09)),
    serviceMinutes: p.minutes, fulfillmentPerHour: p.rate, deliveryDays: p.delivery, activities: { ...p.activities },
    workWindow: p === profiles[0] ? "evening" : p === profiles[1] ? "morning" : "flexible",
    milestone: { name: p.activities.build, hours: p.modules.includes("research") ? 32 : 8 },
    risk: { title: p.risk, detail: "A fictional dependency for " + product + ". Inspect your schedule and available capacity before committing.", day: p.modules.includes("research") ? 8 : 4, effect: p.effect },
    stakeholders: [
      person("Avery Chen", p.buyer, "customer", p.question, p.price),
      person("Morgan Ellis", p.supplier, p.revenue === "stock" ? "supplier" : "expert", p.activities.ops, p.unit),
      person("Riley Shah", p.judge, "judge", p.risk, 0),
      person("Nora Reyes", "Customer evidence reviewer", "judge", p.activities.sales, 0),
      person("Alex Okafor", p.modules.includes("research") ? "Early-stage investor" : "Local business lender", p.modules.includes("research") ? "investor" : "lender", "Prove the economics of " + product + " before expanding.", 5000000),
    ],
    competitors: [{ name: "Existing way to buy " + product, priceCents: Math.round(p.price * 0.85), positioning: "Fictional benchmark. Replace with your research." }],
    questions: [p.question, "What should be true about " + product + " by the end of the first month?"],
    limitation: "The model covers " + p.revenue + " economics, delivery capacity, cash and time. Regulatory approvals, detailed inventory variants and multi-sided settlement are represented as assumptions where relevant.",
  };
}
