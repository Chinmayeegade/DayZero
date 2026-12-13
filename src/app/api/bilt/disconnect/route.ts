import { clearCookieHeader, cookieFrom, destroySession } from "@/lib/bilt/session";

/** Deletes tokens and any server-side data for this session. Imported data in the browser is deleted client-side. */
export async function POST(req: Request) {
  const id = cookieFrom(req);
  if (id) destroySession(id);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearCookieHeader() } });
}
