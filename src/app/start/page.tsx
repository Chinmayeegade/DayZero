"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Loader2, Mic, MicOff, Plus, Search, Trash2 } from "lucide-react";
import { useSpeech } from "@/components/conversation";
import { MediaPreview } from "@/components/media-preview";
import { dollars, fmt } from "@/engine/money";
import { defaultBusiness, defaultFounder, nextMonday } from "@/engine/scenarios";
import { hhmm, hm } from "@/engine/time";
import type { BusinessConfig, CompetitorSeed, Fact, FounderProfile, PersonalSeed, ResearchBundle, SimConfig } from "@/engine/types";
import { localVenture, mechanicsFor, ventureSchema, type Venture } from "@/engine/venture";
import { useSim } from "@/lib/store";
import { Button, Card, cn, Field, inputCls, ProvenanceTag, textareaCls } from "@/components/ui";

type Step = "idea" | "business" | "money" | "life" | "people" | "research" | "review";
const STEPS: { k: Step; q: string }[] = [
  { k: "idea", q: "Tell me what you want to build." },
  { k: "business", q: "Let’s get the details right." },
  { k: "money", q: "Let's talk money — yours and the business's." },
  { k: "life", q: "What does an ordinary week look like for you right now?" },
  { k: "people", q: "Who's in your life this month?" },
  { k: "research", q: "Want me to look at the real market first?" },
  { k: "review", q: "Here's the world I'll build. Anything to change?" },
];

const $in = (c: number) => (c / 100).toString();
const toC = (v: string) => dollars(Math.max(0, parseFloat(v || "0") || 0));
const timeOpts = Array.from({ length: 48 }, (_, i) => i * 30);

export default function Start() {
  const router = useRouter();
  const { start, status } = useSim();
  const [step, setStep] = useState(0);
  const [biz, setBiz] = useState<BusinessConfig>(defaultBusiness("freelance"));
  const arch = biz.archetype;
  const [idea, setIdea] = useState("");
  const [answers, setAnswers] = useState("");
  const [url, setUrl] = useState("");
  const [document, setDocument] = useState<{ name: string; text: string }>();
  const [pdf, setPdf] = useState<{ name: string; dataUrl: string }>();
  const [evidenceError, setEvidenceError] = useState("");
  const [image, setImage] = useState<string>();
  const [showMedia, setShowMedia] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [mode, setMode] = useState<"offline" | "llm">("offline");
  const [draftNotice, setDraftNotice] = useState("");
  const speech = useSpeech((spoken) => setIdea((current) => (current + " " + spoken).trim().slice(0, 8000)), true);
  const [f, setF] = useState<FounderProfile>(defaultFounder({ name: "" }));
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [research, setResearch] = useState<ResearchBundle | null>(null);
  const [rState, setRState] = useState<"idle" | "loading" | "error" | "unavailable">("idle");
  const [rMsg, setRMsg] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [step]);

  const touch = (k: string) => setTouched((t) => new Set(t).add(k));
  const B = <K extends keyof BusinessConfig>(k: K, v: BusinessConfig[K]) => { setBiz((b) => ({ ...b, [k]: v })); touch(`b.${String(k)}`); };
  const F = <K extends keyof FounderProfile>(k: K, v: FounderProfile[K]) => { setF((x) => ({ ...x, [k]: v })); touch(`f.${String(k)}`); };

  const applyVenture = (venture: Venture) => {
    const nextArch = mechanicsFor[venture.revenue];
    setBiz((previous) => {
      const generated: BusinessConfig = {
        ...previous, venture, archetype: nextArch, name: venture.name, idea: idea.trim(), product: venture.product,
        industry: venture.industry, targetCustomer: venture.targetCustomer, model: { stock: "Sale of goods", recurring: "Monthly recurring revenue", service: "Paid service", project: "Project contract" }[venture.revenue],
        priceCents: venture.priceCents, unitCostCents: venture.unitCostCents, variableCostCents: venture.variableCostCents,
        fixedMonthlyCents: venture.fixedMonthlyCents, initialCapital: venture.initialCapital,
        wantsInvestment: venture.modules.includes("financing") || venture.stakeholders.some((person) => person.role === "investor"),
        competitors: [...previous.competitors.filter((c) => c.provenance !== "synthetic"), ...venture.competitors.map((c) => ({ ...c, provenance: "synthetic" as const }))],
      };
      const keep = <K extends keyof BusinessConfig>(key: K) => { if (touched.has("b." + key)) generated[key] = previous[key]; };
      (Object.keys(generated) as (keyof BusinessConfig)[]).forEach(keep);
      return generated;
    });
  };

  const generate = async (refine = false) => {
    if (idea.trim().length < 3 || generating) return;
    setGenerating(true);
    speech.stop();
    let venture: Venture | undefined;
    let generatedMode: "offline" | "llm" = "offline";
    let notice = "The AI service was unavailable. You can edit the offline draft below.";
    try {
      const response = await fetch("/api/venture", {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(48_000),
        body: JSON.stringify({ idea, answers: refine ? answers : undefined, image, pdf: pdf?.dataUrl, evidenceNotes: [url, document?.text].filter(Boolean).join("\n").slice(0, 4000) }),
      });
      if (response.ok) {
        const result = await response.json();
        venture = ventureSchema.parse(result.venture);
        generatedMode = result.mode === "llm" ? "llm" : "offline";
        if (result.reason === "not_configured") notice = "AI generation is disabled here. Review the offline draft below.";
        if (result.reason === "provider_error") notice = "AI did not return a usable world. Review the offline draft below.";
        if (result.reason === "provider_rate_limit") notice = "The AI provider reached its usage limit. Review the offline draft below.";
        if (result.reason === "provider_timeout" || result.reason === "provider_guard_unavailable") notice = "AI world generation is temporarily unavailable. Review the offline draft below.";
      } else if (response.status === 429) {
        notice = "The AI usage limit was reached. Review the offline draft below.";
      }
    } catch { /* Continue with a labeled local draft. */ }
    applyVenture(venture ?? localVenture([idea, refine ? answers : ""].join(" ")));
    setMode(generatedMode);
    setDraftNotice(generatedMode === "offline" ? notice : "");
    if (!refine) setStep(1);
    setGenerating(false);
  };

  const runResearch = async (anonymous = false) => {
    setRState("loading");
    try {
      const r = await fetch("/api/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idea: (biz.idea || biz.product || biz.name).slice(0, 500), product: biz.product.slice(0, 200), market: biz.market.slice(0, 100), anonymous }) });
      const j = await r.json();
      if (r.status === 503) { setRState("unavailable"); setRMsg(j.message); return; }
      if (!r.ok) { setRState("error"); setRMsg(j.message ?? "Research failed."); return; }
      const bundle: ResearchBundle = { query: j.query, retrievedAt: j.retrievedAt, sources: j.sources, notes: j.notes, provider: "string", competitors: (j.competitors as { name: string; priceCents: number; positioning: string; sourceUrl: string }[]).map((c) => ({ ...c, provenance: "sourced" as const, retrievedAt: j.retrievedAt })) };
      setResearch(bundle);
      if (bundle.competitors.length) setBiz((b) => ({ ...b, competitors: [...bundle.competitors, ...b.competitors.filter((c) => c.provenance !== "sourced")] }));
      setRMsg(j.extraction === "unavailable" ? "String returned sources. AI extraction was unavailable, so prices need your review." : "");
      setRState("idle");
    } catch {
      setRState("error");
      setRMsg("Network error. Nothing was invented — continue with your own assumptions.");
    }
  };

  const assumptions = useMemo(() => {
    const a: Record<string, Fact> = {};
    const p = (k: string): Fact["provenance"] => (touched.has(k) ? "user" : "assumption");
    a.price = { value: fmt(biz.priceCents), provenance: p("b.priceCents") };
    if (arch !== "tech") a.unitCost = { value: fmt(biz.unitCostCents), provenance: p("b.unitCostCents"), note: "Simulated supplier quotes are fictional." };
    a.capital = { value: fmt(biz.initialCapital), provenance: p("b.initialCapital") };
    a.savings = { value: fmt(f.savings), provenance: p("f.savings") };
    a.income = { value: `${fmt(f.monthlyIncome)}/mo`, provenance: p("f.monthlyIncome") };
    a.rent = { value: `${fmt(f.rent)}/mo`, provenance: p("f.rent") };
    a.living = { value: `${fmt(f.monthlyLiving)}/mo`, provenance: p("f.monthlyLiving") };
    a.competitors = { value: biz.competitors.length ? biz.competitors.map((c) => c.name).join(", ") : "none listed", provenance: biz.competitors.some((c) => c.provenance === "sourced") ? "sourced" : biz.competitors.length ? "user" : "assumption" };
    a.stakeholders = { value: biz.venture?.stakeholders.filter((p) => p.role !== "investor" || biz.wantsInvestment).map((p) => p.title).join(", ") ?? "Fictional participants", provenance: "synthetic", note: "All simulated people are fictional." };
    return a;
  }, [biz, f, touched, arch]);

  const begin = () => {
    const cfg: SimConfig = {
      id: `sim-${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
      seed: Math.floor(Math.random() * 1e9),
      startDate: nextMonday(),
      founder: { ...f, name: f.name.trim() || "You" },
      business: { ...biz, archetype: arch, name: biz.name.trim() || "My venture", product: biz.product || biz.name || "Product" },
      assumptions,
      research,
      demo: null,
      openingImage: image,
    };
    start(cfg);
    router.push("/sim");
  };

  const cur = STEPS[step].k;
  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));

  return (
    <main className="flex-1 paper-grain">
      <div className="max-w-3xl mx-auto px-5 py-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="font-serif text-2xl">DAYZERO</Link>
          <div className="text-xs text-muted tabular">{step + 1} / {STEPS.length}</div>
        </div>
        <p className="text-sm text-muted mt-10">Skip anything you don&apos;t want to share — typical values are pre-filled and labeled as assumptions. Fictional answers are fine.</p>

        <div className="mt-8 space-y-8">
          {STEPS.slice(0, step + 1).map((s, i) => (
            <div key={s.k} className={cn("rise", i < step && "opacity-60")}>
              <div className="flex items-start gap-3 mb-3">
                <span className="mt-1.5 size-2 rounded-full bg-accent shrink-0" />
                <h2 className="font-serif text-[28px] leading-tight">{s.q}</h2>
              </div>
              {i < step && <button className="text-xs text-muted hover:text-ink ml-5" onClick={() => setStep(i)}>Edit</button>}
            </div>
          ))}
        </div>

        <Card className="mt-6 p-5 sm:p-6 rise">
          {cur === "idea" && (
            <div className="space-y-4">
              <Field label="Your idea"><textarea className={textareaCls + " min-h-44 text-base"} maxLength={8000} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Imagine someone walks in, visits your site, or calls for the first time. What do they need? What do you make or do for them?" /></Field>
              <div className="flex flex-wrap gap-2">
                <Button onClick={speech.listening ? speech.stop : speech.start}>{speech.listening ? <MicOff size={16} /> : <Mic size={16} />} {speech.listening ? "Stop dictation" : "Dictate idea"}</Button>
                <Button onClick={() => setShowMedia(!showMedia)}>{showMedia ? "Hide camera and uploads" : "Show a photo or prototype"}</Button>
              </div>
              {(speech.error || speech.interim) && <p role="status" className="text-sm text-muted">{speech.error || speech.interim}</p>}
              {showMedia && <MediaPreview label="Prototype preview" screen frame={image} onFrame={setImage} />}
              {image && <div className="flex items-center gap-2 text-sm">Image attached <Button size="sm" onClick={() => setImage(undefined)}>Remove image</Button></div>}
              <Field label="Website or prototype link (optional)"><input className={inputCls} type="url" maxLength={300} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>
              <label className="block text-sm">Attach a plain-text brief or deck notes <input className="mt-1 block max-w-full text-xs" type="file" accept=".txt,.md,.csv,text/plain" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 500_000) { setEvidenceError("Choose a text file under 500 KB."); return; }
                try { setDocument({ name: file.name, text: (await file.text()).slice(0, 3500) }); setEvidenceError(""); }
                catch { setEvidenceError("The text file could not be opened."); }
              }} /></label>
              {document && <div className="flex items-center gap-2 text-sm">{document.name} <Button size="sm" onClick={() => setDocument(undefined)}>Remove document</Button></div>}
              <label className="block text-sm">Attach a PDF pitch deck (2 MB max) <input className="mt-1 block max-w-full text-xs" type="file" accept=".pdf,application/pdf" onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 2_000_000) { setEvidenceError("Choose a PDF under 2 MB."); return; }
                const reader = new FileReader();
                reader.onload = () => {
                  const dataUrl = String(reader.result).replace(/^data:[^;]*;/, "data:application/pdf;");
                  if (!dataUrl.startsWith("data:application/pdf;base64,JVBERi0")) { setEvidenceError("Choose a valid PDF."); return; }
                  setPdf({ name: file.name, dataUrl });
                  setEvidenceError("");
                };
                reader.onerror = () => setEvidenceError("This PDF could not be opened.");
                reader.readAsDataURL(file);
              }} /></label>
              {pdf && <div className="flex items-center gap-2 text-sm">{pdf.name} <Button size="sm" onClick={() => setPdf(undefined)}>Remove PDF</Button></div>}
              {evidenceError && <p role="status" className="text-sm text-bad">{evidenceError}</p>}
              <p className="text-xs text-muted">With AI enabled, the idea and selected evidence are sent to the configured model. Use fictional information or materials you can share.</p>
            </div>
          )}

          {cur === "business" && (
            <div className="grid gap-4">
              {biz.venture && <div className="space-y-3 rounded-lg border border-line bg-paper-2/70 p-4">
                <p className="text-xs font-medium text-muted">{mode === "llm" ? "AI draft" : "Offline draft"} · Review the assumptions below</p>
                {draftNotice && <p role="status" className="text-sm text-muted">{draftNotice}</p>}
                <ul className="list-disc space-y-1 pl-5 text-sm">{biz.venture.questions.map((question, index) => <li key={index}>{question}</li>)}</ul>
                <Field label="Answer or correct the draft (optional)"><textarea className={textareaCls} rows={3} maxLength={4000} value={answers} onChange={(e) => setAnswers(e.target.value)} /></Field>
                <Button disabled={!answers.trim() || generating} onClick={() => void generate(true)}>{generating ? "Updating world…" : "Use my answers"}</Button>
              </div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Business name"><input className={inputCls} value={biz.name} onChange={(e) => B("name", e.target.value)} placeholder="Your working name" /></Field>
                <Field label="Product or service"><input className={inputCls} value={biz.product} onChange={(e) => B("product", e.target.value)} placeholder="What do you sell or provide?" /></Field>
              </div>
              <Field label="The idea, in a sentence or two"><textarea className={textareaCls} rows={3} value={biz.idea} onChange={(e) => B("idea", e.target.value)} placeholder="What it is, who it's for, why now." /></Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Target customer"><input className={inputCls} value={biz.targetCustomer} onChange={(e) => B("targetCustomer", e.target.value)} placeholder="Who pays?" /></Field>
                <Field label="Industry"><input className={inputCls} value={biz.industry} onChange={(e) => B("industry", e.target.value)} /></Field>
                <Field label="Geographic market"><input className={inputCls} value={biz.market} onChange={(e) => B("market", e.target.value)} /></Field>
                <Field label="Business model"><input className={inputCls} value={biz.model} onChange={(e) => B("model", e.target.value)} /></Field>
                <Field label="Stage">
                  <select className={inputCls} value={biz.stage} onChange={(e) => B("stage", e.target.value as BusinessConfig["stage"])}>
                    <option value="idea">Just an idea</option><option value="prototype">Prototype</option><option value="mvp">Working MVP</option><option value="launched">Already selling</option>
                  </select>
                </Field>
                <Field label="Cofounders or team (optional)"><input className={inputCls} value={biz.cofounders.join(", ")} onChange={(e) => B("cofounders", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} placeholder="Names, comma-separated" /></Field>
              </div>
              <Field label="Equipment & resources you already have"><input className={inputCls} value={biz.equipment.join(", ")} onChange={(e) => B("equipment", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} placeholder="Laptop, 3 prototypes, a camera…" /></Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Goal for the next 30 days"><input className={inputCls} value={biz.goalShort} onChange={(e) => B("goalShort", e.target.value)} /></Field>
                <Field label="Long-term goal"><input className={inputCls} value={biz.goalLong} onChange={(e) => B("goalLong", e.target.value)} /></Field>
              </div>
              <CompetitorEditor list={biz.competitors} onChange={(c) => B("competitors", c)} />
            </div>
          )}

          {cur === "money" && (
            <div className="grid gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label={arch === "tech" ? "Price per month" : arch === "freelance" ? "Price per project" : "Price per sale"} hint={<Prov k="b.priceCents" t={touched} />}><Money v={biz.priceCents} on={(c) => B("priceCents", Math.max(100, c))} /></Field>
                {arch !== "tech" && arch !== "freelance" && <Field label="Unit cost (your estimate)" hint={<Prov k="b.unitCostCents" t={touched} />}><Money v={biz.unitCostCents} on={(c) => B("unitCostCents", c)} /></Field>}
                <Field label="Starting capital for the business" hint="Moved from savings on Day 1"><Money v={biz.initialCapital} on={(c) => B("initialCapital", c)} /></Field>
                <Field label="Monthly business overhead"><Money v={biz.fixedMonthlyCents} on={(c) => B("fixedMonthlyCents", c)} /></Field>
                <Field label={arch === "tech" ? "Cost per active subscriber per day" : "Delivery cost per sale"}><Money v={biz.variableCostCents} on={(c) => B("variableCostCents", c)} /></Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label="Personal savings" hint={<Prov k="f.savings" t={touched} />}><Money v={f.savings} on={(c) => F("savings", c)} /></Field>
                <Field label="Monthly take-home income" hint={<Prov k="f.monthlyIncome" t={touched} />}><Money v={f.monthlyIncome} on={(c) => F("monthlyIncome", c)} /></Field>
                <Field label="Emergency reserve to protect"><Money v={f.emergencyReserve} on={(c) => F("emergencyReserve", c)} /></Field>
                <Field label="Rent or mortgage / month" hint={<Prov k="f.rent" t={touched} />}><Money v={f.rent} on={(c) => F("rent", c)} /></Field>
                <Field label="Rent due (day of month)"><input type="number" min={1} max={28} className={inputCls} value={f.rentDueDom} onChange={(e) => F("rentDueDom", Math.min(28, Math.max(1, parseInt(e.target.value) || 1)))} /></Field>
                <Field label="Other living costs / month"><Money v={f.monthlyLiving} on={(c) => F("monthlyLiving", c)} /></Field>
                <Field label="Debt payments / month"><Money v={f.monthlyDebt} on={(c) => F("monthlyDebt", c)} /></Field>
                <Field label="Risk tolerance">
                  <select className={inputCls} value={f.risk} onChange={(e) => F("risk", e.target.value as FounderProfile["risk"])}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
                </Field>
                <Field label="Want outside investment?">
                  <select className={inputCls} value={biz.wantsInvestment ? "y" : "n"} onChange={(e) => B("wantsInvestment", e.target.value === "y")}><option value="y">Open to it</option><option value="n">Prefer to bootstrap</option></select>
                </Field>
              </div>
              {biz.initialCapital > f.savings && <p className="text-sm text-bad">Starting capital is more than your savings.</p>}
              <p className="text-xs text-muted">If you&apos;re a Bilt member, you can later import real rent and spending context in <em>Bilt Life Context</em> — optional, read-only, and reviewable.</p>
            </div>
          )}

          {cur === "life" && (
            <div className="grid gap-4">
              {biz.venture && <p className="text-sm text-ink-2">Set time aside for {biz.venture.activities.ops.toLowerCase()}. What hours already belong to work, class, or people who depend on you?</p>}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label="Your name (or a fictional one)"><input className={inputCls} value={f.name} onChange={(e) => F("name", e.target.value)} placeholder="You" /></Field>
                <Field label="Right now you are…">
                  <select className={inputCls} value={f.employment} onChange={(e) => F("employment", e.target.value as FounderProfile["employment"])}>
                    <option value="full_time">Employed full-time</option><option value="part_time">Employed part-time</option><option value="student">A student</option><option value="self_employed">Self-employed</option><option value="unemployed">Between jobs</option>
                  </select>
                </Field>
                <Field label="Job / program"><input className={inputCls} value={f.jobTitle ?? ""} onChange={(e) => F("jobTitle", e.target.value)} /></Field>
              </div>
              {f.employment !== "unemployed" && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <Field label="Work starts"><TimeSel v={f.jobStart} on={(v) => F("jobStart", v)} /></Field>
                  <Field label="Work ends"><TimeSel v={f.jobEnd} on={(v) => F("jobEnd", v)} /></Field>
                  <Field label="Commute (min, one way)"><input type="number" min={0} max={180} className={inputCls} value={f.commuteMin} onChange={(e) => F("commuteMin", Math.max(0, parseInt(e.target.value) || 0))} /></Field>
                  <Field label="Work days"><DayPicker v={f.jobDays} on={(v) => F("jobDays", v)} /></Field>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <Field label="Usually wake"><TimeSel v={f.wake} on={(v) => F("wake", v)} /></Field>
                <Field label="Usually sleep"><TimeSel v={f.bedtime} on={(v) => F("bedtime", v)} late /></Field>
                <Field label="Exercise days"><DayPicker v={f.exerciseDays} on={(v) => F("exerciseDays", v)} /></Field>
                <Field label="Protect evenings?"><select className={inputCls} value={f.protectEvenings ? "y" : "n"} onChange={(e) => F("protectEvenings", e.target.value === "y")}><option value="n">Flexible</option><option value="y">Stop by 8:30 PM</option></select></Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Hobbies"><input className={inputCls} value={f.hobbies.join(", ")} onChange={(e) => F("hobbies", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} /></Field>
                <Field label="Household responsibilities"><input className={inputCls} value={f.household.join(", ")} onChange={(e) => F("household", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} /></Field>
              </div>
              <Field label="Non-negotiables (optional)"><input className={inputCls} value={f.nonNegotiables.join(", ")} onChange={(e) => F("nonNegotiables", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} placeholder="e.g. Sunday dinner with family" /></Field>
            </div>
          )}

          {cur === "people" && <PeopleEditor list={f.relationships} onChange={(r) => F("relationships", r)} />}

          {cur === "research" && (
            <div className="space-y-4">
              <p className="text-sm text-ink-2">I can search the public web with <strong>String</strong> for competitors, prices and common complaints, then use what I find (with sources) to configure your world. Web pages are treated as untrusted data.</p>
              <Button onClick={() => void runResearch(!!status?.stringPreview)} disabled={rState === "loading" || !(biz.idea || biz.product || biz.name)} variant="primary">{rState === "loading" ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} {status?.stringPreview ? "Try local String preview" : "Research my market"}</Button>
              {rState === "unavailable" && <p className="text-sm text-warn">{rMsg}</p>}
              {rState === "error" && <p className="text-sm text-bad">{rMsg}</p>}
              {rState === "idle" && rMsg && <p role="status" className="text-sm text-muted">{rMsg}</p>}
              {research && (
                <div className="space-y-3">
                  <div className="text-sm"><ProvenanceTag p="sourced" /> {research.sources.length} sources retrieved {new Date(research.retrievedAt).toLocaleString()}</div>
                  {research.competitors.map((c) => <div key={c.name} className="text-sm border-l-2 border-good pl-3">{c.name} — {fmt(c.priceCents)} <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="text-muted underline">source</a></div>)}
                  <ul className="text-sm text-ink-2 space-y-1">{research.notes.map((n) => <li key={n}>• {n}</li>)}</ul>
                  <details className="text-sm"><summary className="cursor-pointer text-muted">All sources</summary><ul className="mt-2 space-y-1">{research.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a></li>)}</ul></details>
                </div>
              )}
              <p className="text-xs text-muted">Skipping is fine — your world will use clearly labeled assumptions instead of sourced facts.</p>
            </div>
          )}

          {cur === "review" && (
            <div className="space-y-5">
              {biz.venture && <div className="space-y-2">
                <h3 className="font-serif text-2xl">{biz.name}</h3>
                <p className="text-sm">{biz.venture.summary}</p>
                <p className="text-sm text-muted">First milestone · {biz.venture.milestone.name}</p>
                <p className="text-sm text-muted">Operating activities · {Object.values(biz.venture.activities).join(" · ")}</p>
                <p className="text-sm text-muted">Founder work window · {biz.venture.workWindow}</p>
                {biz.venture.modules.length > 0 && <p className="text-sm text-muted">Operating assumptions · {biz.venture.modules.join(", ")}</p>}
                <p className="text-sm text-muted">{biz.venture.limitation}</p>
              </div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {Object.entries(assumptions).map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 py-1.5 border-b border-line/70 text-sm">
                    <span className="text-muted capitalize">{k.replace(/([A-Z])/g, " $1")}</span>
                    <span className="text-right flex items-center gap-2"><span className="truncate max-w-[180px]">{String(v.value)}</span><ProvenanceTag p={v.provenance} /></span>
                  </div>
                ))}
              </div>
              <div className="text-sm text-ink-2 leading-relaxed bg-paper-2/60 rounded-lg p-4">
                You&apos;ll live 30 days starting {new Date(`${nextMonday()}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}, waking at {hhmm(f.wake)} with {fmt(Math.max(0, f.savings - biz.initialCapital))} in savings and {fmt(Math.min(f.savings, biz.initialCapital))} in the business. {f.relationships.length} people in your life will make their own plans. The world won&apos;t wait for you.
              </div>
              <Button variant="primary" size="lg" onClick={begin}>Begin Day 1 <ArrowRight size={17} /></Button>
            </div>
          )}

          {cur !== "review" && (
            <div className="flex justify-end gap-2 mt-6">
              {step > 0 && <Button variant="quiet" onClick={() => setStep(step - 1)}>Back</Button>}
              <Button variant="primary" disabled={generating || (cur === "idea" && idea.trim().length < 3)} onClick={cur === "idea" ? () => void generate() : next}>{generating ? <><Loader2 size={16} className="animate-spin" /> Understanding your idea…</> : <>{cur === "idea" ? "Draft my world" : "Continue"} <ArrowRight size={16} /></>}</Button>
            </div>
          )}
        </Card>
        <div ref={bottom} className="h-10" />
      </div>
    </main>
  );
}

function Prov({ k, t }: { k: string; t: Set<string> }) {
  return <ProvenanceTag p={t.has(k) ? "user" : "assumption"} />;
}

function Money({ v, on }: { v: number; on: (c: number) => void }) {
  const [s, setS] = useState($in(v));
  const [prev, setPrev] = useState(v);
  if (prev !== v) { setPrev(v); setS($in(v)); }
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm">$</span>
      <input inputMode="decimal" className={cn(inputCls, "pl-6 tabular")} value={s} onChange={(e) => setS(e.target.value.replace(/[^\d.]/g, ""))} onBlur={() => on(toC(s))} />
    </div>
  );
}

function TimeSel({ v, on, late }: { v: number; on: (v: number) => void; late?: boolean }) {
  const opts = late ? [...timeOpts.filter((t) => t >= hm(20)), ...timeOpts.filter((t) => t <= hm(3)).map((t) => t + hm(24))] : timeOpts;
  return <select className={inputCls} value={v} onChange={(e) => on(parseInt(e.target.value))}>{opts.map((t) => <option key={t} value={t}>{hhmm(t)}</option>)}</select>;
}

function DayPicker({ v, on }: { v: number[]; on: (v: number[]) => void }) {
  const L = ["S", "M", "T", "W", "T", "F", "S"];
  return (
    <div className="flex gap-1">
      {L.map((l, i) => (
        <button key={i} type="button" onClick={() => on(v.includes(i) ? v.filter((x) => x !== i) : [...v, i].sort())} className={cn("size-8 rounded text-xs font-medium border", v.includes(i) ? "bg-ink text-paper border-ink" : "border-line text-muted")}>{l}</button>
      ))}
    </div>
  );
}

function CompetitorEditor({ list, onChange }: { list: CompetitorSeed[]; onChange: (l: CompetitorSeed[]) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  return (
    <div>
      <div className="text-[13px] font-medium mb-1.5">Competitors you know of</div>
      <div className="space-y-1.5 mb-2">
        {list.map((c, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{c.name} · {fmt(c.priceCents)}</span><ProvenanceTag p={c.provenance} />
            <button onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 size={14} className="text-muted" /></button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <input className={inputCls} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className={cn(inputCls, "w-28")} placeholder="Price $" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} />
        <Button type="button" onClick={() => { if (!name || !price) return; onChange([...list, { name, priceCents: toC(price), positioning: "", provenance: "user" }]); setName(""); setPrice(""); }}><Plus size={15} /></Button>
      </div>
    </div>
  );
}

function PeopleEditor({ list, onChange }: { list: PersonalSeed[]; onChange: (l: PersonalSeed[]) => void }) {
  const roles: PersonalSeed["role"][] = ["partner", "friend", "family", "roommate", "manager", "professor", "cofounder"];
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">These become fictional characters with their own plans, priorities and memories. Use made-up names if you prefer — please don&apos;t enter private details about real people.</p>
      {list.map((p, i) => (
        <div key={i} className="flex gap-2">
          <input className={inputCls} value={p.name} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <select className={cn(inputCls, "w-40")} value={p.role} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, role: e.target.value as PersonalSeed["role"] } : x)))}>{roles.map((r) => <option key={r} value={r}>{r}</option>)}</select>
          <Button variant="quiet" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 size={15} /></Button>
        </div>
      ))}
      {list.length < 6 && <Button variant="outline" size="sm" onClick={() => onChange([...list, { name: "Alex", role: "friend" }])}><Plus size={14} /> Add someone</Button>}
    </div>
  );
}
