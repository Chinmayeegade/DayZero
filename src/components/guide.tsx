"use client";

import { useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { CONSUMER_DEMO_STEPS, TECH_DEMO_STEPS } from "@/engine/scenarios";
import { useSim } from "@/lib/store";
import { Button } from "@/components/ui";
import { useWorld } from "@/components/workspace";

/** Guided demo: suggests a path. Every outcome is still computed live by the engine. */
export function Guide({ onClose }: { onClose: () => void }) {
  const { cfg, run } = useWorld();
  const { endDays, sim } = useSim();
  const steps = cfg.demo === "tech" ? TECH_DEMO_STEPS : CONSUMER_DEMO_STEPS;
  const key = `dayzero.guide.${sim?.id}`;
  // Rendered only client-side after the simulation has loaded, so reading sessionStorage here is safe.
  const [i, setI] = useState(() => Number(sessionStorage.getItem(key) ?? 0) || 0);
  const [busy, setBusy] = useState(false);
  const next = () => { const n = i + 1; setI(n); sessionStorage.setItem(key, String(n)); };
  const step = steps[i];

  const doIt = async () => {
    if (!step) return;
    setBusy(true);
    if (step.action) { if (await run(step.action, { note: "Guided demo step" })) next(); }
    else if (step.endDays) { endDays(step.endDays); next(); }
    setBusy(false);
  };

  return (
    <div className="fixed z-40 bottom-52 lg:bottom-20 right-4 left-4 sm:left-auto sm:w-[380px] bg-night text-white rounded-xl shadow-2xl border border-night-line p-5" role="dialog" aria-label="Guided demo">
      <div className="flex items-center gap-2 mb-2"><span className="eyebrow text-white/50">Guided demo · {Math.min(i + 1, steps.length)}/{steps.length}</span><button onClick={onClose} aria-label="Close guide" className="ml-auto text-white/60 hover:text-white"><X size={16} /></button></div>
      {step ? (<>
        <div className="font-serif text-2xl leading-tight">{step.title}</div>
        <p className="text-sm text-white/75 mt-2">{step.narration}</p>
        <div className="flex gap-2 mt-4">
          <Button variant="night" disabled={busy} onClick={doIt}>{step.endDays ? `Advance ${step.endDays} days` : "Do it"} <ChevronRight size={14} /></Button>
          <Button variant="ghost" className="text-white/70" onClick={next}>Skip</Button>
        </div>
        <p className="text-[11px] text-white/40 mt-3">You can deviate anytime — the world reacts to whatever you actually do.</p>
      </>) : (<>
        <div className="font-serif text-2xl leading-tight">Now it&apos;s yours</div>
        <p className="text-sm text-white/75 mt-2">Open the Debrief to see blind spots, then use Parallel lives to test a different choice against the same world.</p>
        <Button variant="night" className="mt-4" onClick={onClose}>Close guide</Button>
      </>)}
    </div>
  );
}
