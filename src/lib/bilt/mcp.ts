import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { BILT, refresh } from "./oauth";
import { assertReadOnly, isReadOnlyTool } from "./policy";
import { redact } from "./redact";
import { takeRateSlot, type BiltSession } from "./session";

export class BiltAccessNotEnabled extends Error {}
export class BiltRateLimited extends Error {}
export class BiltNotConnected extends Error {}

async function ensureFreshToken(s: BiltSession) {
  if (!s.tokens) throw new BiltNotConnected("Not connected");
  if (Date.now() < s.tokens.expiresAt - 30_000) return s.tokens.accessToken;
  if (!s.tokens.refreshToken || (s.tokens.refreshExpiresAt && Date.now() > s.tokens.refreshExpiresAt)) {
    s.tokens = undefined;
    throw new BiltNotConnected("Session expired — reconnect Bilt");
  }
  s.tokens = await refresh(s.tokens.refreshToken);
  return s.tokens.accessToken;
}

async function withClient<T>(s: BiltSession, fn: (c: Client) => Promise<T>): Promise<T> {
  if (s.accessNotEnabled) throw new BiltAccessNotEnabled("This Bilt account doesn't have hackathon MCP access enabled.");
  const token = await ensureFreshToken(s);
  const transport = new StreamableHTTPClientTransport(new URL(BILT.mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  const client = new Client({ name: "dayzero", version: "0.1.0" });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}

export interface ToolInfo { name: string; description: string; readOnly: boolean; inputSchema: unknown }

export async function listTools(s: BiltSession): Promise<ToolInfo[]> {
  if (!takeRateSlot(s)) throw new BiltRateLimited("Rate limit reached; try again in a minute.");
  return withClient(s, async (c) => {
    const r = await c.listTools();
    return r.tools.map((t) => ({ name: t.name, description: t.description ?? "", readOnly: isReadOnlyTool(t.name, t.annotations), inputSchema: t.inputSchema }));
  });
}

/** Detects both MCP-level errors (isError) and tool payloads that report success:false. */
export function interpretToolResult(r: { isError?: boolean; content?: unknown; structuredContent?: unknown }) {
  const texts = Array.isArray(r.content) ? (r.content as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text ?? "") : [];
  let payload: unknown = r.structuredContent;
  if (payload === undefined && texts.length) {
    try { payload = JSON.parse(texts.join("")); } catch { payload = texts.join("\n"); }
  }
  const blob = JSON.stringify(payload ?? "");
  if (/ACCESS_NOT_ENABLED/.test(blob)) return { ok: false as const, accessNotEnabled: true, error: "ACCESS_NOT_ENABLED", payload };
  const p = payload as { success?: boolean; error?: unknown } | undefined;
  if (r.isError) return { ok: false as const, accessNotEnabled: false, error: texts.join(" ").slice(0, 300) || "tool_error", payload };
  if (p && typeof p === "object" && p.success === false) return { ok: false as const, accessNotEnabled: false, error: String((p.error as { message?: string })?.message ?? p.error ?? "success:false"), payload };
  return { ok: true as const, accessNotEnabled: false, payload };
}

export async function callReadTool(s: BiltSession, name: string, args: Record<string, unknown> = {}, annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }) {
  assertReadOnly(name, annotations);
  if (!takeRateSlot(s)) throw new BiltRateLimited("Rate limit reached; try again in a minute.");
  return withClient(s, async (c) => {
    const r = await c.callTool({ name, arguments: args });
    const out = interpretToolResult(r as never);
    if (out.accessNotEnabled) {
      s.accessNotEnabled = true; // never retry this account
      throw new BiltAccessNotEnabled("This Bilt account doesn't have hackathon MCP access enabled.");
    }
    if (!out.ok) console.warn(`[bilt] ${name} failed: ${redact(out.error)}`);
    return out;
  });
}
