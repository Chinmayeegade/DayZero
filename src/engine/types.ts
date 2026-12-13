import type { Cents } from "./money";
import type { Venture } from "./venture";

/** Where a fact came from. Shown in the UI next to every assumption. */
export type Provenance = "sourced" | "imported" | "user" | "assumption" | "synthetic";

export interface Fact<T = string | number> {
  value: T;
  provenance: Provenance;
  sourceUrl?: string;
  retrievedAt?: string;
  note?: string;
}

export type Archetype = "tech" | "consumer" | "service" | "freelance";
export type Employment = "full_time" | "part_time" | "student" | "unemployed" | "self_employed";
export type WorkMode = "sustainable" | "push" | "crunch";

export interface FounderProfile {
  name: string;
  employment: Employment;
  jobTitle?: string;
  /** Working days 0=Sun..6=Sat, and hours in minutes from midnight. */
  jobDays: number[];
  jobStart: number;
  jobEnd: number;
  commuteMin: number;
  /** Student class blocks (weekday → [start,end]) */
  classes?: { day: number; start: number; end: number; title: string }[];
  monthlyIncome: Cents;
  savings: Cents;
  rent: Cents;
  /** Calendar day-of-month rent is due. */
  rentDueDom: number;
  monthlyLiving: Cents;
  monthlyDebt: Cents;
  emergencyReserve: Cents;
  wake: number;
  bedtime: number; // minutes after midnight; may exceed 1440 (e.g. 1500 = 1:00 AM)
  exerciseDays: number[];
  hobbies: string[];
  household: string[];
  risk: "low" | "medium" | "high";
  protectEvenings: boolean;
  maxWorkHoursPerDay: number;
  nonNegotiables: string[];
  relationships: PersonalSeed[];
}

export interface PersonalSeed {
  name: string;
  role: "friend" | "partner" | "family" | "roommate" | "manager" | "professor" | "cofounder";
  note?: string;
}

export interface CompetitorSeed {
  name: string;
  priceCents: Cents;
  positioning: string;
  provenance: Provenance;
  sourceUrl?: string;
  retrievedAt?: string;
}

export interface BusinessConfig {
  name: string;
  idea: string;
  archetype: Archetype;
  product: string;
  industry: string;
  targetCustomer: string;
  market: string;
  model: string;
  priceCents: Cents;
  /** consumer: manufacturing unit cost; tech: n/a */
  unitCostCents: Cents;
  /** consumer: fulfillment cost per order; tech: infra cost per active user per day (cents) */
  variableCostCents: Cents;
  fixedMonthlyCents: Cents;
  stage: "idea" | "prototype" | "mvp" | "launched";
  competitors: CompetitorSeed[];
  initialCapital: Cents; // moved from personal savings at Day 1
  equipment: string[];
  cofounders: string[];
  wantsInvestment: boolean;
  goalShort: string;
  goalLong: string;
  venture?: Venture;
}

export interface SimConfig {
  id: string;
  createdAt: string;
  seed: number;
  startDate: string; // YYYY-MM-DD (UTC)
  founder: FounderProfile;
  business: BusinessConfig;
  /** Provenance per assumption key, shown in Market/Assumptions. */
  assumptions: Record<string, Fact>;
  demo?: "consumer" | "tech" | null;
  research?: ResearchBundle | null;
  biltContext?: BiltContextSnapshot | null;
  openingImage?: string;
}

export interface ResearchBundle {
  query: string;
  retrievedAt: string;
  sources: { url: string; title: string; snippet: string; retrievedAt: string }[];
  competitors: CompetitorSeed[];
  notes: string[];
  provider: "string" | "none";
}

export interface BiltContextSnapshot {
  importedAt: string;
  facts: { key: string; label: string; value: string; included: boolean; provenance: "imported" | "user" }[];
}

export type HousingCosts = Pick<FounderProfile, "rent" | "rentDueDom" | "monthlyLiving" | "monthlyDebt">;

// ───────────────────────────── State ─────────────────────────────

export type LedgerId = "personal" | "business";

export type TxnCategory =
  | "salary" | "rent" | "living" | "debt" | "unexpected" | "transfer" | "owner_draw"
  | "capital" | "revenue" | "refund" | "inventory" | "fulfillment" | "marketing" | "payroll"
  | "infra" | "fixed" | "funding" | "loan" | "contractor" | "fees";

export interface Txn {
  id: string;
  ledger: LedgerId;
  day: number;
  amount: Cents; // signed
  category: TxnCategory;
  memo: string;
  transferId?: string;
  eventId?: string;
}

export interface Ledger {
  id: LedgerId;
  balance: Cents;
  txns: Txn[];
}

export type BlockKind =
  | "job" | "class" | "commute" | "meal" | "build" | "sales" | "ops" | "meeting"
  | "personal" | "exercise" | "rest" | "household" | "study";

export interface Block {
  id: string;
  day: number;
  start: number;
  end: number;
  kind: BlockKind;
  title: string;
  stakeholderId?: string;
  commitmentId?: string;
  meetingPurpose?: MeetingPurpose;
  fixed: boolean;
  source: "routine" | "commitment" | "opportunity" | "founder";
  status: "planned" | "done" | "missed" | "skipped" | "delegated" | "cancelled";
  delegatedTo?: string;
}

export type MeetingPurpose = "pitch" | "interview" | "negotiate" | "catchup" | "demo" | "support";

export interface Commitment {
  id: string;
  stakeholderId: string;
  day: number;
  start: number;
  end: number;
  title: string;
  importance: 1 | 2 | 3;
  status: "pending" | "honored" | "missed" | "rescheduled" | "cancelled";
  notified?: boolean;
}

export type StakeholderRole =
  | "friend" | "partner" | "family" | "roommate" | "manager" | "professor" | "cofounder"
  | "customer" | "investor" | "supplier" | "employee" | "competitor" | "lender" | "expert" | "distributor" | "judge";

export interface MemoryItem {
  day: number;
  text: string;
  /** Event this memory came from — agents only remember what they witnessed or were told. */
  eventId?: string;
  shared?: boolean; // told directly by founder
}

export interface Stakeholder {
  id: string;
  name: string;
  role: StakeholderRole;
  kind: "personal" | "business";
  title: string;
  personality: string;
  priorities: string[];
  boundaries: string[];
  criteria: string[];
  privateKnowledge: string[];
  /** 0–100 */
  relationship: number;
  trust: number;
  flexibility: number; // 0–1, willingness to reschedule
  memory: MemoryItem[];
  synthetic: true;
  investor?: InvestorProfile;
  supplier?: SupplierProfile;
  customer?: CustomerProfile;
}

export interface InvestorProfile {
  checkMin: Cents;
  checkMax: Cents;
  minValuation: Cents;
  maxValuation: Cents;
  ventureOnly: boolean;
  minMonthlyRevenue: Cents;
  minGrossMarginPct: number;
  wantsInterviews: number;
  thesis: string;
}

export interface SupplierProfile {
  unitCostCents: Cents;
  moq: number;
  leadDays: number;
  depositPct: number;
  reliability: number; // 0–1
  location: string;
  expediteFeePct: number;
}

export interface CustomerProfile {
  segment: string;
  wtpCents: Cents;
  alternative: string;
  alternativePriceCents: Cents;
  priceSensitivity: number;
  needs: string[];
}

export interface Customer {
  id: string;
  name: string;
  segment: string;
  wtpCents: Cents;
  qualityBar: number;
  status: "lead" | "trial" | "customer" | "lost" | "churned" | "refunded";
  firstDay: number;
  satisfaction: number; // 0–100
  reason?: string;
}

export interface Order {
  id: string;
  day: number;
  customerId: string;
  units: number;
  priceCents: Cents;
  status: "paid" | "preorder" | "shipped" | "delivered" | "backordered" | "refunded";
  promisedDay: number;
  shippedDay?: number;
}

export interface InventoryLot {
  id: string;
  supplierId: string;
  units: number;
  unitCostCents: Cents;
  orderedDay: number;
  etaDay: number;
  originalEtaDay: number;
  status: "in_production" | "arrived";
  balanceDueCents: Cents;
  eventId: string;
}

export interface ProductVersion {
  version: number;
  day: number;
  name: string;
  priceCents: Cents;
  features: string[];
  packaging?: string;
  positioning?: string;
  unitCostCents: Cents;
  changeNote: string;
  /** Visual inspection profile from Product Lab (if captured). */
  profile?: ProductProfile;
}

export interface ProductProfile {
  capturedAt: string;
  source: "camera" | "screen" | "upload" | "url" | "manual" | "synthetic_demo";
  analyzer: "vision_model" | "manual" | "synthetic_demo";
  observed: string[];
  claims: string[];
  intendedUse: string;
  design: string[];
  specs: string[];
  questions: string[];
  limitations: string[];
  unverified: string[];
  imageDataUrl?: string;
}

export interface FeatureWork {
  id: string;
  name: string;
  hoursNeeded: number;
  hoursDone: number;
  shippedDay?: number;
}

export interface Offer {
  id: string;
  fromId: string;
  kind: "investment" | "loan" | "contract" | "supplier_quote" | "partnership";
  day: number;
  expiresDay: number;
  amountCents: Cents;
  equityBps?: number; // basis points of company
  aprBps?: number;
  termDays?: number;
  conditions: string[];
  status: "open" | "accepted" | "declined" | "expired" | "countered";
  rationale: string[];
  eventId: string;
}

export interface Message {
  id: string;
  day: number;
  minute: number;
  fromId: string; // stakeholder id or "system"
  channel: "email" | "text" | "call" | "notification";
  subject: string;
  body: string;
  read: boolean;
  handled: boolean;
  actionable?: { kind: "offer" | "commitment" | "lot" | "order" | "reply"; refId?: string };
  causes: string[];
  eventId?: string;
}

export type Severity = "info" | "good" | "warning" | "critical";

export interface SimEvent {
  id: string;
  day: number;
  minute: number;
  type: string;
  title: string;
  detail: string;
  actor: "founder" | "world" | string;
  severity: Severity;
  causes: string[];
  decisionId?: string;
  data?: Record<string, unknown>;
}

export interface DayRecord {
  day: number;
  sleepMin: number;
  bizMin: number;
  jobMin: number;
  personalMin: number;
  restMin: number;
  exerciseMin: number;
  energyEnd: number;
  commitmentsHonored: number;
  commitmentsMissed: number;
  personalCash: Cents;
  businessCash: Cents;
  revenueToDate: Cents;
  customers: number;
  workMode: WorkMode;
  conflicts: number;
}

export interface Employee {
  id: string;
  name: string;
  role: "engineer" | "ops" | "sales" | "designer";
  weeklyCostCents: Cents;
  startDay: number;
  hoursPerDay: number;
}

export interface SimState {
  reviewedMarket?: import("./market-evidence").MarketSnapshot;
  day: number;
  minute: number;
  ended: boolean;
  seq: number;
  personal: Ledger;
  business: Ledger;
  founderEquityBps: number;
  capTable: { holderId: string; name: string; bps: number; investedCents: Cents }[];
  employed: boolean;
  jobHoursReduced: boolean;
  workMode: WorkMode;
  bedtime: number;
  wake: number;
  energy: number;
  sleepDebtMin: number;
  priceCents: Cents;
  unitCostCents: Cents;
  product: { versions: ProductVersion[]; quality: number; launched: boolean; salesMode: "none" | "in_stock" | "preorder" | "subscription"; promisedShipDays: number; bugs: number; insight: number };
  features: FeatureWork[];
  inventory: { onHand: number; lots: InventoryLot[]; reserved: number };
  orders: Order[];
  customers: Customer[];
  stakeholders: Stakeholder[];
  blocks: Block[];
  commitments: Commitment[];
  offers: Offer[];
  messages: Message[];
  events: SimEvent[];
  team: Employee[];
  market: { competitorPrices: Record<string, Cents>; demandIndex: number; marketingBoost: number; adSpendToDate: Cents };
  records: DayRecord[];
  marketingQueue: { day: number; channel: string; budgetCents: Cents; eventId: string }[];
  flags: Record<string, number | string | boolean>;
  reviewedHousing?: HousingCosts;
  interviewsDone: number;
  pitchesDone: string[];
  loans: { id: string; principalCents: Cents; aprBps: number; startDay: number; lenderId: string }[];
}

// ───────────────────────────── Decisions & timelines ─────────────────────────────

export interface Decision {
  id: string;
  day: number;
  action: import("./actions").Action;
  actor: "founder" | string;
  source: "ui" | "natural_language" | "agent" | "demo_script";
  note?: string;
  createdAt: string;
}

export interface ConversationTurn {
  id: string;
  day: number;
  speaker: "founder" | string;
  text: string;
  at: string;
  mode: "llm" | "offline";
  imageRef?: string;
}

export interface Timeline {
  id: string;
  label: string;
  parentId: string | null;
  forkIndex: number | null;
  createdAt: string;
  decisions: Decision[];
  conversations: Record<string, ConversationTurn[]>;
  skipped?: { decisionId: string; reason: string }[];
  judging?: JudgingResult[];
}

export interface JudgingResult {
  id: string;
  day: number;
  at: string;
  dimension: string;
  judgeId: string;
  verdict: "strong" | "mixed" | "weak" | "insufficient_evidence";
  findings: { text: string; evidence: string[] }[];
  mode: "llm" | "offline";
}

export interface Simulation {
  id: string;
  config: SimConfig;
  timelines: Record<string, Timeline>;
  activeTimelineId: string;
  updatedAt: string;
  version: 1;
}
