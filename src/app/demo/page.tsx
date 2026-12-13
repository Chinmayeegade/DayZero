"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Cpu, Package } from "lucide-react";
import { scenarioConsumer, scenarioTech } from "@/engine/scenarios";
import { useSim } from "@/lib/store";
import { ProvenanceTag } from "@/components/ui";

export default function DemoPage() {
  const { start } = useSim();
  const router = useRouter();
  const go = (which: "consumer" | "tech") => {
    const cfg = which === "consumer" ? scenarioConsumer() : scenarioTech();
    cfg.id = `${cfg.id}-${crypto.randomUUID().slice(0, 8)}`;
    cfg.createdAt = new Date().toISOString();
    start(cfg);
    router.push("/sim?guide=1");
  };
  const cards = [
    { k: "consumer" as const, icon: Package, title: "Tidewell", sub: "Scenario A · Physical consumer product", body: "Jordan works full-time in marketing and wants to launch a $65 leak-proof insulated bottle. Overseas or domestic manufacturing? Inventory or preorders? And rent is due on the 1st.", beats: ["Product scan in Product Lab", "Supplier disruption", "Investor questioning on margins", "Preorders vs inventory — replayed side by side"] },
    { k: "tech" as const, icon: Cpu, title: "Handoff", sub: "Scenario B · Technology startup", body: "Riley is a grad student and TA building an AI tool for agencies. The MVP isn't done, a midterm is on Day 12, and a seed fund wants a full-time founder.", beats: ["MVP build under a class schedule", "Customer interviews and demos", "Infra costs & an outage", "Raise vs bootstrap — compared"] },
  ];
  return (
    <main className="flex-1 paper-grain">
      <div className="max-w-5xl mx-auto px-6 py-10">
        <Link href="/" className="font-serif text-2xl">DAYZERO</Link>
        <div className="mt-14 mb-10">
          <div className="eyebrow mb-3">Guided demo</div>
          <h1 className="font-serif text-[52px] leading-[1]">Step into someone else&apos;s first month.</h1>
          <p className="text-ink-2 mt-4 max-w-2xl">Two reproducible worlds with fictional founders. The engine computes every outcome from the decisions you make — nothing is pre-recorded, and the final result isn&apos;t scripted.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {cards.map((c) => (
            <button key={c.k} onClick={() => go(c.k)} className="text-left bg-card border border-line rounded-xl p-6 hover:border-ink/40 transition-colors group">
              <div className="flex items-center justify-between">
                <c.icon size={22} strokeWidth={1.6} className="text-accent" />
                <ProvenanceTag p="synthetic" />
              </div>
              <div className="eyebrow mt-5">{c.sub}</div>
              <div className="font-serif text-[34px] mt-1">{c.title}</div>
              <p className="text-sm text-ink-2 mt-3 leading-relaxed">{c.body}</p>
              <ul className="mt-4 space-y-1.5 text-sm text-muted">{c.beats.map((b) => <li key={b}>— {b}</li>)}</ul>
              <div className="mt-6 inline-flex items-center gap-2 font-medium">Enter this world <ArrowRight size={16} className="group-hover:translate-x-0.5 transition-transform" /></div>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
