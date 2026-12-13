import "server-only";
import { randomBytes } from "node:crypto";
import type { TokenSet } from "./oauth";

/**
 * Server-side, in-memory Bilt sessions keyed by an opaque httpOnly cookie.
 * Tokens never reach the browser. Memory-only by design: the approved redirect URIs are localhost-only,
 * so this runs on a single local dev server and nothing is written to disk.
 */
export interface BiltSession {
  id: string;
  createdAt: number;
  pending?: { state: string; verifier: string; redirectUri: string; createdAt: number };
  tokens?: TokenSet;
  accessNotEnabled?: boolean;
  calls: number[];
  imported?: unknown;
}

const g = globalThis as unknown as { __biltSessions?: Map<string, BiltSession> };
const sessions = (g.__biltSessions ??= new Map());

export const COOKIE = "dz_bilt_sid";

export function getSession(id: string | undefined | null): BiltSession | undefined {
  return id ? sessions.get(id) : undefined;
}

export function createSession(): BiltSession {
  const s: BiltSession = { id: randomBytes(24).toString("hex"), createdAt: Date.now(), calls: [] };
  sessions.set(s.id, s);
  return s;
}

export function destroySession(id: string) {
  sessions.delete(id);
}

/** 60 tool calls per minute per member (hackathon limit). We stay under it with headroom. */
export function takeRateSlot(s: BiltSession, limit = 50): boolean {
  const now = Date.now();
  s.calls = s.calls.filter((t) => now - t < 60_000);
  if (s.calls.length >= limit) return false;
  s.calls.push(now);
  return true;
}

export function cookieFrom(req: Request): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  return raw.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

export function setCookieHeader(id: string, maxAgeSec = 60 * 60 * 24 * 5) {
  return `${COOKIE}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`;
}

export const clearCookieHeader = () => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
