import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

/**
 * Bilt Checkout (staging). Server-side only: the client secret never leaves this module.
 * Flow: client-credentials token → POST checkout-sessions with line items → redirect member to
 * {web}/{sessionId}#launchCode={launchCode} → poll GET checkout-sessions/{id} for status.
 */
const cfg = () => ({
  clientId: process.env.BILT_CHECKOUT_CLIENT_ID ?? "",
  clientSecret: process.env.BILT_CHECKOUT_CLIENT_SECRET ?? "",
  tokenUrl: process.env.BILT_CHECKOUT_TOKEN_URL ?? "https://staging.biltrewards.com/realms/enterprise-partner/protocol/openid-connect/token",
  apiBase: process.env.BILT_CHECKOUT_API_BASE ?? "https://staging.partnerapi.biltrewards.com",
  webBase: process.env.BILT_CHECKOUT_WEB_BASE ?? "https://staging.biltrewards.com/checkout",
  catalogPath: process.env.BILT_CHECKOUT_CATALOG_PATH ?? "",
});

function stagingOnly() {
  const config = cfg();
  try {
    return new URL(config.tokenUrl).origin === "https://staging.biltrewards.com"
      && new URL(config.apiBase).origin === "https://staging.partnerapi.biltrewards.com"
      && new URL(config.webBase).origin === "https://staging.biltrewards.com";
  } catch { return false; }
}

export const checkoutConfigured = () => Boolean(cfg().clientId && cfg().clientSecret && stagingOnly());

export interface CatalogItem { skuId: string; title: string; unitPriceCents: number; category?: string; description?: string; imageUrl?: string }
const catalogItem = z.object({
  skuId: z.string().trim().min(1).max(255), title: z.string().trim().min(1).max(100),
  unitPriceCents: z.number().int().min(1).max(100_000_000),
  category: z.string().max(100).optional(), description: z.string().max(600).optional(), imageUrl: z.string().max(2048).optional(),
});

export class CheckoutError extends Error {
  constructor(public code: string, message: string, public status = 500) { super(message); }
}

/** The pinned merchant's real catalog, as provided by organizers. Never invented. */
/**
 * The merchant catalog comes only from the organizers/merchant — never invented here.
 * Source: BILT_CHECKOUT_CATALOG_JSON (inline, for hosted deploys) or a file inside ./private/ (gitignored).
 */
export async function loadCatalog(): Promise<CatalogItem[] | null> {
  const inline = process.env.BILT_CHECKOUT_CATALOG_JSON;
  const p = cfg().catalogPath;
  if (!inline && !p) return null;
  try {
    const raw = JSON.parse(inline ? inline : await readFile(path.join(process.cwd(), "private", path.basename(p)), "utf8"));
    const items = Array.isArray(raw) ? raw : raw.items;
    if (!Array.isArray(items)) return null;
    const verified = new Map<string, CatalogItem>();
    for (const item of items) {
      const parsed = catalogItem.safeParse(item);
      if (!parsed.success) continue;
      if (verified.has(parsed.data.skuId)) return null;
      verified.set(parsed.data.skuId, parsed.data);
    }
    return verified.size ? [...verified.values()] : null;
  } catch {
    return null;
  }
}

let cached: { token: string; exp: number } | null = null;
async function token(): Promise<string> {
  if (!checkoutConfigured()) throw new CheckoutError("not_configured", "Bilt Checkout staging credentials are not configured.", 503);
  if (cached && Date.now() < cached.exp - 30_000) return cached.token;
  const c = cfg();
  const res = await fetch(c.tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: c.clientSecret }), signal: AbortSignal.timeout(15_000), redirect: "error" });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !j.access_token) throw new CheckoutError("auth_failed", `Checkout authentication failed (${res.status}).`, 502);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 900) * 1000 };
  return cached.token;
}

export interface CartLine { skuId: string; quantity: number }

export async function createCheckoutSession(lines: CartLine[], urls: { success: string; cancel: string; expired: string }, meta: Record<string, string>, requestId: string = randomUUID()) {
  const catalog = await loadCatalog();
  if (!catalog) throw new CheckoutError("no_catalog", "The merchant catalog isn't available, so no items can be sold.", 503);
  if (!lines.length) throw new CheckoutError("empty_cart", "Cart is empty.", 400);
  if (new Set(lines.map((line) => line.skuId)).size !== lines.length) throw new CheckoutError("duplicate_sku", "Combine quantities for identical items before checkout.", 400);
  const lineItems = lines.map((l) => {
    const item = catalog.find((c) => c.skuId === l.skuId);
    if (!item) throw new CheckoutError("unknown_sku", `Item ${l.skuId} isn't in the merchant catalog.`, 400);
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 20) throw new CheckoutError("bad_quantity", "Quantity must be 1–20.", 400);
    // Prices always come from the catalog, never from the client.
    return { integratorSkuId: item.skuId, title: item.title, lineItemType: "PRODUCT", quantity: l.quantity, unitPriceCents: item.unitPriceCents, amountCents: item.unitPriceCents * l.quantity, currency: "USD" };
  });
  const orderId = `dz_${requestId}`;
  const res = await fetch(`${cfg().apiBase}/partner/checkout/v1/checkout-sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await token()}`, "content-type": "application/json", "Idempotency-Key": orderId },
    body: JSON.stringify({ integratorCustomerId: `guest_${requestId}`, orderId, lineItems, redirectOverrides: { paymentSuccess: urls.success, sessionCancel: urls.cancel, sessionExpired: urls.expired }, metadata: meta }),
    signal: AbortSignal.timeout(20_000), redirect: "error",
  });
  const j = (await res.json().catch(() => ({}))) as { data?: { sessionId?: string; launchCode?: string; status?: string } };
  if (!res.ok || !j.data?.sessionId || !j.data.launchCode) throw new CheckoutError("session_failed", `Bilt Checkout rejected the session (${res.status}).`, 502);
  return { sessionId: j.data.sessionId, checkoutUrl: `${cfg().webBase}/${encodeURIComponent(j.data.sessionId)}#launchCode=${encodeURIComponent(j.data.launchCode)}`, orderId, totalCents: lineItems.reduce((a, l) => a + l.amountCents, 0) };
}

export async function getCheckoutSession(sessionId: string) {
  if (!/^[A-Za-z0-9_-]{4,128}$/.test(sessionId)) throw new CheckoutError("bad_id", "Invalid session id.", 400);
  const res = await fetch(`${cfg().apiBase}/partner/checkout/v1/checkout-sessions/${sessionId}`, { headers: { Authorization: `Bearer ${await token()}` }, signal: AbortSignal.timeout(15_000), redirect: "error" });
  const j = (await res.json().catch(() => ({}))) as { data?: { status?: string } };
  if (!res.ok) throw new CheckoutError("status_failed", `Couldn't read session status (${res.status}).`, 502);
  return { status: j.data?.status ?? "UNKNOWN" };
}
