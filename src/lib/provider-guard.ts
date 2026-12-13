import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { getStore } from "@netlify/blobs";

const SESSION = "dayzero_ai_session";
const MINUTE = 60_000;
const DAY = 86_400_000;
const MAX_RETRIES = 5;
const INGRESS_BUDGET_MS = 3_000;
const HOSTED_BUDGET_MS = 22_000;
const QUOTA_BUDGET_MS = 4_000;

interface Counter { window: number; count: number }
interface Usage {
  day: number;
  count: number;
  minute: Counter;
  sessions: Record<string, number>;
  networks: Record<string, Counter>;
}

const processState = globalThis as typeof globalThis & { dayzeroProviderGuard?: { secret: Buffer; usage?: Usage } };
const local = () => (processState.dayzeroProviderGuard ??= { secret: randomBytes(32) });
const production = () => process.env.NODE_ENV === "production";

function hostedSecret() {
  const secret = process.env.DAYZERO_AI_SESSION_SECRET;
  return process.env.DAYZERO_AI_GUARD === "netlify" && secret && Buffer.byteLength(secret) >= 32 ? secret : undefined;
}

export const providerRequestsEnabled = () => !production() || Boolean(hostedSecret());

function ceiling(name: string, fallback: number, max: number) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= 1 ? Math.min(value, max) : fallback;
}

function sign(secret: string | Buffer, kind: string, value: string) {
  return createHmac("sha256", secret).update(kind + ":" + value).digest("base64url");
}

function sessionFor(req: Request, secret: string | Buffer) {
  const token = req.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(SESSION + "="))?.slice(SESSION.length + 1);
  const match = token?.match(/^([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/);
  if (match && timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign(secret, "session", match[1])))) return { id: match[1] };
  const id = randomBytes(16).toString("hex");
  return { id, cookie: `${SESSION}=${id}.${sign(secret, "session", id)}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=86400${production() ? "; Secure" : ""}` };
}

type LimitReason = "deployment_daily_quota" | "deployment_rate_limit" | "session_daily_quota" | "network_rate_limit";

function reserve(previous: Usage | undefined, session: string, network: string, cost: number, now: number): { next: Usage } | { error: LimitReason; retryMs: number } {
  const minute = Math.floor(now / MINUTE);
  const day = Math.floor(now / DAY);
  const usage = previous?.day === day ? previous : { day, count: 0, minute: { window: minute, count: 0 }, sessions: {}, networks: {} };
  const recent = usage.networks[network];
  const networkCount = recent?.window === minute ? recent.count : 0;
  const minuteCount = usage.minute.window === minute ? usage.minute.count : 0;
  const sessionCount = usage.sessions[session] ?? 0;
  if (usage.count + cost > ceiling("DAYZERO_AI_DAILY_LIMIT", 100, 2000)) return { error: "deployment_daily_quota", retryMs: DAY - now % DAY };
  if (minuteCount + cost > ceiling("DAYZERO_AI_MINUTE_LIMIT", 20, 120)) return { error: "deployment_rate_limit", retryMs: MINUTE - now % MINUTE };
  if (sessionCount + cost > ceiling("DAYZERO_AI_SESSION_LIMIT", 30, 300)) return { error: "session_daily_quota", retryMs: DAY - now % DAY };
  if (networkCount + cost > ceiling("DAYZERO_AI_NETWORK_LIMIT", 12, 120)) return { error: "network_rate_limit", retryMs: MINUTE - now % MINUTE };
  return {
    next: {
      day, count: usage.count + cost, minute: { window: minute, count: minuteCount + cost },
      sessions: { ...usage.sessions, [session]: sessionCount + cost },
      networks: { ...(usage.minute.window === minute ? usage.networks : {}), [network]: { window: minute, count: networkCount + cost } },
    },
  };
}

async function claim(session: string, network: string, cost: number, signal: AbortSignal) {
  if (!production()) {
    const state = local();
    const result = reserve(state.usage, session, network, cost, Date.now());
    if ("next" in result) state.usage = result.next;
    return result;
  }
  const store = getStore({
    name: "dayzero-provider-usage",
    consistency: "strong",
    // An explicit signal skips Next.js response deduplication. The SDK awaits
    // cancellation of a missing blob's response, which can hang on a split stream.
    fetch: (input, init) => fetch(input, {
      ...init,
      signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
    }),
  });
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    signal.throwIfAborted();
    const current = await store.getWithMetadata("quota", { type: "json" });
    if (current && !current.etag) throw new Error("Provider quota version unavailable");
    const result = reserve(current?.data as Usage | undefined, session, network, cost, Date.now());
    if ("error" in result) return result;
    const written = await store.setJSON("quota", result.next, current?.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
    if (written.modified) return result;
  }
  throw new Error("Provider quota claim conflicted");
}

type TimeoutFallback = (reason: "provider_timeout" | "provider_guard_unavailable") => Response;

function untilAborted<T>(signal: AbortSignal, start: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve().then(start).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function withProviderQuota(req: Request, run: (signal: AbortSignal) => Promise<Response>, cost = 1, fallback?: TimeoutFallback) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return Response.json({ error: "origin_not_allowed" }, { status: 403 });
  const hosted = production();
  const secret = hosted ? hostedSecret() : local().secret;
  const unavailable = (reason: Parameters<TimeoutFallback>[0]) => fallback?.(reason) ?? Response.json({ error: reason }, { status: 503 });
  if (!secret) return unavailable("provider_guard_unavailable");
  const session = sessionFor(req, secret);
  // Netlify provides the connecting address. Direct/local servers share a bucket and ignore client IP headers.
  const address = hosted ? req.headers.get("x-nf-client-connection-ip") ?? "" : "";
  const network = sign(secret, "network", isIP(address) ? address : "shared");
  const requestSignal = AbortSignal.any([req.signal, AbortSignal.timeout(hosted ? HOSTED_BUDGET_MS : 50_000)]);
  const quotaSignal = AbortSignal.any([requestSignal, AbortSignal.timeout(QUOTA_BUDGET_MS)]);
  const started = performance.now();
  const finish = (response: Response, quotaMs: number, upstreamMs?: number) => {
    if (session.cookie) response.headers.append("Set-Cookie", session.cookie);
    response.headers.set("Cache-Control", "no-store");
    response.headers.append("Server-Timing", `quota;dur=${quotaMs}${upstreamMs === undefined ? "" : `, upstream;dur=${upstreamMs}`}`);
    if (hosted) console.info("[dayzero:provider]", { route: new URL(req.url).pathname, status: response.status, quotaMs, upstreamMs });
    return response;
  };
  let result;
  try { result = await untilAborted(quotaSignal, () => claim(session.id, network, cost, quotaSignal)); }
  catch {
    return finish(unavailable("provider_guard_unavailable"), Math.round(performance.now() - started));
  }
  const quotaMs = Math.round(performance.now() - started);
  if ("error" in result) {
    return finish(Response.json({ error: result.error }, { status: 429, headers: { "Retry-After": String(Math.ceil(result.retryMs / 1000)) } }), quotaMs);
  }
  const upstreamStarted = performance.now();
  let response: Response;
  try {
    response = await untilAborted(requestSignal, () => run(requestSignal));
    if (requestSignal.aborted) response = unavailable("provider_timeout");
  } catch (error) {
    if (!requestSignal.aborted) throw error;
    response = unavailable("provider_timeout");
  }
  return finish(response, quotaMs, Math.round(performance.now() - upstreamStarted));
}

/** Validate actual streamed bytes as well as Content-Length before parsing JSON. */
export async function readProviderJson(req: Request, maxBytes: number): Promise<{ data: unknown } | { response: Response }> {
  const tooLarge = () => ({ response: Response.json({ error: "request_too_large" }, { status: 413 }) });
  if (Number(req.headers.get("content-length")) > maxBytes) return tooLarge();
  if (!req.body) return { data: null };
  const reader = req.body.getReader();
  const hosted = production();
  const started = performance.now();
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(INGRESS_BUDGET_MS)]);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    while (true) {
      const { value, done } = await untilAborted(signal, () => reader.read());
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      body += decoder.decode(value, { stream: true });
    }
    return { data: JSON.parse(body + decoder.decode()) };
  } catch {
    if (!signal.aborted) return { data: null };
    void reader.cancel().catch(() => {});
    if (hosted) console.warn("[dayzero:ingress]", { route: new URL(req.url).pathname, durationMs: Math.round(performance.now() - started) });
    return { response: Response.json({ error: "request_body_timeout" }, { status: 408 }) };
  }
  finally { reader.releaseLock(); }
}
