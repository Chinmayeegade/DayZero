import { applyAction, validateAction, type Action, type Validation } from "./actions";
import { beginDay, endDay } from "./tick";
import { createInitialState } from "./world";
import type { Decision, SimConfig, SimState, Simulation, Timeline } from "./types";

export interface ReplayResult {
  state: SimState;
  skipped: { decisionId: string; reason: string }[];
  /** decision index → state.events.length right after it (for causal navigation) */
  eventMarks: number[];
}

const cache = new Map<string, { state: SimState; skipped: ReplayResult["skipped"]; marks: number[] }>();

function keyFor(cfg: SimConfig, decisions: Decision[], upto: number) {
  let h = 0;
  for (let i = 0; i < upto; i++) {
    const s = decisions[i].id;
    for (let j = 0; j < s.length; j++) h = (Math.imul(h, 31) + s.charCodeAt(j)) | 0;
  }
  return `${cfg.id}:${cfg.seed}:${upto}:${h}`;
}

/**
 * Deterministically rebuilds state from config + decision log.
 * Invalid decisions (e.g. referencing an object that doesn't exist in an alternate timeline) are skipped and reported.
 * End-of-day snapshots are memoized so rewinding and branching are cheap.
 */
export function replay(cfg: SimConfig, decisions: Decision[], upto = decisions.length): ReplayResult {
  // find the latest cached end_day snapshot at or before `upto`
  let start = 0;
  let state: SimState | null = null;
  let skipped: ReplayResult["skipped"] = [];
  let marks: number[] = [];
  for (let i = upto; i > 0; i--) {
    if (decisions[i - 1].action.type !== "end_day") continue;
    const hit = cache.get(keyFor(cfg, decisions, i));
    if (hit) {
      state = structuredClone(hit.state);
      skipped = [...hit.skipped];
      marks = [...hit.marks];
      start = i;
      break;
    }
  }
  if (!state) {
    state = createInitialState(cfg);
    beginDay(state, cfg);
  }
  for (let i = start; i < upto; i++) {
    const d = decisions[i];
    if (d.action.type === "end_day") {
      endDay(state, cfg);
      marks.push(state.events.length);
      if (cache.size > 600) cache.clear();
      cache.set(keyFor(cfg, decisions, i + 1), { state: structuredClone(state), skipped: [...skipped], marks: [...marks] });
      continue;
    }
    const v = validateAction(state, cfg, d.action);
    if (!v.ok) { skipped.push({ decisionId: d.id, reason: v.errors.join(" ") }); marks.push(state.events.length); continue; }
    applyAction(state, cfg, d.action, d.id);
    marks.push(state.events.length);
  }
  return { state, skipped, eventMarks: marks };
}

export function clearReplayCache() { cache.clear(); }

let counter = 0;
export function decisionId() {
  counter = (counter + 1) % 1e6;
  return `d_${Date.now().toString(36)}_${counter.toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function makeDecision(action: Action, day: number, source: Decision["source"] = "ui", actor = "founder", note?: string): Decision {
  return { id: decisionId(), day, action, actor, source, note, createdAt: new Date().toISOString() };
}

export function newSimulation(cfg: SimConfig): Simulation {
  const tl: Timeline = { id: "main", label: "Original life", parentId: null, forkIndex: null, createdAt: new Date().toISOString(), decisions: [], conversations: {} };
  return { id: cfg.id, config: cfg, timelines: { main: tl }, activeTimelineId: "main", updatedAt: new Date().toISOString(), version: 1 };
}

export function activeTimeline(sim: Simulation) {
  return sim.timelines[sim.activeTimelineId];
}

/** Validates against the current state of the active timeline, then appends. */
export function commit(sim: Simulation, d: Decision): { sim: Simulation; validation: Validation; state: SimState } {
  const tl = activeTimeline(sim);
  const cur = replay(sim.config, tl.decisions).state;
  const validation = d.action.type === "end_day" ? { ok: !cur.ended, errors: cur.ended ? ["Simulation ended."] : [], warnings: [] } : validateAction(cur, sim.config, d.action);
  if (!validation.ok) return { sim, validation, state: cur };
  const ntl: Timeline = { ...tl, decisions: [...tl.decisions, { ...d, day: cur.day }] };
  const next: Simulation = { ...sim, timelines: { ...sim.timelines, [tl.id]: ntl }, updatedAt: new Date().toISOString() };
  return { sim: next, validation, state: replay(sim.config, ntl.decisions).state };
}

/** Index of the end_day decision that closes `day` (or decisions.length if not reached). */
export function indexAfterDay(decisions: Decision[], day: number) {
  let d = 1;
  for (let i = 0; i < decisions.length; i++) {
    if (decisions[i].action.type === "end_day") {
      if (d === day) return i + 1;
      d++;
    }
  }
  return decisions.length;
}

/** Index of the first decision made on `day` (i.e. state at start of that day). */
export function indexAtDayStart(decisions: Decision[], day: number) {
  if (day <= 1) return 0;
  return indexAfterDay(decisions, day - 1);
}

/** Creates a new timeline that keeps decisions [0, forkIndex) and optionally continues from there. */
export function branch(sim: Simulation, fromTimelineId: string, forkIndex: number, label: string, opts: { replaceWith?: Action | null; replayRest?: boolean } = {}): Simulation {
  const src = sim.timelines[fromTimelineId];
  const head = src.decisions.slice(0, forkIndex);
  const decisions: Decision[] = [...head];
  if (opts.replaceWith) decisions.push(makeDecision(opts.replaceWith, src.decisions[forkIndex]?.day ?? 1, "ui", "founder", "Alternative decision"));
  if (opts.replayRest) {
    // Same subsequent choices, re-validated against the alternate world. Fresh IDs keep timelines independent.
    const rest = src.decisions.slice(forkIndex + (opts.replaceWith !== undefined ? 1 : 0));
    for (const d of rest) decisions.push({ ...d, id: decisionId(), note: d.note ? `${d.note} (replayed)` : "replayed from original" });
  }
  const id = `tl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4)}`;
  const forkDay = head.filter((d) => d.action.type === "end_day").length + 1;
  const conversations: Timeline["conversations"] = {};
  for (const [k, turns] of Object.entries(src.conversations)) conversations[k] = turns.filter((t) => t.day < forkDay);
  const tl: Timeline = { id, label, parentId: src.id, forkIndex, createdAt: new Date().toISOString(), decisions, conversations };
  tl.skipped = replay(sim.config, decisions).skipped;
  return { ...sim, timelines: { ...sim.timelines, [id]: tl }, activeTimelineId: id, updatedAt: new Date().toISOString() };
}

/** Rewind the active timeline in place is never done — rewinding always creates a branch, preserving history. */
export function rewindTo(sim: Simulation, forkIndex: number, label?: string): Simulation {
  const tl = activeTimeline(sim);
  return branch(sim, tl.id, forkIndex, label ?? `Rewind from Day ${tl.decisions.slice(0, forkIndex).filter((d) => d.action.type === "end_day").length + 1}`);
}

/** Advance N days, auto-resolving with whatever is already planned. */
export function advanceDays(sim: Simulation, n: number): Simulation {
  let cur = sim;
  for (let i = 0; i < n; i++) {
    const r = commit(cur, makeDecision({ type: "end_day" }, 0));
    if (!r.validation.ok) break;
    cur = r.sim;
  }
  return cur;
}
