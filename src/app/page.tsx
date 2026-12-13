import Link from "next/link";
import { ArrowRight, GitBranch, Moon, Sunrise, Users } from "lucide-react";
import { CONSUMER_DEMO_STEPS, scenarioConsumer } from "@/engine/scenarios";
import { beginDay, endDay } from "@/engine/tick";
import { createInitialState } from "@/engine/world";
import { findConflicts } from "@/engine/schedule";
import { dayLabel, hhmm } from "@/engine/time";
import { fmt } from "@/engine/money";
import { ContinueLink } from "@/components/continue-link";
import { LandingPreview, type PreviewSnapshot } from "@/components/landing-preview";
import { replay } from "@/engine/simulation";
import type { Decision } from "@/engine/types";
import { ownershipPct, revenue, totalExpenses } from "@/engine/metrics";
import { housingCosts } from "@/engine/housing";

/** A real slice of the demo world, computed by the engine at build time — not a mockup. */
function previewDay() {
  const cfg = scenarioConsumer();
  const s = createInitialState(cfg);
  beginDay(s, cfg);
  for (let i = 0; i < 4; i++) endDay(s, cfg);
  const blocks = s.blocks.filter((b) => b.day === s.day && b.status === "planned").sort((a, b) => a.start - b.start);
  const conflicts = findConflicts(s);
  const conflictIds = new Set(conflicts.flat().map((b) => b.id));
  return { s, cfg, blocks, conflictIds, label: dayLabel(cfg.startDate, s.day) };
}

export default function Landing() {
  const { s, cfg, blocks, conflictIds, label } = previewDay();
  const preorder = (days: number, market = true) => {
    const baseline = CONSUMER_DEMO_STEPS.slice(0, 3).flatMap(({ action }) => action && (market || action.type !== "run_marketing") ? [action] : []);
    const actions: Decision["action"][] = [
      ...baseline.map((action) => action.type === "launch_sales" ? { ...action, promisedShipDays: days } : action),
      ...Array.from({ length: 20 }, () => ({ type: "end_day" as const })),
    ];
    const decisions = actions.map((action, index): Decision => ({
      id: "landing-" + (index < 1 ? "common" : days) + "-" + index,
      day: Math.max(1, index - 2), action, actor: "founder", source: "demo_script", createdAt: cfg.createdAt,
    }));
    return replay(cfg, decisions).state;
  };
  const later = preorder(14);
  const alternate = preorder(14, false);
  const housing = housingCosts(later, cfg);
  const monthlyCommitments = housing.rent + housing.monthlyLiving + housing.monthlyDebt;
  const countLate = (state: typeof later) => state.events.filter((e) => e.type === "late_orders").length + " days with late orders";
  const recorded = [["inventory_ordered", "Inventory order recorded"], ["supplier_delay", "Supplier delivery moved"], ["late_orders", "Orders passed their promise"]] as const;
  const snapshot: PreviewSnapshot = {
    cash: fmt(later.business.balance), savings: fmt(later.personal.balance), revenue: fmt(revenue(later)), expenses: fmt(totalExpenses(later)),
    orders: String(later.orders.length), shipped: String(later.orders.filter((order) => ["shipped", "delivered"].includes(order.status)).length),
    rent: fmt(housing.rent), reserve: fmt(cfg.founder.emergencyReserve), ownership: `${ownershipPct(later).toFixed(1)}%`, energy: String(later.energy),
    runway: monthlyCommitments > 0 ? `${(Math.max(0, later.personal.balance - cfg.founder.emergencyReserve) / monthlyCommitments).toFixed(1)} months` : "No fixed outflow",
    cashSeries: later.records.map((record) => record.businessCash), revenueSeries: later.records.map((record) => record.revenueToDate),
    expenseSeries: later.records.map((record) => totalExpenses({ ...later, business: { ...later.business, txns: later.business.txns.filter((transaction) => transaction.day <= record.day) } })),
    alternateCashSeries: alternate.records.map((record) => record.businessCash), standardCash: fmt(later.business.balance), alternateCash: fmt(alternate.business.balance),
    shorterPromise: countLate(later), longerPromise: countLate(preorder(24)),
    recordedEvents: recorded.flatMap(([type, label]) => later.events.some((event) => event.type === type) ? [label] : []),
  };
  return (
    <main className="flex-1 paper-grain">
      <header className="max-w-6xl mx-auto px-6 pt-6 flex items-center justify-between">
        <div className="font-serif text-2xl tracking-tight">DAY<span className="text-accent">ZERO</span></div>
        <nav className="flex items-center gap-5 text-sm">
          <Link href="/demo" className="text-muted hover:text-ink">Guided demo</Link>
          <Link href="/pricing" className="text-muted hover:text-ink hidden sm:inline">Pricing</Link>
          <Link href="/pilot" className="text-muted hover:text-ink hidden sm:inline">For programs</Link>
          <ContinueLink className="text-ink font-medium" />
        </nav>
      </header>

      <section className="max-w-6xl mx-auto px-6 pt-12 sm:pt-20 pb-16 grid lg:grid-cols-[.85fr_1.15fr] gap-10 lg:gap-14 items-center">
        <div>
          <p className="eyebrow text-accent rise">The flight simulator for entrepreneurship</p>
          <h1 className="font-serif text-[clamp(3.2rem,6.1vw,6.1rem)] leading-[0.94] tracking-tight mt-5 rise rise-1">Live the life before you take the leap.</h1>
          <p className="text-base sm:text-lg mt-5 max-w-md text-ink-2 rise rise-2">Bring your business idea to life. Explore real markets, validate your product, pitch investors, manage capital and discover the consequences of your decisions — all through 30 simulated days of entrepreneurship.</p>
          <div className="flex flex-wrap gap-3 mt-9">
            <Link href="/start" className="inline-flex items-center gap-2 h-12 px-6 rounded-lg bg-ink text-paper font-medium hover:bg-ink-2">Start your own business simulation <ArrowRight size={17} /></Link>
            <Link href="/demo" className="inline-flex items-center gap-2 h-12 px-6 rounded-lg border border-line bg-card font-medium hover:border-ink/40">Try a guided demo</Link>
          </div>
          <p className="text-sm text-muted mt-5">Start with an idea. Use fictional details if you prefer.</p>
        </div>
        <LandingPreview snapshot={snapshot} />
      </section>

      <section className="max-w-6xl mx-auto px-6 pb-16 grid gap-8 md:grid-cols-2 md:items-center">
        <div><h2 className="font-serif text-4xl sm:text-5xl leading-none">Your first investor meeting is at 9. So is work.</h2><p className="mt-4 max-w-md text-ink-2">Take the meeting, move it, or show up for work. Each choice changes who trusts you, how much time you have left, and what you can afford next.</p></div>
        <div>
          <div className="bg-card border border-line rounded-xl shadow-[0_30px_80px_-40px_rgba(22,21,15,0.35)] overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div>
                <div className="eyebrow">Day {s.day} of 30 · {cfg.business.name}</div>
                <div className="font-serif text-2xl mt-1">{label}</div>
              </div>
              <div className="text-right text-xs text-muted tabular">
                <div>Savings {fmt(s.personal.balance)}</div>
                <div>Business {fmt(s.business.balance)}</div>
              </div>
            </div>
            <ol className="px-5 py-3 divide-y divide-line/70">
              {blocks.slice(0, 9).map((b) => (
                <li key={b.id} className="py-2 flex items-baseline gap-4 text-sm">
                  <span className="tabular text-muted w-[68px] shrink-0">{hhmm(b.start)}</span>
                  <span className={conflictIds.has(b.id) ? "text-bad font-medium" : ""}>{b.title}</span>
                  {conflictIds.has(b.id) && <span className="ml-auto text-[11px] uppercase tracking-wide text-bad">Conflict</span>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-card/60">
        <div className="max-w-6xl mx-auto px-6 py-20 grid md:grid-cols-3 gap-10">
          {[
            { icon: Sunrise, t: "A world built around your idea", d: "Customers, suppliers, investors and competitors generated for your business model — grounded in real market research when available, clearly labeled when not." },
            { icon: Users, t: "Your whole life, not just the company", d: "Your job or classes, rent, sleep, partner, friends and family share the same 24 hours and the same bank account. Every day has to add up." },
            { icon: GitBranch, t: "Parallel lives", d: "Rewind any decision and replay the month with identical external conditions. Compare cash, ownership, sleep and relationships side by side." },
          ].map((x) => (
            <div key={x.t}>
              <x.icon size={22} className="text-accent" strokeWidth={1.6} />
              <h3 className="font-serif text-[26px] mt-4 leading-tight">{x.t}</h3>
              <p className="text-ink-2 mt-3 leading-relaxed text-[15px]">{x.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-6 py-20 grid md:grid-cols-2 gap-14">
        <div>
          <div className="eyebrow mb-3">Simulation, not prophecy</div>
          <h2 className="font-serif text-[40px] leading-[1.05]">What DAYZERO is — and isn&apos;t.</h2>
        </div>
        <div className="space-y-4 text-[15px] text-ink-2 leading-relaxed">
          <p>Money, time and inventory move through a deterministic engine: every number on screen comes from a recorded transaction or event you can inspect. AI voices the people in your world and interprets what you say — it never decides your balance.</p>
          <p>But the people are fictional and the market is a model. A simulated customer saying yes is not demand; a simulated term sheet is not interest. DAYZERO shows you <em>what pursuing this could demand from you</em> and which assumptions to test next — not what will happen.</p>
          <p className="flex items-start gap-3 text-sm bg-paper-2 rounded-lg p-4"><Moon size={16} className="mt-0.5 shrink-0" />Sleep deprivation and financial hardship are simulated so you don&apos;t have to discover them the hard way. Please don&apos;t reproduce them.</p>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="max-w-6xl mx-auto px-6 py-16 grid md:grid-cols-[1fr_1.4fr] gap-10 items-start">
          <div>
            <h2 className="font-serif text-[40px] leading-[1.05]">Build your dream. Keep your life grounded.</h2>
          </div>
          <div className="text-[15px] text-ink-2 leading-relaxed space-y-3">
            <p>See what you can put into the business while keeping rent and a personal reserve covered. Bilt members can bring reviewed housing and spending information into Founder Runway. When you&apos;re ready, turn what you learned into a practical launch plan.</p>
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="rounded-full bg-paper-2 px-3 py-1">Home obligations</span><ArrowRight size={14} /><span className="rounded-full bg-paper-2 px-3 py-1">Founder Runway</span><ArrowRight size={14} /><span className="rounded-full bg-paper-2 px-3 py-1">Launch plan</span></div>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <div><span className="font-serif text-lg text-ink">DAYZERO</span> · Fail virtually. Build for real.</div>
          <div className="flex gap-5"><Link href="/pilot">Pilot program</Link><Link href="/pricing">Pricing</Link><Link href="/demo">Demo</Link></div>
        </div>
      </footer>
    </main>
  );
}
