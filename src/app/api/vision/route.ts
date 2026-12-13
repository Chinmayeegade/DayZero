import { z } from "zod";
import { readProviderJson, withProviderQuota } from "@/lib/provider-guard";
import { complete, imageBlock, llmAvailable, parseJsonObject } from "@/lib/llm";

const Body = z.object({ image: z.string().max(1_500_000), notes: z.string().max(2000).default(""), productName: z.string().max(200).default(""), archetype: z.string().max(40).default("") });

const SYSTEM = `You inspect product evidence for DAYZERO, a founder simulation. Describe ONLY what is visible.
Return ONLY JSON: {"observed": string[], "claims": string[], "intendedUse": string, "design": string[], "specs": string[], "questions": string[], "limitations": string[], "unverified": string[]}.
- observed: concrete visible facts (shape, colors, visible parts, text on packaging, UI elements on a screenshot).
- claims: statements the founder made in their notes (verbatim-ish), not things you inferred.
- specs: only specs visibly printed or stated by the founder (mark founder-stated ones "(founder-stated)").
- questions: what a skeptical customer, investor or engineer would ask to see next (other angles, demonstrations, test data).
- limitations: what this image cannot establish — e.g. materials, durability, leak-proofing, internal mechanisms, safety, manufacturing quality, real usage.
- unverified: founder claims or assumptions that need external evidence.
Never claim to verify materials, durability, safety, certifications or internal mechanisms from an image.`;

export async function POST(req: Request) {
  if (!llmAvailable()) return Response.json({ error: "llm_unavailable" }, { status: 503 });
  const raw = await readProviderJson(req, 1_550_000);
  if ("response" in raw) return raw.response;
  const parsed = Body.safeParse(raw.data);
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  let img;
  try { img = imageBlock(parsed.data.image); } catch { return Response.json({ error: "bad_image" }, { status: 400 }); }
  return withProviderQuota(req, async (signal) => {
    try {
      const out = await complete({ signal, system: SYSTEM, messages: [{ role: "user", content: [img, { type: "text", text: `Product: ${parsed.data.productName} (${parsed.data.archetype}). Founder notes: ${parsed.data.notes || "(none)"}` }] }], maxTokens: 2048, effort: "low", responseFormat: "json" });
      const j = parseJsonObject<Record<string, unknown>>(out);
      const arr = (k: string) => (Array.isArray(j[k]) ? (j[k] as unknown[]).map(String).slice(0, 12) : []);
      return Response.json({ observed: arr("observed"), claims: arr("claims"), intendedUse: String(j.intendedUse ?? ""), design: arr("design"), specs: arr("specs"), questions: arr("questions"), limitations: arr("limitations"), unverified: arr("unverified"), mode: "llm" });
    } catch {
      console.warn("[vision] Provider response unavailable");
      return Response.json({ error: "llm_error" }, { status: 502 });
    }
  });
}
