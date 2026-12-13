"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { installId, useEntitlement } from "@/lib/entitlement";
import { Button } from "@/components/ui";

const FREE = ["Full 30-day simulation", "Both guided demo worlds", "Product Lab, Boardroom, Debrief", "Up to 3 parallel lives per world"];
const STUDIO = ["Everything in Free", "Unlimited parallel lives per world", "Supports continued development"];

export default function PricingPage() {
  const ent = useEntitlement();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const buy = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/whop/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ installId: installId() }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message ?? j.error);
      window.location.assign(j.url);
    } catch (e) { setErr(e instanceof Error ? e.message : "Checkout failed."); setBusy(false); }
  };
  return (
    <main className="flex-1 px-6 py-16 max-w-4xl mx-auto w-full">
      <Link href="/" className="font-serif text-2xl">DAYZERO</Link>
      <h1 className="font-serif text-5xl mt-10">Pricing</h1>
      <p className="text-muted mt-3 max-w-xl">The core simulator is free. Founder Studio is an optional upgrade sold through Whop.</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-10">
        <div className="border border-line rounded-xl p-6 bg-card">
          <div className="eyebrow">Free</div>
          <div className="font-serif text-4xl mt-2">$0</div>
          <ul className="mt-5 space-y-2 text-sm">{FREE.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="text-good shrink-0" />{f}</li>)}</ul>
          <Link href="/demo" className="mt-6 inline-flex h-10 items-center px-4 rounded-md border border-line text-sm">Try a demo</Link>
        </div>
        <div className="border border-ink rounded-xl p-6 bg-card">
          <div className="eyebrow">Founder Studio</div>
          <div className="font-serif text-4xl mt-2">Via Whop</div>
          <ul className="mt-5 space-y-2 text-sm">{STUDIO.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="text-good shrink-0" />{f}</li>)}</ul>
          <div className="mt-6">
            {!ent.loaded ? <Loader2 className="animate-spin text-muted" /> : ent.premium ? (
              <div className="text-sm text-good">Founder Studio is active in this browser (confirmed by a verified Whop webhook).</div>
            ) : !ent.configured ? (
              <div className="text-sm text-muted">Whop isn&apos;t configured on this deployment, so nothing can be purchased here. All features stay available.</div>
            ) : (<>
              <Button variant="primary" onClick={buy} disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />} Upgrade with Whop</Button>
              <button className="block text-xs underline text-muted mt-3" onClick={ent.refresh}>I&apos;ve paid — check again</button>
              <p className="text-xs text-muted mt-2">Access turns on only after Whop sends a signed confirmation to our server. Price and terms are shown on Whop&apos;s checkout page.</p>
            </>)}
            {err && <p className="text-xs text-bad mt-2">{err}</p>}
          </div>
        </div>
      </div>
    </main>
  );
}
