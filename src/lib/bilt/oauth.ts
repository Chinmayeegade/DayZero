import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const BILT = {
  mcpUrl: process.env.BILT_MCP_URL || "https://mcp.bilt.com/mcp",
  clientId: process.env.BILT_OAUTH_CLIENT_ID || "hackathon-connector",
  authorize: "https://www.bilt.com/realms/BILT/protocol/openid-connect/auth",
  token: "https://www.bilt.com/realms/BILT/protocol/openid-connect/token",
  scope: "member:account:manage",
  resource: "https://mcp.bilt.com/mcp",
  redirectUris: ["http://localhost:45454/callback", "http://127.0.0.1:45454/callback"],
};

const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function makePkce() {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge, method: "S256" as const };
}

export const makeState = () => b64url(randomBytes(24));

/** Constant-time comparison; false on any mismatch, missing value or length difference. */
export function stateMatches(expected: string | undefined, received: string | null): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function redirectUriFor(host: string): string | null {
  const uri = `http://${host}/callback`;
  return BILT.redirectUris.includes(uri) ? uri : null;
}

export function authorizeUrl(p: { state: string; challenge: string; redirectUri: string }) {
  const u = new URL(BILT.authorize);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", BILT.clientId);
  u.searchParams.set("redirect_uri", p.redirectUri);
  u.searchParams.set("scope", BILT.scope);
  u.searchParams.set("state", p.state);
  u.searchParams.set("code_challenge", p.challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("resource", BILT.resource);
  return u.toString();
}

export interface TokenSet { accessToken: string; refreshToken?: string; expiresAt: number; refreshExpiresAt?: number }

async function tokenRequest(body: URLSearchParams): Promise<TokenSet> {
  const res = await fetch(BILT.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof j.access_token !== "string") throw new Error(`token_error:${res.status}:${String(j.error ?? "unknown")}`);
  const now = Date.now();
  return {
    accessToken: j.access_token,
    refreshToken: typeof j.refresh_token === "string" ? j.refresh_token : undefined,
    expiresAt: now + Number(j.expires_in ?? 900) * 1000,
    refreshExpiresAt: j.refresh_expires_in ? now + Number(j.refresh_expires_in) * 1000 : undefined,
  };
}

export function exchangeCode(code: string, verifier: string, redirectUri: string) {
  return tokenRequest(new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri, client_id: BILT.clientId, resource: BILT.resource }));
}

export function refresh(refreshToken: string) {
  return tokenRequest(new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: BILT.clientId, resource: BILT.resource }));
}
