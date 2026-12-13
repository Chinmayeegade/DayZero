"use client";

import { useState } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import { fmt } from "@/engine/money";
import type { ProductProfile } from "@/engine/types";
import { inspectProduct } from "@/lib/client";
import { MediaPreview } from "@/components/media-preview";
import { useSim } from "@/lib/store";
import { Button, Card, Field, inputCls, Pill, SectionTitle, textareaCls } from "@/components/ui";
import { useWorld } from "@/components/workspace";

type Draft = Omit<ProductProfile, "capturedAt">;
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 20);

export function LabView() {
  const { cfg, run, toast } = useWorld();
  const { status } = useSim();
  const [image, setImage] = useState<string | null>(null);
  const [source, setSource] = useState<"camera" | "screen" | "upload">("upload");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  const analyze = async () => {
    if (!image) return;
    setBusy(true);
    try {
      const profile = await inspectProduct({ image, notes, source, cfg, llm: !!status?.llm });
      if (status?.llm && profile.analyzer !== "vision_model") toast("Vision unavailable. You can review a manual record instead.", "bad");
      setDraft(profile);
    } catch { toast("This image could not be analyzed. Try another frame.", "bad"); }
    finally { setBusy(false); }
  };
  const demoEvidence = () => setDraft({
    source: "synthetic_demo", analyzer: "synthetic_demo",
    observed: ["Synthetic demo evidence — no real image was analyzed."],
    claims: cfg.demo === "consumer" ? ["Keeps drinks cold for 24 hours", "Leak-proof in a bag"] : ["Cuts time spent handing off work"],
    intendedUse: cfg.business.idea || cfg.business.product,
    design: [], specs: [], questions: cfg.demo === "consumer" ? ["What test supports the 24-hour claim?", "Show the lid seal and a leak test."] : ["Show the workflow from beginning to end and compare it with the current process."],
    limitations: ["This is a labeled synthetic profile for the guided demo."], unverified: cfg.demo === "consumer" ? ["24-hour temperature claim", "Leak-proof claim"] : ["Time saved per handoff"],
  });

  const save = async () => {
    if (!draft) return;
    const clean = Object.fromEntries(FIELDS.map((f) => [f.k, lines((draft[f.k] as string[]).join("\n"))]));
    const ok = await run({ type: "record_evidence", profile: { ...draft, ...clean, capturedAt: new Date().toISOString() } });
    if (ok) { setDraft(null); setImage(null); setNotes(""); }
  };

  return (
    <div>
      <SectionTitle eyebrow="Product Lab" title="Build, show, and test your product" />
      <p className="text-sm text-muted -mt-3 mb-5 max-w-2xl">Capture or upload your product (or a screenshot). DAYZERO records what is visible, what you claim, and what still needs proof — and investors, customers and judges respond to that evidence.</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="eyebrow mb-3">1 · Evidence</div>
          <MediaPreview screen frame={image} label="Product preview" onFrame={(d, src) => { setImage(d); setSource(src); setDraft(null); }} />
          {image && <p className="mt-2 text-xs text-muted">Frame ready for inspection.</p>}
          <Field label="What should people know? (your claims)" className="mt-4">
            <textarea className={textareaCls} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="One claim per line" />
          </Field>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="primary" disabled={!image || busy} onClick={analyze}>{busy ? <Loader2 size={15} className="animate-spin" /> : null}{status?.llm ? "Analyze image" : "Describe manually"}</Button>
            {cfg.demo && <Button variant="quiet" onClick={demoEvidence}>Use labeled demo evidence</Button>}
          </div>
          {!status?.llm && <p className="text-xs text-muted mt-2">No AI vision configured — you&apos;ll describe what the image shows yourself. Nothing is presented as automated verification.</p>}
        </Card>
        <Card className="p-5">
          <div className="eyebrow mb-3">2 · Inspection profile</div>
          {draft ? <ProfileEditor draft={draft} setDraft={setDraft} onSave={save} /> : <p className="text-sm text-muted">Add an image (or demo evidence) and analyze it to build a profile you can review before saving.</p>}
        </Card>
      </div>
      <ProductEvolution />
      <Versions />
    </div>
  );
}

const FIELDS: { k: keyof Draft; label: string }[] = [
  { k: "observed", label: "Observed (visible)" }, { k: "claims", label: "Your claims" }, { k: "design", label: "Design features" }, { k: "specs", label: "Specs" },
  { k: "questions", label: "Questions others will ask" }, { k: "limitations", label: "What the image can't establish" }, { k: "unverified", label: "Unverified — needs evidence" },
];

function ProfileEditor({ draft, setDraft, onSave }: { draft: Draft; setDraft: (d: Draft) => void; onSave: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex gap-2"><Pill tone={draft.analyzer === "vision_model" ? "accent" : "neutral"}>{draft.analyzer === "vision_model" ? "AI visual description" : draft.analyzer === "manual" ? "Manual description" : "Synthetic demo"}</Pill><Pill>{draft.source}</Pill></div>
      <Field label="Intended use"><input className={inputCls} value={draft.intendedUse} onChange={(e) => setDraft({ ...draft, intendedUse: e.target.value })} /></Field>
      {FIELDS.map((f) => (
        <Field key={f.k} label={f.label}>
          <textarea className={textareaCls} rows={Math.max(2, Math.min(5, (draft[f.k] as string[]).length + 1))} value={(draft[f.k] as string[]).join("\n")} onChange={(e) => setDraft({ ...draft, [f.k]: e.target.value.split("\n").slice(0, 20) })} />
        </Field>
      ))}
      <Button variant="primary" onClick={onSave}>Save as new product version</Button>
      <p className="text-xs text-muted">Saved evidence becomes part of what stakeholders know. Visual descriptions never verify materials, durability or safety.</p>
    </div>
  );
}

function ProductEvolution() {
  const { state, cfg, run } = useWorld();
  const [positioning, setPositioning] = useState("");
  const [packaging, setPackaging] = useState("");
  const [feature, setFeature] = useState("");
  const [hours, setHours] = useState(12);
  const [note, setNote] = useState("");
  const tech = cfg.business.archetype === "tech";
  return (
    <Card className="p-5 mt-6">
      <div className="eyebrow mb-3">Evolve the product</div>
      <form className="grid grid-cols-1 md:grid-cols-2 gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run({ type: "update_product", positioning: positioning || undefined, packaging: packaging || undefined, addFeature: tech && feature ? { name: feature, hours } : undefined, note: note || "Product update" });
        if (ok) { setPositioning(""); setPackaging(""); setFeature(""); setNote(""); }
      }}>
        <Field label="Positioning"><input className={inputCls} value={positioning} onChange={(e) => setPositioning(e.target.value)} placeholder="Who it's for and why it wins" /></Field>
        {tech ? (
          <div className="grid grid-cols-[1fr_90px] gap-2"><Field label="New feature"><input className={inputCls} value={feature} onChange={(e) => setFeature(e.target.value)} /></Field><Field label="Hours"><input type="number" min={1} max={120} className={inputCls} value={hours} onChange={(e) => setHours(parseInt(e.target.value) || 1)} /></Field></div>
        ) : <Field label="Packaging"><input className={inputCls} value={packaging} onChange={(e) => setPackaging(e.target.value)} /></Field>}
        <Field label="Why (shown in version history)" className="md:col-span-2"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Customers asked for…" /></Field>
        <div className="md:col-span-2"><Button type="submit" disabled={!positioning && !packaging && !feature}>Create version {state.product.versions.length + 1}</Button></div>
      </form>
    </Card>
  );
}

function Versions() {
  const { state } = useWorld();
  const versions = state.product.versions;
  const [baseline, setBaseline] = useState<number | null>(null);
  const latest = versions.at(-1);
  const previous = versions.find((version) => version.version === baseline) ?? versions.at(-2);
  return (
    <Card className="p-5 mt-6">
      <div className="eyebrow mb-3">Version history</div>
      {latest && previous && <details className="mb-5 rounded-lg border border-line p-4">
        <summary className="cursor-pointer font-medium">Compare prototype versions</summary>
        <label className="mt-3 block max-w-xs text-xs text-muted">Compare latest against <select className={inputCls} value={previous.version} onChange={(event) => setBaseline(Number(event.target.value))}>{versions.slice(0, -1).map((version) => <option value={version.version} key={version.version}>Version {version.version} · Day {version.day}</option>)}</select></label>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">{[previous, latest].map((version) => <div className="rounded-lg bg-paper-2 p-3" key={version.version}>
          <h3 className="font-medium">Version {version.version} · {fmt(version.priceCents)}</h3>
          <p className="mt-1 text-xs">{version.changeNote}</p>
          {version.profile?.imageDataUrl && <Image src={version.profile.imageDataUrl} alt={`Captured product evidence for version ${version.version}`} width={320} height={180} unoptimized className="mt-2 max-h-40 w-full rounded object-contain" />}
          <p className="mt-2 text-xs"><strong>Observed</strong> {version.profile?.observed.slice(0, 3).join("; ") || "No observations recorded."}</p>
          <p className="mt-2 text-xs"><strong>Test next</strong> {version.profile?.questions.slice(0, 2).join("; ") || "No evidence questions recorded."}</p>
        </div>)}</div>
      </details>}
      <div className="space-y-4">
        {[...state.product.versions].reverse().map((v) => (
          <div key={v.version} className="flex gap-4 border-b border-line/60 pb-4 last:border-0">
            {v.profile?.imageDataUrl ? <Image src={v.profile.imageDataUrl} alt="" width={80} height={80} unoptimized className="size-20 object-cover rounded-md border border-line shrink-0" /> : <div className="size-20 rounded-md bg-paper-2 shrink-0 grid place-items-center font-serif text-2xl text-muted">v{v.version}</div>}
            <div className="min-w-0 text-sm">
              <div className="font-medium">v{v.version} · {v.name} <span className="text-muted font-normal">· Day {v.day} · {fmt(v.priceCents)}</span></div>
              <div className="text-ink-2">{v.changeNote}</div>
              {v.positioning && <div className="text-xs text-muted mt-1">Positioning: {v.positioning}</div>}
              {v.features.length > 0 && <div className="text-xs text-muted">Features: {v.features.join(", ")}</div>}
              {v.profile && (
                <div className="mt-2 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs">
                  {v.profile.observed.length > 0 && <div><b>Observed:</b> {v.profile.observed.slice(0, 3).join("; ")}</div>}
                  {v.profile.unverified.length > 0 && <div className="text-warn"><b>Unverified:</b> {v.profile.unverified.slice(0, 3).join("; ")}</div>}
                  {v.profile.questions.length > 0 && <div><b>Open questions:</b> {v.profile.questions.slice(0, 2).join("; ")}</div>}
                  <div className="text-muted">Evidence via {v.profile.analyzer.replace("_", " ")}</div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
