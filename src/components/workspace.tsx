"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, CalendarDays, ChevronRight, FastForward, FileText, GitBranch, Globe, Heart, Home, Mail, MoreHorizontal, Presentation, ScanLine, ShoppingBag, Sun, Volume2, Zap } from "lucide-react";
import { validateAction, type Action } from "@/engine/actions";
import { fmt } from "@/engine/money";
import { dayLabel, hhmm } from "@/engine/time";
import type { SimConfig, SimState } from "@/engine/types";
import { describeAction } from "@/lib/client";
import { useSim } from "@/lib/store";
import { Button, cn, Modal, Pill, sevDot, Toast } from "@/components/ui";
import { TodayView } from "@/components/views/today";
import { InboxView } from "@/components/views/inbox";
import { CalendarView } from "@/components/views/calendar";
import { BusinessView } from "@/components/views/business";
import { LifeView } from "@/components/views/life";
import { LabView } from "@/components/views/lab";
import { BoardroomView } from "@/components/views/boardroom";
import { TimelineView } from "@/components/views/timeline";
import { MarketView } from "@/components/views/market";
import { BiltView } from "@/components/views/bilt";
import { DebriefView } from "@/components/views/debrief";
import { LaunchView } from "@/components/views/launch";
import { Guide } from "@/components/guide";
import { speak } from "@/components/conversation";

export const VIEWS = [
  { k: "today", label: "Today", icon: Sun },
  { k: "inbox", label: "Inbox", icon: Mail },
  { k: "calendar", label: "Calendar", icon: CalendarDays },
  { k: "business", label: "Business", icon: BarChart3 },
  { k: "life", label: "Personal life", icon: Heart },
  { k: "lab", label: "Product Lab", icon: ScanLine },
  { k: "boardroom", label: "Boardroom", icon: Presentation },
  { k: "timeline", label: "Parallel lives", icon: GitBranch },
  { k: "market", label: "Market Intelligence", icon: Globe },
  { k: "bilt", label: "Bilt Life Context", icon: Home },
  { k: "debrief", label: "Debrief", icon: FileText },
  { k: "launch", label: "Launch plan", icon: ShoppingBag },
] as const;
export type ViewKey = (typeof VIEWS)[number]["k"];

interface WorldCtx {
  state: SimState;
  cfg: SimConfig;
  go: (v: ViewKey) => void;
  run: (a: Action, opts?: { source?: "ui" | "natural_language" | "agent"; quiet?: boolean; note?: string }) => Promise<boolean>;
  toast: (msg: ReactNode, tone?: "info" | "bad" | "good") => void;
}
const W = createContext<WorldCtx | null>(null);
export const useWorld = () => {
  const c = useContext(W);
  if (!c) throw new Error("useWorld outside Workspace");
  return c;
};

export function Workspace() {
  const { ready, sim, state, timeline, act, endDays, saveError, status, saved, load } = useSim();
  // The first client render shows "Loading" regardless of these values, so reading the URL here can't cause a hydration mismatch.
  const [view, setView] = useState<ViewKey>(() => {
    if (typeof window === "undefined") return "today";
    const h = window.location.hash.slice(1);
    return VIEWS.some((v) => v.k === h) ? (h as ViewKey) : "today";
  });
  const [toastMsg, setToast] = useState<{ msg: ReactNode; tone: "info" | "bad" | "good" } | null>(null);
  const [pending, setPending] = useState<{ a: Action; warnings: string[]; resolve: (ok: boolean) => void; source: "ui" | "natural_language" | "agent"; note?: string } | null>(null);
  const [recapDay, setRecapDay] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  // null = automatic: demo worlds show the guide until it's dismissed (remembered per world for this tab).
  const [guideChoice, setGuideChoice] = useState<boolean | null>(null);

  useEffect(() => {
    const read = () => { const h = window.location.hash.slice(1); if (VIEWS.some((v) => v.k === h)) setView(h as ViewKey); };
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const go = useCallback((v: ViewKey) => {
    setView(v);
    setMore(false);
    history.replaceState(null, "", `#${v}`);
    window.scrollTo({ top: 0 });
  }, []);
  const toast = useCallback((msg: ReactNode, tone: "info" | "bad" | "good" = "info") => setToast({ msg, tone }), []);

  const run = useCallback<WorldCtx["run"]>(async (a, opts = {}) => {
    if (!sim || !state) return false;
    const v = validateAction(state, sim.config, a);
    if (!v.ok) { toast(v.errors.join(" "), "bad"); return false; }
    const source = opts.source ?? "ui";
    if (v.warnings.length && !opts.quiet) {
      return new Promise<boolean>((resolve) => setPending({ a, warnings: v.warnings, resolve, source, note: opts.note }));
    }
    const r = act(a, source, opts.note);
    if (!r.ok) { toast(r.errors.join(" "), "bad"); return false; }
    if (!opts.quiet) toast(describeAction(a, state), "good");
    return true;
  }, [sim, state, act, toast]);

  const ctx = useMemo(() => (state && sim ? { state, cfg: sim.config, go, run, toast } : null), [state, sim, go, run, toast]);

  if (!ready) return <div className="flex-1 grid place-items-center text-muted">Loading your world…</div>;
  if (!sim || !state || !timeline || !ctx) {
    return (
      <main className="flex-1 grid place-items-center px-6">
        <div className="max-w-md text-center">
          <div className="font-serif text-4xl">No simulation yet</div>
          <p className="text-muted mt-3">Start your own world or step into a guided demo.</p>
          <div className="flex gap-3 justify-center mt-6"><Link href="/start" className="h-10 px-4 rounded-md bg-ink text-paper inline-flex items-center">Start</Link><Link href="/demo" className="h-10 px-4 rounded-md border border-line inline-flex items-center">Demo</Link></div>
          {saved.length > 0 && <div className="mt-8 text-left"><div className="eyebrow mb-2">Saved worlds</div>{saved.map((s) => <button key={s.id} onClick={() => load(s.id)} className="w-full text-left py-2 border-b border-line text-sm flex justify-between"><span>{s.name}</span><span className="text-muted">Day {s.day ?? "?"}</span></button>)}</div>}
        </div>
      </main>
    );
  }

  const cfg = sim.config;
  const guide = guideChoice ?? (!!cfg.demo && sessionStorage.getItem(`dayzero.guide.closed.${sim.id}`) !== "1");
  const setGuide = (open: boolean) => { setGuideChoice(open); if (!open) sessionStorage.setItem(`dayzero.guide.closed.${sim.id}`, "1"); else sessionStorage.removeItem(`dayzero.guide.closed.${sim.id}`); };
  const unread = state.messages.filter((m) => !m.read && !m.handled && m.day <= state.day).length;
  const endDay = (n: number) => {
    const before = state.day;
    endDays(n);
    if (n === 1) setRecapDay(before);
  };

  const viewEl: Record<ViewKey, ReactNode> = {
    today: <TodayView />, inbox: <InboxView />, calendar: <CalendarView />, business: <BusinessView />, life: <LifeView />, lab: <LabView />,
    boardroom: <BoardroomView />, timeline: <TimelineView />, market: <MarketView />, bilt: <BiltView />, debrief: <DebriefView />, launch: <LaunchView />,
  };

  return (
    <W.Provider value={ctx}>
      <div className="flex-1 flex min-h-screen">
        {/* Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-line bg-card/70 sticky top-0 h-screen">
          <Link href="/" className="px-5 pt-5 pb-4 font-serif text-2xl">DAYZERO</Link>
          <div className="px-5 pb-4">
            <div className="text-sm font-medium truncate">{cfg.business.name}</div>
            <div className="text-xs text-muted truncate flex items-center gap-1"><GitBranch size={11} /> {timeline.label}</div>
          </div>
          <nav className="flex-1 overflow-auto px-2 space-y-0.5">
            {VIEWS.map((v) => (
              <button key={v.k} onClick={() => go(v.k)} className={cn("w-full flex items-center gap-3 px-3 h-9 rounded-md text-[14px] transition-colors", view === v.k ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-2")}>
                <v.icon size={16} strokeWidth={1.7} /> {v.label}
                {v.k === "inbox" && unread > 0 && <span className={cn("ml-auto text-[11px] tabular rounded-full px-1.5", view === v.k ? "bg-paper/20" : "bg-accent text-white")}>{unread}</span>}
              </button>
            ))}
          </nav>
          <div className="p-4 border-t border-line text-[11px] text-muted space-y-1">
            <div className="flex items-center gap-1.5"><span className={cn("size-1.5 rounded-full", status?.llm ? "bg-good" : "bg-warn")} /> {status?.llm ? `AI agents · ${status.llmModel}` : "Offline agents (no AI key)"}</div>
            <div>All people and outcomes are simulated.</div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top bar */}
          <header className="sticky top-0 z-30 bg-paper/90 backdrop-blur border-b border-line">
            <div className="px-4 sm:px-6 h-16 flex items-center gap-4">
              <div className="min-w-0">
                <div className="eyebrow">{state.ended ? "Simulation complete" : `Day ${state.day} of 30`}</div>
                <div className="font-serif text-[20px] leading-tight truncate">{dayLabel(cfg.startDate, state.day)}</div>
              </div>
              <div className="hidden md:flex items-center gap-6 ml-6 text-sm tabular">
                <TopStat label="Savings" value={fmt(state.personal.balance)} bad={state.personal.balance < cfg.founder.emergencyReserve} />
                <TopStat label="Business" value={fmt(state.business.balance)} bad={state.business.balance < 0} />
                <TopStat label="Energy" value={`${state.energy}`} bad={state.energy < 45} />
                <TopStat label="Wake" value={hhmm(state.wake)} />
              </div>
              <div className="ml-auto flex items-center gap-2">
                {!state.ended && (
                  <>
                    <FastForwardMenu onPick={endDay} remaining={30 - state.day + 1} />
                    <Button variant="primary" onClick={() => endDay(1)} data-testid="end-day">End day <ChevronRight size={16} /></Button>
                  </>
                )}
                {state.ended && <Button variant="primary" onClick={() => go("debrief")}>Open debrief</Button>}
              </div>
            </div>
            {saveError && <div className="px-6 py-1.5 text-xs bg-warn-soft text-warn">{saveError}</div>}
            {cfg.demo && <div className="px-6 py-1 text-[11px] bg-accent-soft text-accent">Guided demo world · fictional founder and stakeholders · outcomes computed live from your decisions {!guide && <button className="underline ml-2" onClick={() => setGuide(true)}>Show guide</button>}</div>}
          </header>

          <main className="flex-1 px-4 sm:px-6 py-6 pb-44 lg:pb-24 max-w-[1240px] w-full">{viewEl[view]}</main>
        </div>

        {/* Mobile nav */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-card border-t border-line grid grid-cols-5 pb-16">
          {(["today", "inbox", "lab", "boardroom", "timeline"] as ViewKey[]).map((k) => {
            const v = VIEWS.find((x) => x.k === k)!;
            return (
              <button key={k} onClick={() => go(k)} className={cn("h-16 flex flex-col items-center justify-center gap-1 text-[10.5px]", view === k ? "text-ink" : "text-muted")}>
                <v.icon size={19} strokeWidth={1.7} />{v.label.split(" ")[0]}
              </button>
            );
          })}
        </nav>
        <button onClick={() => setMore(true)} className="lg:hidden fixed bottom-36 right-4 z-40 size-11 rounded-full bg-ink text-paper grid place-items-center shadow-lg" aria-label="More sections"><MoreHorizontal size={18} /></button>
        <Modal open={more} onClose={() => setMore(false)} title="Sections">
          <div className="grid grid-cols-2 gap-2">{VIEWS.map((v) => <Button key={v.k} variant={view === v.k ? "primary" : "outline"} onClick={() => go(v.k)} className="justify-start"><v.icon size={15} />{v.label}</Button>)}</div>
        </Modal>

        {/* Warnings confirmation */}
        <Modal open={!!pending} onClose={() => { pending?.resolve(false); setPending(null); }} title="Are you sure?">
          {pending && (
            <div className="space-y-4">
              <div className="font-medium">{describeAction(pending.a, state)}</div>
              <ul className="space-y-2">{pending.warnings.map((w) => <li key={w} className="text-sm bg-warn-soft text-warn rounded-md px-3 py-2">{w}</li>)}</ul>
              <div className="flex justify-end gap-2">
                <Button variant="quiet" onClick={() => { pending.resolve(false); setPending(null); }}>Reconsider</Button>
                <Button variant="primary" onClick={() => { const r = act(pending.a, pending.source, pending.note); pending.resolve(r.ok); if (!r.ok) toast(r.errors.join(" "), "bad"); else toast(describeAction(pending.a, state), "good"); setPending(null); }}>Do it anyway</Button>
              </div>
            </div>
          )}
        </Modal>

        <DayRecap day={recapDay} state={state} onClose={() => setRecapDay(null)} go={go} />
        {guide && cfg.demo && <Guide onClose={() => setGuide(false)} />}
        {toastMsg && <Toast msg={toastMsg.msg} tone={toastMsg.tone} onClose={() => setToast(null)} />}
      </div>
    </W.Provider>
  );
}

function TopStat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return <div><div className="text-[10.5px] uppercase tracking-wider text-muted">{label}</div><div className={cn("font-medium", bad && "text-bad")}>{value}</div></div>;
}

function FastForwardMenu({ onPick, remaining }: { onPick: (n: number) => void; remaining: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button variant="outline" onClick={() => setOpen((o) => !o)} aria-label="Fast forward"><FastForward size={15} /><span className="hidden sm:inline">Skip ahead</span></Button>
      {open && (
        <div className="absolute right-0 mt-2 w-60 bg-card border border-line rounded-lg shadow-xl p-1.5 z-50" onMouseLeave={() => setOpen(false)}>
          <div className="px-3 py-2 text-xs text-muted">Live the next days on autopilot with your current plan, work mode and commitments.</div>
          {[3, 7].filter((n) => n < remaining).map((n) => <button key={n} onClick={() => { onPick(n); setOpen(false); }} className="w-full text-left px-3 py-2 rounded-md text-sm hover:bg-paper-2">{n} days</button>)}
          <button onClick={() => { onPick(remaining); setOpen(false); }} className="w-full text-left px-3 py-2 rounded-md text-sm hover:bg-paper-2">To Day 30</button>
        </div>
      )}
    </div>
  );
}

function DayRecap({ day, state, onClose, go }: { day: number | null; state: SimState; onClose: () => void; go: (v: ViewKey) => void }) {
  if (day === null) return null;
  const evs = state.events.filter((e) => e.day === day && e.type !== "sim_start" && !(e.type === "demand" && e.severity === "info"));
  const rec = state.records.find((r) => r.day === day);
  return (
    <Modal open onClose={onClose} title={`Day ${day}, after dark`} dark wide>
      <div className="space-y-5">
        {rec && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm tabular">
            <div><div className="text-white/50 text-[11px] uppercase tracking-wider">Slept</div><div className="text-lg">{(rec.sleepMin / 60).toFixed(1)}h</div></div>
            <div><div className="text-white/50 text-[11px] uppercase tracking-wider">On the business</div><div className="text-lg">{(rec.bizMin / 60).toFixed(1)}h</div></div>
            <div><div className="text-white/50 text-[11px] uppercase tracking-wider">Energy</div><div className="text-lg">{rec.energyEnd}/100</div></div>
            <div><div className="text-white/50 text-[11px] uppercase tracking-wider">Business cash</div><div className="text-lg">{fmt(rec.businessCash)}</div></div>
          </div>
        )}
        <ol className="space-y-2.5">
          {evs.length === 0 && <li className="text-white/60 text-sm">A quiet day. Not every day is a crisis.</li>}
          {evs.slice(0, 14).map((e) => (
            <li key={e.id} className="flex items-start gap-3 text-sm">
              <span className={cn(sevDot(e.severity), "mt-1.5")} />
              <div><span className="text-white/45 tabular mr-2">{hhmm(e.minute)}</span>{e.title}{e.detail && <div className="text-white/55 text-[13px] mt-0.5">{e.detail}</div>}</div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2 justify-end">
          <Button variant="night" onClick={() => speak(`Day ${day} is over. ${evs.slice(0, 4).map((event) => event.title + ". " + event.detail).join(". ")} ${rec ? "Business cash is " + fmt(rec.businessCash) + "." : ""}`, "dayzero-narrator")}><Volume2 size={15} /> Play reflection</Button>
          <Button variant="night" onClick={() => { onClose(); go("timeline"); }}><GitBranch size={15} /> See causes</Button>
          <Button variant="night" onClick={onClose}><Zap size={15} /> Start Day {Math.min(30, day + 1)}</Button>
        </div>
      </div>
    </Modal>
  );
}

export { Pill };
