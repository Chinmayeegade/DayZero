"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Camera, Captions, ChevronLeft, ChevronRight, Mic, Monitor, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";

export interface PreviewSnapshot {
  cash: string; savings: string; orders: string; revenue: string; expenses: string; rent: string;
  reserve: string; runway: string; ownership: string; energy: string; shipped: string;
  cashSeries: number[]; revenueSeries: number[]; expenseSeries: number[]; alternateCashSeries: number[];
  standardCash: string; alternateCash: string; shorterPromise: string; longerPromise: string;
  recordedEvents: string[];
}

const chapters = [
  ["start", "Create a venture", "Describe what you want to build", "A description, voice note or prototype becomes a business world you can review."],
  ["today", "Today", "Make the decision that matters", "Read business performance, delivery and funding priorities before planning your day."],
  ["market", "Market Intelligence", "See where your idea fits", "Look up public candidates, compare available facts and approve the evidence you want to discuss."],
  ["lab", "Product Lab", "Show evidence", "Capture a frame, inspect what is visible and save questions for the next product version."],
  ["inbox", "Inbox", "Talk to the people behind the business", "Customers, suppliers and mentors approach the same decision with different priorities."],
  ["boardroom", "Boardroom", "Pitch under pressure", "Speak or type into the meeting. A fictional investor can question the evidence you choose to share."],
  ["judging", "Mock judging", "Find what your pitch cannot answer yet", "Reviewers focus on execution, financial viability and technical evidence."],
  ["business", "Business", "Operate the company", "Make trade-offs about pricing, fulfillment and customer acquisition. Results come from the engine."],
  ["finance", "Business finances", "Follow the money", "Compare cash, recorded revenue and operating outflows over the simulated month."],
  ["bilt", "Bilt Life Context", "Protect your personal runway", "Review housing obligations privately and keep business cash separate from personal savings."],
  ["calendar", "Calendar", "Resolve the conflict before it costs you", "Reschedule a pitch or protect a commitment when two plans collide."],
  ["life", "Personal life", "Business decisions have personal costs", "Track savings, reserves and simulated energy as the company changes."],
  ["timeline", "Parallel lives", "Run the alternative", "Replay the same scenario with one delivery or spending choice changed."],
  ["debrief", "Debrief", "Follow the evidence to a better decision", "Trace causes, identify unresolved assumptions and choose your next experiment."],
  ["launch", "Launch plan", "Take the right next step", "Translate the debrief into validation tasks. Verified merchant supplies appear when staging Checkout is configured."],
] as const;

const duration = 7500;
const motion = "(prefers-reduced-motion: reduce)";
const subscribe = (update: () => void) => {
  const preference = window.matchMedia(motion);
  preference.addEventListener("change", update);
  return () => preference.removeEventListener("change", update);
};

export function LandingPreview({ snapshot }: { snapshot: PreviewSnapshot }) {
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [intent, setIntent] = useState<boolean | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [audio, setAudio] = useState(false);
  const [visible, setVisible] = useState(false);
  const reduced = useSyncExternalStore(subscribe, () => window.matchMedia(motion).matches, () => true);
  const frame = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [key, label, title, detail] = chapters[index];
  const playing = intent ?? !reduced;
  const running = playing && visible && !hovered && !focused;
  function select(next: number) {
    setIndex((next + chapters.length) % chapters.length);
    setElapsed(0);
  }

  useEffect(() => {
    if (!frame.current) return;
    const intersection = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 });
    intersection.observe(frame.current);
    return () => intersection.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setElapsed((value) => Math.min(duration, value + 100)), 100);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (elapsed < duration) return;
    const timer = window.setTimeout(() => {
      if (index === chapters.length - 1) setIntent(false);
      else select(index + 1);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [elapsed, index]);

  useEffect(() => {
    const list = strip.current;
    const active = list?.querySelector<HTMLButtonElement>("[aria-current]");
    if (list && active) {
      const item = active.getBoundingClientRect();
      const viewport = list.getBoundingClientRect();
      if (item.left < viewport.left || item.right > viewport.right) {
        list.scrollBy({ left: item.left - viewport.left - (viewport.width - item.width) / 2, behavior: reduced ? "instant" : "smooth" });
      }
    }
  }, [index, reduced]);

  useEffect(() => {
    if (!audio || !("speechSynthesis" in window)) return;
    const line = new SpeechSynthesisUtterance(detail);
    line.rate = 0.97;
    window.speechSynthesis.speak(line);
    return () => window.speechSynthesis.cancel();
  }, [audio, detail]);

  return <section aria-label="DAYZERO interactive application preview" aria-roledescription="carousel" ref={frame} className="preview-frame min-w-0"
    onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }} onPointerLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onKeyDown={(event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Home" || event.key === "End") {
        event.preventDefault();
        select(event.key === "Home" ? 0 : event.key === "End" ? chapters.length - 1 : index + (event.key === "ArrowLeft" ? -1 : 1));
      }
    }}>
    <div className="tour-top"><span><i /> DAYZERO PREVIEW</span><span>{String(index + 1).padStart(2, "0")} / {chapters.length}</span></div>
    <div className="tour-stage" onTouchStart={(event) => { const finger = event.touches[0]; touch.current = { x: finger.clientX, y: finger.clientY }; setHovered(true); }}
      onTouchEnd={(event) => {
        const finger = event.changedTouches[0];
        const origin = touch.current;
        touch.current = null;
        setHovered(false);
        if (!origin || !finger) return;
        const dx = finger.clientX - origin.x;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(finger.clientY - origin.y) * 1.2) select(index + (dx < 0 ? 1 : -1));
      }} onTouchCancel={() => { touch.current = null; setHovered(false); }}>
      <div key={key} className="tour-slide" aria-label={label} aria-roledescription="slide">
        <div className="tour-window">
          <div className="tour-window-bar"><span className="tour-dots" aria-hidden="true"><i /><i /><i /></span><span>{label}</span><span>{key === "market" || key === "bilt" || key === "launch" ? "Feature preview" : "Simulation preview"}</span></div>
          <Miniature scene={key} s={snapshot} />
        </div>
        <div className="tour-copy"><h2>{title}</h2><p>{detail}</p></div>
      </div>
    </div>
    <div className="tour-progress" role="progressbar" aria-label="Preview progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor((index + elapsed / duration) / chapters.length * 100)}>
      <span style={{ width: ((index + elapsed / duration) / chapters.length * 100) + "%" }} />
    </div>
    <div className="tour-controls">
      <button type="button" aria-label="Previous slide" onClick={() => select(index - 1)}><ChevronLeft size={17} /></button>
      <button type="button" aria-label="Next slide" onClick={() => select(index + 1)}><ChevronRight size={17} /></button>
      <button type="button" onClick={(event) => {
        if (!playing && index === chapters.length - 1 && elapsed >= duration) select(0);
        setIntent(!playing);
        if (event.detail > 0) { setHovered(false); event.currentTarget.blur(); }
      }}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? "Pause preview" : "Play preview"}</button>
      <button type="button" aria-label="Replay preview" onClick={(event) => { select(0); setIntent(true); if (event.detail > 0) { setHovered(false); event.currentTarget.blur(); } }}><RotateCcw size={15} /></button>
      <button type="button" aria-pressed={audio} onClick={() => setAudio(!audio)}>{audio ? <Volume2 size={15} /> : <VolumeX size={15} />}{audio ? "Sound on" : "Sound off"}</button>
    </div>
    <div ref={strip} className="tour-chapters" aria-label="Preview chapters">{chapters.map(([id, name], i) =>
      <button key={id} type="button" aria-current={i === index ? "step" : undefined} onClick={() => select(i)}>{name}</button>
    )}</div>
  </section>;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <div className="tour-panel"><span className="tour-tag">{title}</span>{children}</div>;
}

function Rows({ entries }: { entries: [string, string][] }) {
  return <dl className="tour-rows">{entries.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

function Chart({ series, label }: { series: number[][]; label: string }) {
  const values = series.flat();
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return <svg className="tour-chart" role="img" aria-label={label} viewBox="0 0 270 90" preserveAspectRatio="none">
    <path className="tour-grid" d="M0 20H270M0 45H270M0 70H270" />
    {series.map((points, i) => <polyline key={i} className={"tour-chart-line tour-chart-line-" + i} vectorEffect="non-scaling-stroke" pathLength={100} points={points.map((value, j) => (j * 270 / Math.max(1, points.length - 1)) + "," + (80 - (value - min) / range * 63)).join(" ")} />)}
  </svg>;
}

function Portrait({ asset, label, speaking }: { asset: string; label: string; speaking?: boolean }) {
  return <div className={"tour-portrait" + (speaking ? " tour-speaking" : "")}>
    <Image src={"/portraits/" + asset + ".webp"} alt="" fill unoptimized sizes="(max-width: 600px) 25vw, 150px" className="object-cover object-[center_36%]" />
    <span>{label}</span>
  </div>;
}

function Miniature({ scene, s }: { scene: (typeof chapters)[number][0]; s: PreviewSnapshot }) {
  switch (scene) {
    case "start": return <div className="tour-content tour-split"><Panel title="Your idea"><div className="tour-input">What do people need that they can’t get today?<i /></div><p className="tour-chip">Voice or prototype</p></Panel><Panel title="World draft"><Rows entries={[["Target customer", "Review"], ["Revenue mechanism", "Review"], ["Operating assumptions", "Review"]]} /></Panel></div>;
    case "today": return <div className="tour-content tour-split"><Panel title="Company briefing"><Rows entries={[["Business cash", s.cash], ["Net revenue", s.revenue], ["Orders", s.orders]]} /></Panel><Panel title="Attention"><Rows entries={[["Delivery promise", "Review"], ["Customer evidence", "Test"], ["Next investor pitch", "Prepare"]]} /></Panel></div>;
    case "market": return <div className="tour-content tour-split"><Panel title="Public discovery"><div className="tour-input">Search your market<i /></div><Rows entries={[["Candidate profiles", "Compare"], ["Record source", "View citation"]]} /></Panel><Panel title="Comparison fields"><Rows entries={[["Customer and offer", "Review"], ["Published pricing", "When disclosed"], ["Evidence snapshot", "Approve"]]} /></Panel></div>;
    case "lab": return <div className="tour-content tour-split"><div className="tour-camera"><div className="tour-scan"><i /><b /><i /></div><span>Prototype frame</span></div><Panel title="Review image analysis"><Rows entries={[["Visible details", "Observed"], ["Founder claim", "Unverified"], ["Next test", "Save"]]} /></Panel></div>;
    case "inbox": return <div className="tour-content"><div className="tour-people"><Portrait asset="customer" label="Customer" /><Portrait asset="supplier" label="Supplier" /><Portrait asset="finance" label="Mentor" /></div><div className="tour-caption">Demand questions · Terms and delivery · Business trade-offs</div></div>;
    case "boardroom": return <div className="tour-content"><div className="tour-people"><div className="tour-camera tour-self"><Camera size={22} /><span>Founder preview</span></div><Portrait asset="venture" label="Investor speaking" speaking /><Portrait asset="technical" label="Technical investor" /></div><div className="tour-caption"><Captions size={16} /> What evidence would change your forecast? <Mic size={15} /><Monitor size={15} /></div></div>;
    case "judging": return <div className="tour-content tour-split"><div className="tour-people tour-two"><Portrait asset="product" label="Product judge" speaking /><Portrait asset="finance" label="Finance judge" /></div><Panel title="Assessment"><Rows entries={[["Feasibility", "Ask for test data"], ["Market evidence", "Check the source"], ["Execution", "Review the record"]]} /></Panel></div>;
    case "business": return <div className="tour-content tour-split"><Panel title="Operating decisions"><Rows entries={[["Acquisition", "Adjust spend"], ["Pricing", "Review"], ["Delivery", "Set promise"]]} /></Panel><Panel title="Recorded operations"><Rows entries={[["Orders", s.orders], ["Shipped", s.shipped], ["Ownership", s.ownership]]} /></Panel></div>;
    case "finance": return <div className="tour-content"><div className="tour-chart-legend"><b>Cash {s.cash}</b><span>Revenue {s.revenue}</span><span>Expenses {s.expenses}</span></div><Chart series={[s.cashSeries, s.revenueSeries, s.expenseSeries]} label="Engine replay cash, cumulative revenue and expenses" /></div>;
    case "bilt": return <div className="tour-content tour-split"><Panel title="Business ledger"><Rows entries={[["Cash", s.cash], ["Tracked expenses", s.expenses]]} /></Panel><Panel title="Personal runway example"><Rows entries={[["Personal savings", s.savings], ["Housing / month", s.rent], ["Personal runway", s.runway]]} /></Panel></div>;
    case "calendar": return <div className="tour-content tour-split"><Panel title="Calendar conflict"><div className="tour-block">Investor meeting</div><div className="tour-block tour-conflict">Work commitment</div></Panel><Panel title="Choose your next move"><Rows entries={[["Pitch", "Reschedule"], ["Work", "Protect time"], ["After the change", "Review conflicts"]]} /></Panel></div>;
    case "life": return <div className="tour-content tour-split"><Panel title="Personal ledger"><Rows entries={[["Savings", s.savings], ["Protected reserve", s.reserve], ["Housing / month", s.rent]]} /></Panel><Panel title="Founder energy"><div className="tour-figure">{s.energy}<span> / 100</span></div><p className="tour-muted">Simulated energy</p></Panel></div>;
    case "timeline": return <div className="tour-content tour-split"><Panel title="Delivery experiment"><Rows entries={[["14-day promise", s.shorterPromise], ["24-day promise", s.longerPromise]]} /></Panel><Panel title="Marketing spend experiment"><Chart series={[s.cashSeries, s.alternateCashSeries]} label="Business cash with and without the marketing decision" /><div className="tour-chart-legend"><b>{s.standardCash}</b><span>{s.alternateCash}</span></div></Panel></div>;
    case "debrief": return <div className="tour-content tour-split"><Panel title="Evidence trail"><ol className="tour-evidence">{s.recordedEvents.map((event) => <li key={event}>{event}</li>)}</ol></Panel><Panel title="Next experiment"><Rows entries={[["Delivery", "Test a different promise"], ["Customer demand", "Run real interviews"], ["Alternative", "Compare outcomes"]]} /></Panel></div>;
    case "launch": return <div className="tour-content tour-split"><Panel title="Launch checklist"><Rows entries={[["Interview customers", "Plan"], ["Verify supplier quotes", "Plan"], ["Confirm costs", "Plan"]]} /></Panel><Panel title="Checkout availability"><div className="tour-input">Approved merchant catalog required</div><p className="tour-muted">Staging Checkout preview</p></Panel></div>;
  }
}
