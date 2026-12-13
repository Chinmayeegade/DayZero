"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Minus, Plus, ShoppingBag } from "lucide-react";
import { debrief } from "@/engine/analysis";
import { fmt } from "@/engine/money";
import { useSim } from "@/lib/store";
import { Button, Card, cn, Empty, Pill, SectionTitle } from "@/components/ui";
import { useWorld } from "@/components/workspace";

interface Item { skuId: string; title: string; unitPriceCents: number; category?: string; description?: string; imageUrl?: string }
const PENDING = "dayzero.checkout.pending";

export function LaunchView() {
  const { state, cfg } = useWorld();
  const { timeline, sim } = useSim();
  const d = useMemo(() => debrief(state, cfg, timeline!.decisions), [state, cfg, timeline]);
  const [cat, setCat] = useState<{ configured: boolean; catalog: Item[]; catalogAvailable: boolean } | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const checkoutAttempt = useRef<{ id: string; cart: string } | null>(null);

  useEffect(() => {
    fetch("/api/checkout/catalog").then((r) => r.json()).then(setCat).catch(() => setCat({ configured: false, catalog: [], catalogAvailable: false }));
    // Returning from Bilt Checkout: verify status server-side; never assume success from the redirect alone.
    const ret = new URLSearchParams(window.location.search).get("checkout");
    const pending = sessionStorage.getItem(PENDING);
    if (ret && pending) {
      fetch(`/api/checkout/status?sessionId=${encodeURIComponent(pending)}`).then((r) => r.json()).then((j) => {
        setResult(j.status === "COMPLETED" ? "Bilt Checkout confirmed this order as completed (staging)." : `Checkout returned "${ret}"; Bilt reports status ${j.status ?? j.error ?? "unknown"}.`);
        if (j.status === "COMPLETED") sessionStorage.removeItem(PENDING);
      }).catch(() => setResult("Couldn't verify the checkout status."));
    }
  }, []);

  const lines = Object.entries(cart).filter(([, q]) => q > 0);
  const total = lines.reduce((a, [id, q]) => a + (cat?.catalog.find((c) => c.skuId === id)?.unitPriceCents ?? 0) * q, 0);
  const setQ = (id: string, q: number) => setCart({ ...cart, [id]: Math.max(0, Math.min(20, q)) });

  const checkout = async () => {
    setBusy(true); setErr(null);
    try {
      const cart = lines.map(([skuId, quantity]) => ({ skuId, quantity })).sort((a, b) => a.skuId.localeCompare(b.skuId));
      const cartKey = JSON.stringify(cart);
      if (checkoutAttempt.current?.cart !== cartKey) checkoutAttempt.current = { id: crypto.randomUUID(), cart: cartKey };
      const r = await fetch("/api/checkout/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: cart, simId: sim?.id, requestId: checkoutAttempt.current.id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message ?? j.error);
      sessionStorage.setItem(PENDING, j.sessionId);
      window.location.assign(j.checkoutUrl);
    } catch (e) { setErr(e instanceof Error ? e.message : "Checkout failed."); setBusy(false); }
  };

  return (
    <div>
      <SectionTitle eyebrow="Launch plan" title="From simulation to the real first week" />
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-5">
        <Card className="p-5">
          <div className="eyebrow mb-3">Your next 7 real-world steps</div>
          <ol className="space-y-3 text-sm list-decimal pl-5">
            {d.validateNext.map((v) => <li key={v}>{v}</li>)}
            {d.blindSpots.slice(0, 3).map((b) => <li key={b.id}>{b.suggestion}</li>)}
            <li>Re-run DAYZERO with what you learn — replace assumptions with real numbers (they&apos;ll be labeled “user”).</li>
          </ol>
          <div className="eyebrow mt-6 mb-2">Still unknown</div>
          <ul className="text-sm space-y-1 text-ink-2">{d.uncertainties.map((u) => <li key={u}>• {u}</li>)}</ul>
        </Card>

        <Card className="p-5 h-fit">
          <div className="flex items-center gap-2 mb-1"><ShoppingBag size={16} /><div className="eyebrow">Launch kit · Bilt Checkout</div>{cat?.configured && <Pill className="ml-auto">staging</Pill>}</div>
          {result && <p className="text-sm my-3 p-3 rounded-md bg-paper-2">{result}</p>}
          {!cat ? <Loader2 className="animate-spin text-muted my-6" /> : !cat.configured || !cat.catalogAvailable ? (
            <Empty title="Checkout not configured">{!cat.configured ? "Bilt Checkout staging credentials aren't set on this server." : "No merchant catalog has been provided."} DAYZERO doesn&apos;t invent merchant items, prices or checkout success, so there&apos;s nothing to buy here yet.</Empty>
          ) : (<>
            <p className="text-xs text-muted mb-3">Items from the configured merchant catalog. Prices come from the catalog on the server. Staging only — no real money moves.</p>
            <div className="divide-y divide-line/60">
              {cat.catalog.map((it) => (
                <div key={it.skuId} className="py-2.5 flex items-center gap-3 text-sm">
                  <div className="flex-1 min-w-0"><div className="font-medium truncate">{it.title}</div><div className="text-xs text-muted tabular">{fmt(it.unitPriceCents)}{it.category ? ` · ${it.category}` : ""}</div></div>
                  <div className="flex items-center gap-1">
                    <button aria-label="Decrease" className="size-7 rounded border border-line grid place-items-center" onClick={() => setQ(it.skuId, (cart[it.skuId] ?? 0) - 1)}><Minus size={12} /></button>
                    <span className="w-6 text-center tabular">{cart[it.skuId] ?? 0}</span>
                    <button aria-label="Increase" className="size-7 rounded border border-line grid place-items-center" onClick={() => setQ(it.skuId, (cart[it.skuId] ?? 0) + 1)}><Plus size={12} /></button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-between mt-4 text-sm"><span>Total</span><span className="tabular font-medium">{fmt(total)}</span></div>
            <Button variant="primary" className={cn("w-full mt-3")} disabled={!lines.length || busy} onClick={checkout}>{busy && <Loader2 size={14} className="animate-spin" />} Review & pay with Bilt (staging)</Button>
            <p className="text-[11px] text-muted mt-2">You&apos;ll confirm on Bilt&apos;s checkout page. DAYZERO only reports success after Bilt confirms it.</p>
          </>)}
          {err && <p className="text-xs text-bad mt-2">{err}</p>}
        </Card>
      </div>
    </div>
  );
}
