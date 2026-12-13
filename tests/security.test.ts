import { createHmac, createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertReadOnly, BILT_WRITE_TOOLS, BiltPolicyError, isReadOnlyTool } from "@/lib/bilt/policy";
import { authorizeUrl, makePkce, makeState, redirectUriFor, stateMatches } from "@/lib/bilt/oauth";
import { redact } from "@/lib/bilt/redact";
import { createSession, takeRateSlot } from "@/lib/bilt/session";
import { interpretToolResult } from "@/lib/bilt/mcp";
import { isEntitled, processWebhookEvent, verifyWebhook } from "@/lib/whop";

const SRC = path.resolve(__dirname, "../src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });

describe("Bilt write-tool isolation", () => {
  it("blocks all six documented account-modifying tools", () => {
    expect(BILT_WRITE_TOOLS.size).toBe(6);
    for (const t of BILT_WRITE_TOOLS) {
      expect(isReadOnlyTool(t)).toBe(false);
      expect(() => assertReadOnly(t)).toThrow(BiltPolicyError);
    }
  });
  it("denies unknown tools that look like writes or are annotated destructive", () => {
    expect(isReadOnlyTool("transfer_points")).toBe(false);
    expect(isReadOnlyTool("pay_rent")).toBe(false);
    expect(isReadOnlyTool("get_profile", { destructiveHint: true })).toBe(false);
    expect(isReadOnlyTool("get_profile")).toBe(true);
  });
  it("no source file outside the policy module names a write tool", () => {
    for (const f of files(SRC).filter((x) => !x.endsWith(path.join("bilt", "policy.ts")))) {
      const s = readFileSync(f, "utf8");
      for (const t of BILT_WRITE_TOOLS) expect(s.includes(t), `${f} references ${t}`).toBe(false);
    }
  });
  it("treats isError, success:false and ACCESS_NOT_ENABLED as failures", () => {
    expect(interpretToolResult({ isError: true, content: [{ type: "text", text: "boom" }] }).ok).toBe(false);
    expect(interpretToolResult({ content: [{ type: "text", text: JSON.stringify({ success: false, error: "nope" }) }] }).ok).toBe(false);
    const ane = interpretToolResult({ content: [{ type: "text", text: '{"error":"ACCESS_NOT_ENABLED"}' }] });
    expect(ane.ok).toBe(false);
    expect(ane.accessNotEnabled).toBe(true);
    expect(interpretToolResult({ structuredContent: { success: true, rent: 1 } }).ok).toBe(true);
  });
});

describe("Bilt OAuth", () => {
  it("uses S256 PKCE with a high-entropy verifier", () => {
    const p = makePkce();
    expect(p.verifier.length).toBeGreaterThanOrEqual(43);
    expect(p.challenge).toBe(createHash("sha256").update(p.verifier).digest("base64url"));
  });
  it("validates state strictly", () => {
    const s = makeState();
    expect(stateMatches(s, s)).toBe(true);
    expect(stateMatches(s, s + "x")).toBe(false);
    expect(stateMatches(s, null)).toBe(false);
    expect(stateMatches(undefined, s)).toBe(false);
    expect(makeState()).not.toBe(s);
  });
  it("only allows the approved localhost redirect", () => {
    expect(redirectUriFor("localhost:45454")).toBe("http://localhost:45454/callback");
    expect(redirectUriFor("localhost:3000")).toBeNull();
    expect(redirectUriFor("dayzero.netlify.app")).toBeNull();
    const url = new URL(authorizeUrl({ state: "st", challenge: "ch", redirectUri: "http://localhost:45454/callback" }));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe("st");
  });
  it("rate-limits per member session below the 60/min cap", () => {
    const s = createSession();
    let n = 0;
    while (takeRateSlot(s) && n < 100) n++;
    expect(n).toBeLessThan(60);
  });
});

describe("Log redaction", () => {
  it("removes tokens, secrets, emails, card-like numbers and amounts", () => {
    const out = redact({ h: "Bearer abc.def-123", access_token: "tok123", client_secret: "shh", email: "a.person@example.com", card: "4111111111111111", bal: "$1,234.56" });
    for (const leaked of ["abc.def-123", "tok123", "shh", "a.person@example.com", "4111111111111111", "1,234.56"]) expect(out).not.toContain(leaked);
  });
});

describe("Whop webhooks", () => {
  const secret = "ws_testsecret";
  const sign = (id: string, ts: number, body: string) => `v1,${createHmac("sha256", Buffer.from(secret, "utf8")).update(`${id}.${ts}.${body}`).digest("base64")}`;
  const headers = (id: string, ts: number, sig: string) => new Headers({ "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": sig });
  const body = JSON.stringify({ type: "membership.activated", data: { id: "mem_1", metadata: { dayzero_install_id: "install-abc-123" } } });
  const now = Date.now();
  const ts = Math.floor(now / 1000);

  it("accepts a valid signature and rejects tampering, staleness and missing secret", () => {
    expect(verifyWebhook(headers("msg_1", ts, sign("msg_1", ts, body)), body, secret, now).ok).toBe(true);
    expect(verifyWebhook(headers("msg_1", ts, sign("msg_1", ts, body)), body + " ", secret, now).ok).toBe(false);
    expect(verifyWebhook(headers("msg_1", ts - 3600, sign("msg_1", ts - 3600, body)), body, secret, now).ok).toBe(false);
    expect(verifyWebhook(headers("msg_1", ts, sign("msg_1", ts, body)), body, undefined, now).ok).toBe(false);
    expect(verifyWebhook(new Headers(), body, secret, now).ok).toBe(false);
  });
  it("is idempotent and grants/revokes entitlement only via events", () => {
    expect(isEntitled("install-abc-123")).toBe(false);
    expect(processWebhookEvent("msg_2", JSON.parse(body)).duplicate).toBe(false);
    expect(processWebhookEvent("msg_2", JSON.parse(body)).duplicate).toBe(true);
    expect(isEntitled("install-abc-123")).toBe(true);
    processWebhookEvent("msg_3", { type: "membership.deactivated", data: { metadata: { dayzero_install_id: "install-abc-123" } } });
    expect(isEntitled("install-abc-123")).toBe(false);
  });
});

describe("Secret hygiene", () => {
  it("client components never read server secrets", () => {
    for (const f of files(SRC)) {
      const s = readFileSync(f, "utf8");
      if (!s.startsWith('"use client"')) continue;
      expect(/process\.env\.(?!NEXT_PUBLIC_)/.test(s), `${f} reads a server env var`).toBe(false);
    }
  });
  it("no NEXT_PUBLIC_ variable carries a key or secret", () => {
    const env = readFileSync(path.resolve(__dirname, "../.env.example"), "utf8");
    expect(/NEXT_PUBLIC_\w*(KEY|SECRET|TOKEN)/.test(env)).toBe(false);
  });
});

describe("Bilt Checkout validation", () => {
  const urls = { success: "http://localhost/s", cancel: "http://localhost/c", expired: "http://localhost/e" };
  it("refuses to sell anything without an organizer-provided catalog", async () => {
    delete process.env.BILT_CHECKOUT_CATALOG_JSON;
    delete process.env.BILT_CHECKOUT_CATALOG_PATH;
    const { createCheckoutSession, CheckoutError } = await import("@/lib/bilt/checkout");
    await expect(createCheckoutSession([{ skuId: "x", quantity: 1 }], urls, {})).rejects.toBeInstanceOf(CheckoutError);
  });
  it("rejects unknown SKUs and bad quantities before any network call", async () => {
    process.env.BILT_CHECKOUT_CATALOG_JSON = JSON.stringify([{ skuId: "kit", title: "Kit", unitPriceCents: 1500 }]);
    const { createCheckoutSession } = await import("@/lib/bilt/checkout");
    await expect(createCheckoutSession([{ skuId: "made-up", quantity: 1 }], urls, {})).rejects.toMatchObject({ code: "unknown_sku" });
    await expect(createCheckoutSession([{ skuId: "kit", quantity: 0 }], urls, {})).rejects.toMatchObject({ code: "bad_quantity" });
    await expect(createCheckoutSession([], urls, {})).rejects.toMatchObject({ code: "empty_cart" });
    delete process.env.BILT_CHECKOUT_CATALOG_JSON;
  });
});

describe("LLM kill switch", () => {
  it("DAYZERO_LLM=off disables the LLM even when a host injects credentials", async () => {
    const { llmAvailable } = await import("@/lib/llm");
    const prev = { key: process.env.ANTHROPIC_API_KEY, flag: process.env.DAYZERO_LLM };
    process.env.ANTHROPIC_API_KEY = "injected-by-host";
    process.env.DAYZERO_LLM = "off";
    expect(llmAvailable()).toBe(false);
    delete process.env.DAYZERO_LLM;
    expect(llmAvailable()).toBe(true);
    if (prev.key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prev.key;
    if (prev.flag !== undefined) process.env.DAYZERO_LLM = prev.flag;
  });
});
