import { authorizeUrl, makePkce, makeState, redirectUriFor } from "@/lib/bilt/oauth";
import { cookieFrom, createSession, getSession, setCookieHeader } from "@/lib/bilt/session";

/** Starts the official Bilt browser consent flow (OAuth 2.1 + PKCE S256). Localhost:45454 only. */
export async function GET(req: Request) {
  const host = new URL(req.url).host;
  const redirectUri = redirectUriFor(host);
  if (!redirectUri) return Response.json({ error: "redirect_not_approved", message: "Bilt only approves http://localhost:45454/callback. Run `npm run dev:bilt` and open http://localhost:45454." }, { status: 400 });
  const s = getSession(cookieFrom(req)) ?? createSession();
  const pkce = makePkce();
  const state = makeState();
  s.pending = { state, verifier: pkce.verifier, redirectUri, createdAt: Date.now() };
  return new Response(null, { status: 302, headers: { Location: authorizeUrl({ state, challenge: pkce.challenge, redirectUri }), "Set-Cookie": setCookieHeader(s.id) } });
}
