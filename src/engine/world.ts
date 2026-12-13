import { businessSeeds } from "./archetypes";
import { emit, nextId, post, transfer } from "./core";
import { exo, exoInt } from "./rng";
import { hm, SIM_DAYS, weekday } from "./time";
import { ventureStakeholders } from "./venture";
import type { Commitment, PersonalSeed, SimConfig, SimState, Stakeholder } from "./types";

const PERSONAL_TEMPLATES: Record<PersonalSeed["role"], Omit<Stakeholder, "id" | "name" | "memory" | "synthetic" | "kind" | "role">> = {
  friend: {
    title: "Close friend",
    personality: "Easygoing, values showing up more than grand gestures.",
    priorities: ["Shared time", "Being told early when plans change"],
    boundaries: ["Feels hurt by last-minute cancellations without a message"],
    criteria: [], privateKnowledge: ["Has been planning their birthday dinner for weeks"],
    relationship: 75, trust: 75, flexibility: 0.5,
  },
  partner: {
    title: "Partner",
    personality: "Supportive of the venture, but protective of time together.",
    priorities: ["Predictable time together", "Honest communication about money"],
    boundaries: ["Shared rent must be covered", "Wants at least one protected evening a week"],
    criteria: [], privateKnowledge: ["Is quietly worried about the savings being moved into the business"],
    relationship: 80, trust: 80, flexibility: 0.6,
  },
  family: {
    title: "Family",
    personality: "Caring, a little anxious about risk, proud of you.",
    priorities: ["Weekly check-ins", "Knowing you're okay"],
    boundaries: ["Expects you at the family dinner"],
    criteria: [], privateKnowledge: ["Would offer a small loan if asked, but would worry"],
    relationship: 78, trust: 80, flexibility: 0.7,
  },
  roommate: {
    title: "Roommate",
    personality: "Organized, fair, keeps a shared chore list.",
    priorities: ["Shared chores", "Quiet after midnight"],
    boundaries: ["Rent split is due on time"],
    criteria: [], privateKnowledge: ["Their lease renewal decision depends on household harmony"],
    relationship: 65, trust: 65, flexibility: 0.6,
  },
  manager: {
    title: "Manager at your current job",
    personality: "Fair, results-focused, notices when energy drops.",
    priorities: ["Your deliverables", "Being in meetings that matter"],
    boundaries: ["Side projects must not use company time or equipment"],
    criteria: [], privateKnowledge: ["Quarterly reviews are on Day 20"],
    relationship: 65, trust: 70, flexibility: 0.3,
  },
  professor: {
    title: "Professor",
    personality: "Demanding, generous with extensions when asked in advance.",
    priorities: ["Deadlines", "Office-hours engagement"],
    boundaries: ["No extensions requested on the due date"],
    criteria: [], privateKnowledge: ["The midterm is weighted 30%"],
    relationship: 60, trust: 65, flexibility: 0.4,
  },
  cofounder: {
    title: "Cofounder",
    personality: "Energetic, expects equal effort and transparency.",
    priorities: ["Shared decision-making", "Equal workload"],
    boundaries: ["Major spending needs mutual agreement"],
    criteria: [], privateKnowledge: ["Has a competing job offer expiring Day 18"],
    relationship: 70, trust: 70, flexibility: 0.5,
  },
};

function makeStakeholders(cfg: SimConfig): Stakeholder[] {
  const out: Stakeholder[] = [];
  cfg.founder.relationships.forEach((p, i) => {
    out.push({ id: `p_${p.role}_${i}`, name: p.name, role: p.role, kind: "personal", memory: [], synthetic: true, ...structuredClone(PERSONAL_TEMPLATES[p.role]), ...(p.note ? { privateKnowledge: [p.note] } : {}) });
  });
  const b = cfg.business;
  if (b.venture) return [...out, ...ventureStakeholders(b.venture, b.unitCostCents, b.wantsInvestment)];
  for (const seed of businessSeeds(b.archetype)) {
    const { key, ...rest } = seed;
    out.push({ id: key, kind: "business", memory: [], synthetic: true, ...structuredClone(rest) });
  }
  const roles = b.archetype === "tech"
    ? ["Workflow buyer", "Reliability specialist", "Unit economics analyst"]
    : ["Retail customer reviewer", "Product quality specialist", "Supply chain analyst"];
  roles.forEach((title, i) => out.push({
    id: "judge_" + i, kind: "business", role: "judge", name: ["Noor Chen", "Jamie Riley", "Lena Okafor"][i],
    title, personality: "Curious, specific, and willing to challenge unsupported statements.", priorities: [title],
    boundaries: [], criteria: [title], privateKnowledge: [], memory: [], synthetic: true,
    relationship: 50, trust: 50, flexibility: 0.5,
  }));
  return out;
}

/** Deterministically lays out 30 days of personal commitments from the founder's relationships. */
function makeCommitments(cfg: SimConfig, s: SimState): Commitment[] {
  const out: Commitment[] = [];
  const add = (stakeholderId: string, day: number, start: number, end: number, title: string, importance: 1 | 2 | 3) => {
    if (day < 1 || day > SIM_DAYS) return;
    out.push({ id: nextId(s, "cm"), stakeholderId, day, start, end, title, importance, status: "pending" });
  };
  for (const st of s.stakeholders.filter((x) => x.kind === "personal")) {
    for (let day = 1; day <= SIM_DAYS; day++) {
      const wd = weekday(cfg.startDate, day);
      switch (st.role) {
        case "friend":
          if (wd === 6 && exo(cfg.seed, "friend_hang", st.id, day) < 0.6) add(st.id, day, hm(14), hm(16, 30), `Climbing gym with ${st.name}`, 1);
          break;
        case "partner":
          if (wd === 5) add(st.id, day, hm(19, 30), hm(22), `Date night with ${st.name}`, 2);
          if (wd === 0) add(st.id, day, hm(10, 30), hm(12), `Sunday brunch with ${st.name}`, 1);
          break;
        case "family":
          if (wd === 0) add(st.id, day, hm(18), hm(19), `Weekly call with ${st.name}`, 2);
          break;
        case "roommate":
          if (wd === 6) add(st.id, day, hm(10), hm(11), `Shared chores (${st.name})`, 1);
          break;
        case "professor":
          if (wd === 3) add(st.id, day, hm(16), hm(17), `Office hours with ${st.name}`, 1);
          break;
        case "cofounder":
          if (wd >= 1 && wd <= 5) add(st.id, day, hm(7, 30), hm(7, 50), `Standup with ${st.name}`, 2);
          break;
        case "manager":
          if (wd === 2 && cfg.founder.employment !== "unemployed") add(st.id, day, hm(10), hm(10, 30), `1:1 with ${st.name}`, 2);
          break;
      }
    }
    // One-off high-stakes personal events
    if (st.role === "friend") add(st.id, 6, hm(19), hm(22), `${st.name}'s birthday dinner`, 3);
    if (st.role === "family") add(st.id, 14, hm(17), hm(20), `Family dinner with ${st.name}`, 3);
    if (st.role === "partner") add(st.id, 21, hm(18, 30), hm(22), `Anniversary dinner with ${st.name}`, 3);
    if (st.role === "manager" && cfg.founder.employment !== "unemployed") add(st.id, 20, hm(14), hm(15), `Quarterly review with ${st.name}`, 3);
    if (st.role === "professor") add(st.id, 12, hm(9), hm(12), `Midterm exam (${st.name})`, 3);
  }
  return out;
}

export function createInitialState(cfg: SimConfig): SimState {
  const f = cfg.founder;
  const b = cfg.business;
  const s: SimState = {
    day: 1,
    minute: f.wake,
    ended: false,
    seq: 0,
    personal: { id: "personal", balance: 0, txns: [] },
    business: { id: "business", balance: 0, txns: [] },
    founderEquityBps: 10000,
    capTable: [{ holderId: "founder", name: f.name || "You", bps: 10000, investedCents: 0 }],
    employed: f.employment === "full_time" || f.employment === "part_time",
    jobHoursReduced: false,
    workMode: "sustainable",
    bedtime: f.bedtime,
    wake: f.wake,
    energy: 82,
    sleepDebtMin: 0,
    priceCents: b.priceCents,
    unitCostCents: b.unitCostCents,
    product: {
      versions: [{ version: 1, day: 1, name: b.product, priceCents: b.priceCents, features: [], unitCostCents: b.unitCostCents, changeNote: "Initial concept", positioning: b.targetCustomer }],
      quality: b.stage === "idea" ? 45 : b.stage === "prototype" ? 55 : 62,
      launched: b.stage === "launched",
      salesMode: "none",
      promisedShipDays: 5,
      bugs: 0,
      insight: 0,
    },
    features: [],
    inventory: { onHand: 0, lots: [], reserved: 0 },
    orders: [],
    customers: [],
    stakeholders: [],
    blocks: [],
    commitments: [],
    offers: [],
    messages: [],
    events: [],
    team: [],
    market: { competitorPrices: Object.fromEntries(b.competitors.map((c) => [c.name, c.priceCents])), demandIndex: 1, marketingBoost: 0, adSpendToDate: 0 },
    records: [],
    marketingQueue: [],
    flags: {},
    interviewsDone: 0,
    pitchesDone: [],
    loans: [],
  };
  s.stakeholders = makeStakeholders(cfg);
  s.commitments = makeCommitments(cfg, s);
  if (cfg.openingImage) s.product.versions[0].profile = {
    capturedAt: cfg.createdAt, source: "upload", analyzer: "manual", imageDataUrl: cfg.openingImage,
    intendedUse: "", observed: [], claims: [], design: [], specs: [], questions: [],
    limitations: ["Founder-supplied image. Visual observations have not been recorded."], unverified: [],
  };

  const start = emit(s, { type: "sim_start", title: "Day Zero", detail: `${f.name || "You"} begins 30 days building ${b.name}.`, severity: "info" });
  post(s, "personal", f.savings, "salary", "Opening personal savings (starting balance)", start.id);
  if (b.initialCapital > 0) {
    const cap = emit(s, { type: "capitalize", title: "Initial capital moved into the business", detail: `Transferred from personal savings.`, actor: "founder", causes: [start.id] });
    transfer(s, "personal", "business", Math.min(b.initialCapital, Math.max(0, f.savings)), "Initial startup capital", cap.id);
  }
  if (b.venture) {
    s.features.push({ id: nextId(s, "ft"), name: b.venture.milestone.name, hoursNeeded: b.venture.milestone.hours, hoursDone: 0 });
  } else if (b.archetype === "tech") {
    s.features.push({ id: nextId(s, "ft"), name: "MVP core workflow", hoursNeeded: b.stage === "idea" ? 40 : b.stage === "prototype" ? 22 : 6, hoursDone: 0 });
    s.product.salesMode = "none";
  }
  // Exogenous world calendar: deterministic per seed — identical across branches.
  s.flags.supplierDisruptionDay = exoInt(cfg.seed, "supplier_disruption_day", 8, 13);
  s.flags.competitorMoveDay = exoInt(cfg.seed, "competitor_move_day", 10, 18);
  s.flags.unexpectedExpenseDay = exoInt(cfg.seed, "unexpected_day", 15, 19);
  s.flags.outageDay = exoInt(cfg.seed, "outage_day", 11, 16);
  return s;
}
