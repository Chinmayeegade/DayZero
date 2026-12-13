import { exchangeCode, stateMatches } from "@/lib/bilt/oauth";
import { redact } from "@/lib/bilt/redact";
import { cookieFrom, getSession } from "@/lib/bilt/session";

/** OAuth redirect target: http://localhost:45454/callback */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const s = getSession(cookieFrom(req));
  const back = (q: string) => new Response(null, { status: 302, headers: { Location: `/sim?bilt=${q}#bilt` } });
  if (url.searchParams.get("error")) return back("denied");
  if (!s?.pending) return back("no_session");
  const ok = stateMatches(s.pending.state, url.searchParams.get("state"));
  const pending = s.pending;
  s.pending = undefined; // single use
  if (!ok || Date.now() - pending.createdAt > 10 * 60_000) return back("bad_state");
  const code = url.searchParams.get("code");
  if (!code) return back("no_code");
  try {
    s.tokens = await exchangeCode(code, pending.verifier, pending.redirectUri);
    s.accessNotEnabled = false;
    return back("connected");
  } catch (e) {
    console.warn("[bilt] token exchange failed:", redact(e instanceof Error ? e.message : String(e)));
    return back("token_error");
  }
}
