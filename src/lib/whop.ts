import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Whop monetization. REST via fetch (Bearer API key, server-side only).
 * Docs: https://docs.whop.com — checkout configurations, access checks, Standard Webhooks (HMAC-SHA256).
 */
export const whopConfigured = () => Boolean(process.env.WHOP_API_KEY && process.env.WHOP_PREMIUM_PLAN_ID);
const base = () => (process.env.WHOP_ENVIRONMENT === "production" ? "https://api.whop.com/api/v1" : "https://sandbox-api.whop.com/api/v1");

export class WhopError extends Error {
  constructor(public code: string, message: string, public status = 500) { super(message); }
}

export async function createCheckout(installId: string, redirectUrl: string) {
  if (!whopConfigured()) throw new WhopError("not_configured", "Whop isn't configured.", 503);
  const res = await fetch(`${base()}/checkout_configurations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHOP_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ plan_id: process.env.WHOP_PREMIUM_PLAN_ID, metadata: { dayzero_install_id: installId }, redirect_url: redirectUrl }),
  });
  const j = (await res.json().catch(() => ({}))) as { id?: string; purchase_url?: string };
  if (!res.ok || !j.purchase_url) throw new WhopError("checkout_failed", `Whop rejected the checkout (${res.status}).`, 502);
  return { id: j.id, url: j.purchase_url };
}

/** Standard Webhooks verification: HMAC-SHA256 over `${id}.${timestamp}.${body}`; signatures "v1,<base64>" space-separated. */
export function verifyWebhook(headers: Headers, rawBody: string, secret: string | undefined, now = Date.now()): { ok: true; id: string } | { ok: false; reason: string } {
  if (!secret) return { ok: false, reason: "no_secret" };
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sig = headers.get("webhook-signature");
  if (!id || !ts || !sig) return { ok: false, reason: "missing_headers" };
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return { ok: false, reason: "stale_timestamp" };
  const keyCandidates = [Buffer.from(secret, "utf8")];
  const stripped = secret.replace(/^(ws|whsec)_/, "");
  if (/^[A-Za-z0-9+/=]+$/.test(stripped)) keyCandidates.push(Buffer.from(stripped, "base64"));
  const signed = `${id}.${ts}.${rawBody}`;
  const provided = sig.split(" ").map((p) => p.split(",")).filter(([v]) => v === "v1").map(([, s]) => Buffer.from(s ?? "", "base64"));
  for (const key of keyCandidates) {
    const expected = createHmac("sha256", key).update(signed).digest();
    if (provided.some((p) => p.length === expected.length && timingSafeEqual(p, expected))) return { ok: true, id };
  }
  return { ok: false, reason: "bad_signature" };
}

export interface WhopEvent {
  type?: string;
  data?: Record<string, unknown>;
}

export function entitlementChange(event: WhopEvent) {
  const meta = event.data?.metadata as { dayzero_install_id?: unknown } | undefined;
  const install = meta?.dayzero_install_id;
  if (typeof install !== "string" || !/^[a-z0-9-]{8,64}$/.test(install)) return;
  if (event.type === "membership.activated" || event.type === "payment.succeeded") return { install, premium: true };
  if (event.type === "membership.deactivated" || event.type === "membership.cancelled") return { install, premium: false };
}

// Local development uses in-memory idempotency and entitlement records.
const g = globalThis as unknown as { __whopSeen?: Set<string>; __whopEntitled?: Map<string, { since: string; membershipId?: string }> };
const seen = (g.__whopSeen ??= new Set());
const entitled = (g.__whopEntitled ??= new Map());

export function processWebhookEvent(id: string, event: WhopEvent) {
  if (seen.has(id)) return { duplicate: true };
  seen.add(id);
  const change = entitlementChange(event);
  if (change?.premium) entitled.set(change.install, { since: new Date().toISOString(), membershipId: String(event.data?.id ?? "") });
  else if (change) entitled.delete(change.install);
  return { duplicate: false };
}

export const isEntitled = (installId: string) => entitled.has(installId);
