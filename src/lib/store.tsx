"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Action, Validation } from "@/engine/actions";
import { activeTimeline, advanceDays, branch, commit, makeDecision, newSimulation, replay } from "@/engine/simulation";
import type { ConversationTurn, Decision, JudgingResult, SimConfig, SimState, Simulation, Timeline } from "@/engine/types";

const KEY = (id: string) => `dayzero.sim.${id}`;
const ACTIVE = "dayzero.active";
const INDEX = "dayzero.index";

export interface IntegrationStatus {
  llm: boolean;
  llmModel?: string;
  string: boolean;
  stringPreview?: boolean;
  biltCheckout: boolean;
  biltMcpLocal: boolean;
  whop: boolean;
}

interface StoreCtx {
  ready: boolean;
  sim: Simulation | null;
  timeline: Timeline | null;
  state: SimState | null;
  skipped: { decisionId: string; reason: string }[];
  status: IntegrationStatus | null;
  saveError: string | null;
  start: (cfg: SimConfig) => void;
  load: (id: string) => boolean;
  act: (a: Action, source?: Decision["source"], note?: string) => Validation;
  endDays: (n: number) => void;
  branchFrom: (forkIndex: number, label: string, opts?: { replaceWith?: Action | null; replayRest?: boolean; fromTimelineId?: string }) => void;
  switchTimeline: (id: string) => void;
  renameTimeline: (id: string, label: string) => void;
  addTurns: (agentId: string, turns: ConversationTurn[]) => void;
  saveJudging: (r: JudgingResult[]) => void;
  saved: { id: string; name: string; updatedAt: string; day?: number }[];
  remove: (id: string) => void;
  stateOf: (timelineId: string) => SimState | null;
}

const Ctx = createContext<StoreCtx | null>(null);

function readIndex(): StoreCtx["saved"] {
  try { return JSON.parse(localStorage.getItem(INDEX) ?? "[]"); } catch { return []; }
}

export function SimProvider({ children }: { children: ReactNode }) {
  const [sim, setSim] = useState<Simulation | null>(null);
  const currentSim = useRef<Simulation | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<StoreCtx["saved"]>([]);

  useEffect(() => {
    // Hydrate from browser storage after mount (server render has no localStorage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(readIndex());
    const active = localStorage.getItem(ACTIVE);
    if (active) {
      try {
        const raw = localStorage.getItem(KEY(active));
        if (raw) {
          const loaded = JSON.parse(raw) as Simulation;
          currentSim.current = loaded;
          setSim(loaded);
        }
      } catch { /* corrupted save: ignore */ }
    }
    setReady(true);
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => setStatus({ llm: false, string: false, biltCheckout: false, biltMcpLocal: false, whop: false }));
  }, []);

  const persist = useCallback((next: Simulation) => {
    currentSim.current = next;
    setSim(next);
    try {
      localStorage.setItem(KEY(next.id), JSON.stringify(next));
      localStorage.setItem(ACTIVE, next.id);
      const st = replay(next.config, activeTimeline(next).decisions).state;
      const idx = readIndex().filter((x) => x.id !== next.id);
      idx.unshift({ id: next.id, name: next.config.business.name, updatedAt: next.updatedAt, day: st.day });
      localStorage.setItem(INDEX, JSON.stringify(idx.slice(0, 12)));
      setSaved(idx.slice(0, 12));
      setSaveError(null);
    } catch (e) {
      setSaveError(e instanceof Error && e.name === "QuotaExceededError" ? "Browser storage is full — product images may be too large. Your session continues but may not persist." : "Couldn't save to browser storage.");
    }
  }, []);

  const timeline = sim ? activeTimeline(sim) : null;
  const replayed = useMemo(() => (sim && timeline ? replay(sim.config, timeline.decisions) : null), [sim, timeline]);

  const value: StoreCtx = {
    ready,
    sim,
    timeline,
    state: replayed?.state ?? null,
    skipped: replayed?.skipped ?? [],
    status,
    saveError,
    saved,
    start: (cfg) => persist(newSimulation(cfg)),
    load: (id) => {
      const raw = localStorage.getItem(KEY(id));
      if (!raw) return false;
      try { const s = JSON.parse(raw) as Simulation; persist(s); return true; } catch { return false; }
    },
    remove: (id) => {
      localStorage.removeItem(KEY(id));
      const idx = readIndex().filter((x) => x.id !== id);
      localStorage.setItem(INDEX, JSON.stringify(idx));
      setSaved(idx);
      if (sim?.id === id) { localStorage.removeItem(ACTIVE); currentSim.current = null; setSim(null); }
    },
    act: (a, source = "ui", note) => {
      const active = currentSim.current;
      if (!active || active.id !== sim?.id || active.activeTimelineId !== sim.activeTimelineId) return { ok: false, errors: ["The active timeline changed."], warnings: [] };
      const r = commit(active, makeDecision(a, 0, source, "founder", note));
      if (r.validation.ok) persist(r.sim);
      return r.validation;
    },
    endDays: (n) => { if (sim) persist(advanceDays(sim, n)); },
    branchFrom: (forkIndex, label, opts = {}) => {
      if (!sim) return;
      persist(branch(sim, opts.fromTimelineId ?? sim.activeTimelineId, forkIndex, label, opts));
    },
    switchTimeline: (id) => { if (sim && sim.timelines[id]) persist({ ...sim, activeTimelineId: id }); },
    renameTimeline: (id, label) => { if (sim) persist({ ...sim, timelines: { ...sim.timelines, [id]: { ...sim.timelines[id], label } } }); },
    addTurns: (agentId, turns) => {
      const active = currentSim.current;
      if (!active || active.id !== sim?.id || active.activeTimelineId !== sim.activeTimelineId) return;
      const tl = activeTimeline(active);
      const conv = { ...tl.conversations, [agentId]: [...(tl.conversations[agentId] ?? []), ...turns] };
      persist({ ...active, timelines: { ...active.timelines, [tl.id]: { ...tl, conversations: conv } } });
    },
    saveJudging: (results) => {
      const active = currentSim.current;
      if (!active || active.id !== sim?.id || active.activeTimelineId !== sim.activeTimelineId) return;
      const tl = activeTimeline(active);
      persist({ ...active, timelines: { ...active.timelines, [tl.id]: { ...tl, judging: [...(tl.judging ?? []), ...results] } } });
    },
    stateOf: (id) => (sim?.timelines[id] ? replay(sim.config, sim.timelines[id].decisions).state : null),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSim() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSim outside SimProvider");
  return c;
}
