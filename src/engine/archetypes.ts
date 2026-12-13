import { dollars } from "./money";
import type { Archetype, InvestorProfile, StakeholderRole, SupplierProfile } from "./types";

export interface ArchetypeInfo {
  id: Archetype;
  label: string;
  blurb: string;
  support: "full" | "experimental";
  defaults: {
    priceCents: number;
    unitCostCents: number;
    variableCostCents: number;
    fixedMonthlyCents: number;
    initialCapital: number;
  };
  /** Base organic leads per day before marketing. */
  baseLeads: number;
  /** Cost per lead for paid marketing (cents). */
  cplCents: number;
  mvpHours: number;
}

export const ARCHETYPES: Record<Archetype, ArchetypeInfo> = {
  consumer: {
    id: "consumer",
    label: "Physical consumer product",
    blurb: "Manufacturing, suppliers, inventory, shipping, returns and pricing pressure.",
    support: "full",
    defaults: { priceCents: dollars(65), unitCostCents: dollars(18), variableCostCents: dollars(7), fixedMonthlyCents: dollars(180), initialCapital: dollars(8000) },
    baseLeads: 3,
    cplCents: dollars(4),
    mvpHours: 0,
  },
  tech: {
    id: "tech",
    label: "Technology startup (SaaS)",
    blurb: "Building an MVP, user acquisition, infrastructure costs, investors and runway.",
    support: "full",
    defaults: { priceCents: dollars(29), unitCostCents: 0, variableCostCents: 4, fixedMonthlyCents: dollars(240), initialCapital: dollars(3000) },
    baseLeads: 4,
    cplCents: dollars(6),
    mvpHours: 40,
  },
  service: {
    id: "service",
    label: "Local service business",
    blurb: "Client acquisition, scheduling, capacity limits and retention. (Experimental — uses the generic engine.)",
    support: "experimental",
    defaults: { priceCents: dollars(120), unitCostCents: dollars(25), variableCostCents: dollars(10), fixedMonthlyCents: dollars(300), initialCapital: dollars(2500) },
    baseLeads: 2,
    cplCents: dollars(12),
    mvpHours: 0,
  },
  freelance: {
    id: "freelance",
    label: "Freelance / bootstrapped",
    blurb: "Client negotiations, payment delays, scope creep while employed. (Experimental — uses the generic engine.)",
    support: "experimental",
    defaults: { priceCents: dollars(1500), unitCostCents: 0, variableCostCents: 0, fixedMonthlyCents: dollars(60), initialCapital: dollars(500) },
    baseLeads: 1,
    cplCents: dollars(40),
    mvpHours: 0,
  },
};

export interface StakeholderSeed {
  key: string;
  name: string;
  role: StakeholderRole;
  title: string;
  personality: string;
  priorities: string[];
  boundaries: string[];
  criteria: string[];
  privateKnowledge: string[];
  relationship: number;
  trust: number;
  flexibility: number;
  investor?: InvestorProfile;
  supplier?: SupplierProfile;
}

const angelConsumer: StakeholderSeed = {
  key: "inv_angel",
  name: "Dana Whitfield",
  role: "investor",
  title: "Angel investor, ex-operator at a DTC home-goods brand",
  personality: "Warm but forensic about unit economics; asks for specifics, dislikes hand-waving.",
  priorities: ["Contribution margin after shipping and returns", "Repeat purchase", "Founder knows their numbers"],
  boundaries: ["Will not invest before seeing real sell-through", "Will not lead rounds above $1.5M valuation pre-revenue"],
  criteria: ["Gross margin ≥ 55%", "Evidence customers pay full price", "Supply chain plan with a backup"],
  privateKnowledge: ["Saw two bottle brands fail on returns from leaky lids", "Has a sourcing contact in Ningbo"],
  relationship: 50, trust: 45, flexibility: 0.6,
  investor: { checkMin: dollars(15000), checkMax: dollars(40000), minValuation: dollars(600000), maxValuation: dollars(1500000), ventureOnly: false, minMonthlyRevenue: dollars(1500), minGrossMarginPct: 55, wantsInterviews: 3, thesis: "Profitable consumer brands with loyal niches" },
};

const vcConsumer: StakeholderSeed = {
  key: "inv_vc",
  name: "Ravi Menon",
  role: "investor",
  title: "Partner, early-stage venture fund",
  personality: "Direct, fast, thinks in market size. Comfortable saying no quickly.",
  priorities: ["Venture-scale outcome", "Defensibility", "Growth rate"],
  boundaries: ["Does not invest in single-SKU consumer hardware without a platform angle"],
  criteria: ["Path to $100M revenue", "Defensible moat", "20%+ weekly growth"],
  privateKnowledge: ["Fund is reserving capital for AI-native companies this quarter"],
  relationship: 40, trust: 40, flexibility: 0.3,
  investor: { checkMin: dollars(250000), checkMax: dollars(750000), minValuation: dollars(4000000), maxValuation: dollars(10000000), ventureOnly: true, minMonthlyRevenue: dollars(8000), minGrossMarginPct: 60, wantsInterviews: 10, thesis: "Venture-scale software and platforms" },
};

const lender: StakeholderSeed = {
  key: "lender",
  name: "Hudson Community Credit Union",
  role: "lender",
  title: "Small-business lending desk (loan officer: Teresa Alvarez)",
  personality: "Conservative, process-driven, cares about repayment capacity, not vision.",
  priorities: ["Debt service coverage", "Personal income stability"],
  boundaries: ["No unsecured loans above $10,000 for businesses under 6 months old"],
  criteria: ["Founder retains stable income", "Clear use of funds"],
  privateKnowledge: ["Rates rise 2 points if the founder has no W-2 income"],
  relationship: 50, trust: 50, flexibility: 0.5,
};

export const CONSUMER_STAKEHOLDERS: StakeholderSeed[] = [
  {
    key: "sup_overseas",
    name: "Lianfa Drinkware Co.",
    role: "supplier",
    title: "Overseas contract manufacturer (account rep: Wei Zhang)",
    personality: "Responsive, polite, optimistic about timelines.",
    priorities: ["Large MOQs", "Deposits up front"],
    boundaries: ["MOQ 500 units", "50% deposit"],
    criteria: ["Order volume", "Payment reliability"],
    privateKnowledge: ["Their powder-coating line is overbooked this month"],
    relationship: 55, trust: 55, flexibility: 0.4,
    supplier: { unitCostCents: dollars(18), moq: 500, leadDays: 12, depositPct: 50, reliability: 0.55, location: "Ningbo, China", expediteFeePct: 15 },
  },
  {
    key: "sup_domestic",
    name: "Keystone Fabrication",
    role: "supplier",
    title: "Domestic small-batch manufacturer (owner: Marcus Bell)",
    personality: "Blunt, reliable, expensive.",
    priorities: ["Margin", "Customers who pay on time"],
    boundaries: ["MOQ 100 units", "30% deposit"],
    criteria: ["Clean specs", "Timely payments"],
    privateKnowledge: ["Can do a rush run in 3 days for 25% more"],
    relationship: 50, trust: 50, flexibility: 0.6,
    supplier: { unitCostCents: dollars(27), moq: 100, leadDays: 5, depositPct: 30, reliability: 0.95, location: "Pennsylvania, USA", expediteFeePct: 25 },
  },
  angelConsumer,
  vcConsumer,
  lender,
  {
    key: "dist",
    name: "Fieldhouse Goods",
    role: "distributor",
    title: "Independent outdoor retailer (buyer: Jo Okafor)",
    personality: "Practical buyer, wants proof that items sell through.",
    priorities: ["Wholesale margin ≥ 50%", "Reliable restocks"],
    boundaries: ["Net-30 payment terms", "Won't stock without samples"],
    criteria: ["Sell-through evidence", "Packaging that works on a shelf"],
    privateKnowledge: ["Their customers return a lot of insulated bottles with lid leaks"],
    relationship: 45, trust: 40, flexibility: 0.5,
  },
  {
    key: "cust_commuter",
    name: "Alex Romero",
    role: "customer",
    title: "Commuter, uses a $25 bottle daily",
    personality: "Friendly, skeptical about premium pricing.",
    priorities: ["Doesn't leak in a bag", "Price"],
    boundaries: ["Won't pay more than ~$45 without a clear reason"],
    criteria: ["Leak-proof lid", "Fits a cup holder"],
    privateKnowledge: ["Their last bottle's lid cracked after 4 months"],
    relationship: 50, trust: 50, flexibility: 0.7,
  },
  {
    key: "cust_athlete",
    name: "Priya Natarajan",
    role: "customer",
    title: "Climber and trail runner",
    personality: "Detail-oriented, asks how things are made.",
    priorities: ["Durability", "Weight", "Cleanability"],
    boundaries: ["Needs dishwasher-safe parts"],
    criteria: ["Evidence of durability", "Replaceable parts"],
    privateKnowledge: ["Has a group chat of 40 climbers who copy her gear choices"],
    relationship: 50, trust: 50, flexibility: 0.6,
  },
  {
    key: "expert_ops",
    name: "Sam Ortiz",
    role: "expert",
    title: "Consumer-goods operations advisor",
    personality: "Calm, pattern-matching, tells you the boring failure modes.",
    priorities: ["Landed cost", "Returns rate", "Cash conversion cycle"],
    boundaries: ["Advises, never decides for you"],
    criteria: ["Landed cost model", "Backup supplier"],
    privateKnowledge: ["Typical first-run defect rate for new molds is 3–8%"],
    relationship: 55, trust: 55, flexibility: 0.7,
  },
];

export const TECH_STAKEHOLDERS: StakeholderSeed[] = [
  {
    key: "inv_angel",
    name: "Helen Cho",
    role: "investor",
    title: "Angel, former B2B SaaS founder",
    personality: "Supportive but asks about retention and who exactly pays.",
    priorities: ["Retention", "A specific painful problem", "Founder velocity"],
    boundaries: ["Checks of $25–50k only", "Needs to see real users"],
    criteria: ["10+ customer interviews", "Users returning weekly", "Founder can ship fast"],
    privateKnowledge: ["Two portfolio companies died from infra cost blow-ups"],
    relationship: 50, trust: 45, flexibility: 0.6,
    investor: { checkMin: dollars(25000), checkMax: dollars(50000), minValuation: dollars(2000000), maxValuation: dollars(6000000), ventureOnly: false, minMonthlyRevenue: dollars(200), minGrossMarginPct: 70, wantsInterviews: 8, thesis: "Pre-seed B2B tools with clear pain" },
  },
  {
    key: "inv_vc",
    name: "Marcus Feld",
    role: "investor",
    title: "Principal, seed-stage fund",
    personality: "Pattern-matches hard on market size and growth; skeptical of part-time founders.",
    priorities: ["Full-time commitment", "Growth", "Market size"],
    boundaries: ["Won't invest in part-time founders", "Leads only"],
    criteria: ["Founder full-time", "$2k+ MRR or 30% week-over-week growth", "Large market"],
    privateKnowledge: ["Partners recently passed on a near-identical competitor"],
    relationship: 40, trust: 40, flexibility: 0.3,
    investor: { checkMin: dollars(300000), checkMax: dollars(1000000), minValuation: dollars(6000000), maxValuation: dollars(15000000), ventureOnly: true, minMonthlyRevenue: dollars(2000), minGrossMarginPct: 70, wantsInterviews: 15, thesis: "Venture-scale software" },
  },
  {
    key: "accel",
    name: "Launchpad NYC (fictional accelerator)",
    role: "investor",
    title: "Accelerator program — standard deal",
    personality: "Process-oriented, values coachability and weekly progress.",
    priorities: ["Weekly shipped progress", "Coachability"],
    boundaries: ["Standard terms only: $50k for 5%"],
    criteria: ["Working MVP", "At least 5 active users"],
    privateKnowledge: ["Next cohort closes applications on Day 24"],
    relationship: 50, trust: 50, flexibility: 0.4,
    investor: { checkMin: dollars(50000), checkMax: dollars(50000), minValuation: dollars(1000000), maxValuation: dollars(1000000), ventureOnly: false, minMonthlyRevenue: 0, minGrossMarginPct: 0, wantsInterviews: 5, thesis: "Pre-seed teams showing weekly progress" },
  },
  { ...lender },
  {
    key: "contractor",
    name: "Diego Alvarez",
    role: "employee",
    title: "Freelance full-stack engineer (available for hire)",
    personality: "Competent, honest about estimates, wants clear specs.",
    priorities: ["Getting paid on time", "Clear scope"],
    boundaries: ["$1,200/week minimum", "No equity-only work"],
    criteria: ["Clear spec", "Weekly payment"],
    privateKnowledge: ["Has built two similar products before"],
    relationship: 50, trust: 50, flexibility: 0.6,
  },
  {
    key: "cust_ops",
    name: "Nora Haddad",
    role: "customer",
    title: "Operations lead at a 40-person agency (target buyer)",
    personality: "Busy, pragmatic, allergic to tools that add work.",
    priorities: ["Saves her team time", "Easy onboarding", "Security"],
    boundaries: ["No tools without SSO beyond 10 seats", "Budget owner is her CFO"],
    criteria: ["Saves 2+ hours/week", "Works with Slack"],
    privateKnowledge: ["Her team already pays for a clunky competitor they dislike"],
    relationship: 50, trust: 50, flexibility: 0.5,
  },
  {
    key: "cust_freelancer",
    name: "Tom Becker",
    role: "customer",
    title: "Independent consultant (secondary segment)",
    personality: "Enthusiastic, price-sensitive, gives lots of feature ideas.",
    priorities: ["Price", "Simplicity"],
    boundaries: ["Won't pay above $15/month"],
    criteria: ["Free tier", "Mobile access"],
    privateKnowledge: ["Tries every new tool, rarely sticks with one"],
    relationship: 50, trust: 50, flexibility: 0.7,
  },
  {
    key: "expert_tech",
    name: "Ama Mensah",
    role: "expert",
    title: "Staff engineer and technical advisor",
    personality: "Precise, asks about failure modes and data.",
    priorities: ["Reliability", "Security", "Cost of goods sold"],
    boundaries: ["Advises only"],
    criteria: ["Observability", "Backups", "Cost per user"],
    privateKnowledge: ["LLM-backed features often cost 10–30× what founders estimate"],
    relationship: 55, trust: 55, flexibility: 0.7,
  },
];

export function businessSeeds(a: Archetype): StakeholderSeed[] {
  if (a === "tech" || a === "freelance") return TECH_STAKEHOLDERS;
  return CONSUMER_STAKEHOLDERS;
}
