import { nextId, stakeholder } from "./core";
import { hm, isWeekend, MIN_PER_DAY, weekday } from "./time";
import type { Block, BlockKind, SimConfig, SimState } from "./types";

export const FLEX_KINDS: BlockKind[] = ["build", "sales", "ops"];
/** Routine blocks that quietly shift around real obligations instead of "conflicting". */
export const SOFT_KINDS: BlockKind[] = ["meal", "household", "exercise"];
const isSoft = (b: Block) => (FLEX_KINDS.includes(b.kind) && b.source === "founder") || (SOFT_KINDS.includes(b.kind) && b.source === "routine");
export const BUSINESS_KINDS: BlockKind[] = ["build", "sales", "ops", "meeting"];

export const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

export const isActive = (b: Block) => b.status === "planned" || b.status === "done";

export function dayBlocks(s: SimState, day = s.day) {
  return s.blocks.filter((b) => b.day === day).sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Priority used when the founder leaves a conflict unresolved. Higher wins. */
export function blockPriority(s: SimState, b: Block): number {
  if (b.commitmentId) {
    const c = s.commitments.find((x) => x.id === b.commitmentId);
    return 2 + (c?.importance ?? 1); // 3..5
  }
  switch (b.kind) {
    case "job": return 4.5;
    case "class": return 4.5;
    case "meeting": return b.meetingPurpose === "pitch" ? 4.2 : 3.5;
    case "commute": return 4.4;
    case "meal": return 1.5;
    case "exercise": return 1.4;
    case "build": case "sales": case "ops": return 1;
    default: return 2;
  }
}

export function findConflicts(s: SimState, day = s.day): [Block, Block][] {
  const bs = dayBlocks(s, day).filter((b) => b.status === "planned");
  const out: [Block, Block][] = [];
  for (let i = 0; i < bs.length; i++)
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (!overlaps(a, b)) continue;
      // Flexible solo work and routine meals/chores silently yield — not a real conflict.
      if (isSoft(a) || isSoft(b)) continue;
      // A 1:1 with your manager happens at work.
      if (isAtWork(s, a, b) || isAtWork(s, b, a)) continue;
      out.push([a, b]);
    }
  return out;
}

function isAtWork(s: SimState, job: Block, other: Block) {
  if (job.kind !== "job" || !other.stakeholderId) return false;
  const st = s.stakeholders.find((x) => x.id === other.stakeholderId);
  return st?.role === "manager";
}

/** Soft blocks overlapped by a real obligation are dropped quietly at day end. */
export function yieldSoftBlocks(s: SimState, day: number) {
  const bs = dayBlocks(s, day).filter((b) => b.status === "planned");
  for (const b of bs) {
    if (!isSoft(b)) continue;
    if (bs.some((o) => o !== b && o.status === "planned" && !isSoft(o) && overlaps(o, b))) b.status = "skipped";
  }
}

/** Remove/trim flexible founder work blocks that overlap a newly placed block. */
export function yieldFlexWork(s: SimState, placed: { day: number; start: number; end: number; id?: string }) {
  for (const b of s.blocks) {
    if (b.id === placed.id || b.day !== placed.day || b.status !== "planned") continue;
    if (!(FLEX_KINDS.includes(b.kind) && b.source === "founder")) continue;
    if (!overlaps(b, placed)) continue;
    if (b.start >= placed.start && b.end <= placed.end) b.status = "cancelled";
    else if (b.start < placed.start && b.end > placed.end) {
      // split
      const tail: Block = { ...b, id: nextId(s, "blk"), start: placed.end };
      b.end = placed.start;
      s.blocks.push(tail);
    } else if (b.start < placed.start) b.end = placed.start;
    else b.start = placed.end;
    if (b.end - b.start < 20) b.status = "cancelled";
  }
}

function addBlock(s: SimState, b: Omit<Block, "id" | "status"> & { status?: Block["status"] }): Block {
  const blk: Block = { id: nextId(s, "blk"), status: "planned", ...b };
  s.blocks.push(blk);
  return blk;
}

const WORK_CAP: Record<SimState["workMode"], { weekday: number; weekend: number; bedtimeShift: number }> = {
  sustainable: { weekday: 150, weekend: 300, bedtimeShift: 0 },
  push: { weekday: 270, weekend: 480, bedtimeShift: 45 },
  crunch: { weekday: 390, weekend: 660, bedtimeShift: 120 },
};

export function workKindFor(s: SimState, cfg: SimConfig, i: number): BlockKind {
  const a = cfg.business.archetype;
  const mvpPending = s.features.some((f) => !f.shippedDay);
  if (a === "tech") return mvpPending ? (i % 3 === 2 ? "sales" : "build") : (["build", "sales", "ops"] as const)[i % 3];
  return (["sales", "ops", "build"] as const)[i % 3];
}

const WORK_TITLES: Record<string, string> = {
  build: "Product work",
  sales: "Customer outreach & sales",
  ops: "Operations & admin",
};
const VENTURE_WINDOWS = {
  flexible: [0, hm(27)], morning: [hm(5), hm(13)], daytime: [hm(8), hm(19)], evening: [hm(17), hm(26)],
};

/** Builds today's plan: routine, commitments, scheduled meetings, then flexible founder work. */
export function planDay(s: SimState, cfg: SimConfig) {
  const day = s.day;
  const f = cfg.founder;
  const wd = weekday(cfg.startDate, day);
  const weekend = isWeekend(cfg.startDate, day);
  const shift = WORK_CAP[s.workMode].bedtimeShift;
  const bedtime = Math.min(s.bedtime + shift, hm(27));
  s.flags[`bedtime_${day}`] = bedtime;

  // Routine
  if (f.exerciseDays.includes(wd)) addBlock(s, { day, start: s.wake + 15, end: s.wake + 60, kind: "exercise", title: "Workout", fixed: false, source: "routine" });
  addBlock(s, { day, start: s.wake + 60, end: s.wake + 80, kind: "meal", title: "Breakfast", fixed: false, source: "routine" });
  const working = s.employed && f.jobDays.includes(wd);
  if (working) {
    const end = s.jobHoursReduced ? f.jobStart + Math.round((f.jobEnd - f.jobStart) * 0.6) : f.jobEnd;
    if (f.commuteMin > 0) addBlock(s, { day, start: f.jobStart - f.commuteMin, end: f.jobStart, kind: "commute", title: "Commute", fixed: true, source: "routine" });
    addBlock(s, { day, start: f.jobStart, end, kind: "job", title: f.jobTitle ? `Work — ${f.jobTitle}` : "Day job", fixed: true, source: "routine" });
    if (f.commuteMin > 0) addBlock(s, { day, start: end, end: end + f.commuteMin, kind: "commute", title: "Commute home", fixed: true, source: "routine" });
  }
  for (const c of f.classes ?? []) if (c.day === wd) addBlock(s, { day, start: c.start, end: c.end, kind: "class", title: c.title, fixed: true, source: "routine" });
  if (!working) addBlock(s, { day, start: hm(12, 30), end: hm(13), kind: "meal", title: "Lunch", fixed: false, source: "routine" });
  addBlock(s, { day, start: hm(18, 30), end: hm(19), kind: "meal", title: "Dinner", fixed: false, source: "routine" });
  if (weekend && f.household.length) addBlock(s, { day, start: hm(11, 30), end: hm(12, 15), kind: "household", title: f.household[0], fixed: false, source: "routine" });

  // Commitments
  for (const c of s.commitments.filter((x) => x.day === day && (x.status === "pending"))) {
    const st = stakeholder(s, c.stakeholderId);
    addBlock(s, { day, start: c.start, end: c.end, kind: st?.kind === "business" ? "meeting" : "personal", title: c.title, stakeholderId: c.stakeholderId, commitmentId: c.id, fixed: false, source: "commitment" });
  }

  // Flexible founder work fills free time within waking hours
  const cap = weekend ? WORK_CAP[s.workMode].weekend : WORK_CAP[s.workMode].weekday;
  const occupied = dayBlocks(s, day).filter((b) => b.status === "planned");
  const protectAfter = f.protectEvenings && s.workMode === "sustainable" ? hm(20, 30) : bedtime;
  let remaining = cap;
  const [windowStart, windowEnd] = VENTURE_WINDOWS[cfg.business.venture?.workWindow ?? "flexible"];
  let cursor = Math.max(s.wake + 80, windowStart);
  let i = 0;
  const limit = Math.min(bedtime - 30, protectAfter, windowEnd);
  while (remaining >= 30 && cursor < limit) {
    const clash = occupied.find((b) => b.start <= cursor && b.end > cursor);
    if (clash) { cursor = clash.end; continue; }
    const nextBusy = occupied.filter((b) => b.start > cursor).sort((a, b) => a.start - b.start)[0];
    const windowEnd = Math.min(nextBusy ? nextBusy.start : limit, limit);
    const len = Math.min(windowEnd - cursor, remaining, 120);
    if (len >= 30) {
      const kind = workKindFor(s, cfg, i++);
      const title = (kind === "build" || kind === "sales" || kind === "ops") ? cfg.business.venture?.activities[kind] : undefined;
      const blk = addBlock(s, { day, start: cursor, end: cursor + len, kind, title: title ?? WORK_TITLES[kind], fixed: false, source: "founder" });
      occupied.push(blk);
      remaining -= len;
      cursor += len + 15;
    } else cursor = nextBusy ? nextBusy.end : limit;
  }
}

export interface TimeUse {
  sleepMin: number; bizMin: number; jobMin: number; personalMin: number; restMin: number; exerciseMin: number; commuteMin: number; otherMin: number; wakingMin: number;
}

/** Accounts for every minute of the day. Overlaps are resolved first so totals never exceed 24h. */
export function accountDay(s: SimState, bedtime: number, nextWake: number): TimeUse {
  const bs = dayBlocks(s).filter((b) => b.status === "done");
  const u: TimeUse = { sleepMin: 0, bizMin: 0, jobMin: 0, personalMin: 0, restMin: 0, exerciseMin: 0, commuteMin: 0, otherMin: 0, wakingMin: bedtime - s.wake };
  for (const b of bs) {
    const d = Math.max(0, Math.min(b.end, bedtime) - Math.max(b.start, s.wake));
    if (BUSINESS_KINDS.includes(b.kind) && !(b.kind === "meeting" && stakeholder(s, b.stakeholderId ?? "")?.kind === "personal")) u.bizMin += d;
    else if (b.kind === "job" || b.kind === "class" || b.kind === "study") u.jobMin += d;
    else if (b.kind === "personal" || b.kind === "household") u.personalMin += d;
    else if (b.kind === "exercise") u.exerciseMin += d;
    else if (b.kind === "commute") u.commuteMin += d;
    else if (b.kind === "rest") u.restMin += d;
    else u.otherMin += d;
  }
  const used = u.bizMin + u.jobMin + u.personalMin + u.exerciseMin + u.commuteMin + u.otherMin + u.restMin;
  u.restMin += Math.max(0, u.wakingMin - used); // unscheduled waking time is downtime
  u.sleepMin = Math.max(0, nextWake + MIN_PER_DAY - bedtime);
  const total = u.wakingMin + u.sleepMin;
  if (total !== MIN_PER_DAY) {
    // waking window + sleep window must tile the day exactly
    u.sleepMin = MIN_PER_DAY - u.wakingMin;
  }
  return u;
}
