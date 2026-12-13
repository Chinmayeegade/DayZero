import { BiltAccessNotEnabled, BiltNotConnected, BiltRateLimited, listTools } from "@/lib/bilt/mcp";
import { cookieFrom, getSession } from "@/lib/bilt/session";

export async function GET(req: Request) {
  const s = getSession(cookieFrom(req));
  if (!s?.tokens) return Response.json({ error: "not_connected" }, { status: 401 });
  try {
    return Response.json({ tools: await listTools(s) });
  } catch (e) {
    if (e instanceof BiltAccessNotEnabled) return Response.json({ error: "access_not_enabled" }, { status: 403 });
    if (e instanceof BiltRateLimited) return Response.json({ error: "rate_limited" }, { status: 429 });
    if (e instanceof BiltNotConnected) return Response.json({ error: "not_connected" }, { status: 401 });
    return Response.json({ error: "mcp_error" }, { status: 502 });
  }
}
