import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providerRequestsEnabled, readProviderJson, withProviderQuota } from "@/lib/provider-guard";

const { getWithMetadata, setJSON } = vi.hoisted(() => ({ getWithMetadata: vi.fn(), setJSON: vi.fn() }));
vi.mock("@netlify/blobs", () => ({ getStore: () => ({ getWithMetadata, setJSON }) }));

function request(headers: HeadersInit = {}) {
  return new Request("http://localhost:45454/api/agent", { method: "POST", headers });
}

describe("Provider usage protection", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DAYZERO_AI_DAILY_LIMIT", "100");
    vi.stubEnv("DAYZERO_AI_SESSION_LIMIT", "30");
    vi.stubEnv("DAYZERO_AI_MINUTE_LIMIT", "20");
    vi.stubEnv("DAYZERO_AI_NETWORK_LIMIT", "12");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T14:00:01.000Z"));
    delete (globalThis as { dayzeroProviderGuard?: unknown }).dayzeroProviderGuard;
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

  it("checks actual bytes even without Content-Length and rejects non-JSON safely", async () => {
    const bytes = new TextEncoder().encode('{"text":"éééé"}');
    const stream = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 9)); c.enqueue(bytes.slice(9)); c.close(); } });
    const init = { method: "POST", body: stream, duplex: "half" } as RequestInit;
    const result = await readProviderJson(new Request("http://localhost", init), 14);
    expect("response" in result && result.response.status).toBe(413);
    await expect(readProviderJson(new Request("http://localhost", { method: "POST", body: "{x" }), 16)).resolves.toEqual({ data: null });
  });

  it("shares a signed session budget across requests and rate-limits clients that discard cookies", async () => {
    vi.stubEnv("DAYZERO_AI_SESSION_LIMIT", "1");
    vi.stubEnv("DAYZERO_AI_NETWORK_LIMIT", "2");
    const execute = vi.fn(async () => Response.json({ mode: "llm" }));
    const first = await withProviderQuota(request(), execute);
    const cookie = first.headers.get("set-cookie")!.split(";")[0];
    expect(first.headers.get("set-cookie")).toContain("HttpOnly");
    const same = await withProviderQuota(request({ cookie }), execute);
    expect(same.status).toBe(429);
    expect(await same.json()).toEqual({ error: "session_daily_quota" });
    expect((await withProviderQuota(request({ cookie: cookie + "bad" }), execute)).status).toBe(200);
    const other = await withProviderQuota(request({ "x-forwarded-for": "198.51.100.9" }), execute);
    expect(other.headers.get("retry-after")).toBe("59");
    expect(await other.json()).toEqual({ error: "network_rate_limit" });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("fails closed in production and on cross-site requests", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DAYZERO_AI_GUARD", "");
    const execute = vi.fn(async () => Response.json({ mode: "llm" }));
    expect(providerRequestsEnabled()).toBe(false);
    expect((await withProviderQuota(request(), execute)).status).toBe(503);
    expect((await withProviderQuota(request({ origin: "https://foreign.example" }), execute)).status).toBe(403);
    expect(execute).not.toHaveBeenCalled();
  });

  it("claims a deployment-wide slot atomically and can reset at the next UTC day", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DAYZERO_AI_GUARD", "netlify");
    vi.stubEnv("DAYZERO_AI_SESSION_SECRET", "fictional-test-only-signing-secret-1234");
    vi.stubEnv("DAYZERO_AI_DAILY_LIMIT", "1");
    let version = 0;
    let data: unknown;
    getWithMetadata.mockImplementation(async () => version ? { etag: String(version), data } : null);
    setJSON.mockImplementation(async (_key, next, condition) => {
      const good = version ? condition.onlyIfMatch === String(version) : condition.onlyIfNew;
      if (!good) return { modified: false };
      version++;
      data = next;
      return { modified: true };
    });
    const execute = vi.fn(async () => Response.json({ mode: "llm" }));
    const [a, b] = await Promise.all([
      withProviderQuota(request({ "x-nf-client-connection-ip": "198.51.100.10" }), execute),
      withProviderQuota(request({ "x-nf-client-connection-ip": "198.51.100.11" }), execute),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 429]);
    expect(execute).toHaveBeenCalledOnce();
    expect((a.status === 200 ? a : b).headers.get("set-cookie")).toContain("Secure");
    vi.setSystemTime(new Date("2026-12-13T00:00:01.000Z"));
    expect((await withProviderQuota(request(), execute)).status).toBe(200);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("bounds ingress, quota and upstream waits and fails closed before inference", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DAYZERO_AI_GUARD", "netlify");
    vi.stubEnv("DAYZERO_AI_SESSION_SECRET", "fictional-test-only-signing-secret-1234");
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    const body = new ReadableStream<Uint8Array>({});
    const init = { method: "POST", body, duplex: "half" } as RequestInit;
    const ingress = readProviderJson(new Request("http://localhost", init), 16);
    await vi.advanceTimersByTimeAsync(3000);
    const ingressResult = await ingress;
    expect("response" in ingressResult && ingressResult.response.status).toBe(408);

    getWithMetadata.mockImplementationOnce(() => new Promise(() => {}));
    const upstream = vi.fn<(signal: AbortSignal) => Promise<Response>>(() => new Promise(() => {}));
    const guarded = withProviderQuota(request(), upstream);
    await vi.advanceTimersByTimeAsync(4000);
    const unavailable = await guarded;
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.get("server-timing")).toMatch(/^quota;dur=\d+$/);
    expect(upstream).not.toHaveBeenCalled();

    getWithMetadata.mockResolvedValueOnce(null);
    setJSON.mockResolvedValueOnce({ modified: true });
    const pending = withProviderQuota(request(), upstream, 1, (reason) => Response.json({ mode: "offline", reason }));
    await vi.advanceTimersByTimeAsync(22_000);
    const fallback = await pending;
    expect(await fallback.json()).toEqual({ mode: "offline", reason: "provider_timeout" });
    expect(fallback.headers.get("server-timing")).toMatch(/upstream;dur=\d+/);
    expect(upstream.mock.calls[0][0].aborted).toBe(true);
  });
});
