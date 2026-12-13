import { cookieFrom, getSession } from "@/lib/bilt/session";

export async function GET(req: Request) {
  const s = getSession(cookieFrom(req));
  return Response.json({ connected: Boolean(s?.tokens), expiresAt: s?.tokens?.expiresAt ?? null, accessNotEnabled: Boolean(s?.accessNotEnabled), hasImport: Boolean(s?.imported) });
}
