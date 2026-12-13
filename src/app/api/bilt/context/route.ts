import { z } from "zod";
import { BiltAccessNotEnabled, BiltNotConnected, BiltRateLimited, callReadTool, listTools } from "@/lib/bilt/mcp";
import { BiltPolicyError } from "@/lib/bilt/policy";
import { cookieFrom, getSession } from "@/lib/bilt/session";

const Body = z.object({ tools: z.array(z.string().max(100)).min(1).max(8) });

/**
 * Calls up to 8 read-only tools the member explicitly selected (consent per tool) and returns results
 * for review in the browser. Results are not stored server-side beyond this request.
 */
export async function POST(req: Request) {
  const s = getSession(cookieFrom(req));
  if (!s?.tokens) return Response.json({ error: "not_connected" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  try {
    const available = await listTools(s);
    const results: Record<string, unknown> = {};
    for (const name of parsed.data.tools) {
      const t = available.find((x) => x.name === name);
      if (!t) { results[name] = { ok: false, error: "unknown_tool" }; continue; }
      if (!t.readOnly) { results[name] = { ok: false, error: "blocked_write_tool" }; continue; }
      const schema = t.inputSchema as { required?: string[] } | undefined;
      if (schema?.required?.length) { results[name] = { ok: false, error: `needs arguments: ${schema.required.join(", ")}` }; continue; }
      const r = await callReadTool(s, name, {});
      results[name] = r.ok ? { ok: true, data: r.payload } : { ok: false, error: r.error };
    }
    return Response.json({ results, importedAt: new Date().toISOString() });
  } catch (e) {
    if (e instanceof BiltPolicyError) return Response.json({ error: "blocked_write_tool" }, { status: 403 });
    if (e instanceof BiltAccessNotEnabled) return Response.json({ error: "access_not_enabled" }, { status: 403 });
    if (e instanceof BiltRateLimited) return Response.json({ error: "rate_limited" }, { status: 429 });
    if (e instanceof BiltNotConnected) return Response.json({ error: "not_connected" }, { status: 401 });
    return Response.json({ error: "mcp_error" }, { status: 502 });
  }
}
