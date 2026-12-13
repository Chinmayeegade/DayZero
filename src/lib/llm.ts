import "server-only";
import Anthropic from "@anthropic-ai/sdk";

const FALLBACK_OK = new Set(["claude-opus-5-5", "claude-fable-5-2", "claude-fable-5-1", "claude-opus-5", "claude-sonnet-5-5"]);

function configuredProvider() {
  // Hosts such as Netlify (AI Gateway) may inject ANTHROPIC_API_KEY automatically and bill the account.
  // DAYZERO_LLM=off forces the labeled offline agents regardless of injected credentials.
  if (process.env.DAYZERO_LLM === "off") return;
  const provider = process.env.DAYZERO_LLM_PROVIDER;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if ((!provider || provider === "gemini") && apiKey) {
    return { name: "gemini" as const, model: process.env.DAYZERO_GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite", apiKey };
  }
  if ((!provider || provider === "anthropic") && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)) {
    return { name: "anthropic" as const, model: process.env.DAYZERO_MODEL || "claude-opus-5-5" };
  }
}

export function llmModel() {
  return configuredProvider()?.model;
}

export function llmAvailable() {
  return Boolean(llmModel());
}

let client: Anthropic | null = null;
function getClient() {
  if (!client) client = new Anthropic({ timeout: 45_000, maxRetries: 1 });
  return client;
}

export class LlmUnavailable extends Error {}
export class LlmRefusal extends Error {}

type ImageMimeType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";
type ImagePart = { type: "image"; mimeType: ImageMimeType; data: string };
type PdfPart = { type: "document"; mimeType: "application/pdf"; data: string };
export type LlmContent = ({ type: "text"; text: string } | ImagePart | PdfPart)[];

interface Completion {
  system: string;
  messages: { role: "user" | "assistant"; content: string | LlmContent }[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
  responseFormat?: "json";
  responseSchema?: object;
  signal?: AbortSignal;
}

async function completeAnthropic(model: string, opts: Completion) {
  const res = await getClient().beta.messages.create({
    model,
    max_tokens: opts.maxTokens ?? 2048,
    system: opts.system,
    messages: opts.messages.map(({ role, content }) => ({
      role,
      content: typeof content === "string" ? content : content.map((part): Anthropic.Beta.Messages.BetaContentBlockParam => {
        if (part.type === "text") return part;
        if (part.type === "document") return { type: "document", source: { type: "base64", media_type: part.mimeType, data: part.data } };
        return { type: "image", source: { type: "base64", media_type: part.mimeType, data: part.data } };
      }),
    })),
    output_config: { effort: opts.effort ?? "low" },
    ...(FALLBACK_OK.has(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  }, ...(opts.signal ? [{ signal: opts.signal }] : []));
  if (res.stop_reason === "refusal") throw new LlmRefusal("The model declined this request");
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
}

interface GeminiResponse {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}

const GEMINI_REFUSALS = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT", "IMAGE_RECITATION"]);

async function completeGemini(model: string, apiKey: string, opts: Completion) {
  const started = performance.now();
  let status: number | undefined;
  try {
    const timeout = AbortSignal.timeout(45_000);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      redirect: "error",
      signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: opts.messages.map(({ role, content }) => ({
          role: role === "assistant" ? "model" : "user",
          parts: typeof content === "string" ? [{ text: content }] : content.map((part) =>
            part.type === "text" ? { text: part.text } : { inlineData: { mimeType: part.mimeType, data: part.data } }),
        })),
        generationConfig: {
          maxOutputTokens: opts.maxTokens ?? 2048,
          ...(opts.responseFormat === "json" ? { responseMimeType: "application/json" } : {}),
          ...(opts.responseSchema ? { responseJsonSchema: opts.responseSchema } : {}),
        },
      }),
    });
    status = res.status;
    if (!res.ok) throw new Error(`Gemini request failed (${res.status})`);
    const result: GeminiResponse = await res.json().catch(() => { throw new Error("Invalid Gemini response"); });
    const candidate = result.candidates?.[0];
    const reason = candidate?.finishReason;
    if (result.promptFeedback?.blockReason || (reason && GEMINI_REFUSALS.has(reason))) {
      throw new LlmRefusal("The model declined this request");
    }
    if (reason && reason !== "STOP" && (reason !== "MAX_TOKENS" || opts.responseFormat === "json")) {
      throw new Error("Gemini generation ended without a complete response");
    }
    return candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? "").join("") ?? "";
  } finally {
    if (process.env.NODE_ENV === "production") console.info("[dayzero:gemini]", { status, durationMs: Math.round(performance.now() - started), aborted: opts.signal?.aborted ?? false });
  }
}

export async function complete(opts: Completion): Promise<string> {
  const provider = configuredProvider();
  if (!provider) throw new LlmUnavailable("No AI provider configured");
  const output = provider.name === "gemini"
    ? await completeGemini(provider.model, provider.apiKey, opts)
    : await completeAnthropic(provider.model, opts);
  const text = output.trim();
  if (!text) throw new Error("The model returned no text");
  return text;
}

/** Extracts the first JSON object from a model reply. */
export function parseJsonObject<T = unknown>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in model output");
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    throw new Error("Invalid JSON object in model output");
  }
}

export function imageBlock(dataUrl: string): ImagePart {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
  if (!m) throw new Error("Unsupported image format");
  return { type: "image", mimeType: m[1] as ImageMimeType, data: m[2] };
}

export function pdfBlock(dataUrl: string): PdfPart {
  const match = dataUrl.match(/^data:application\/pdf;base64,(JVBERi0[A-Za-z0-9+/]*={0,2})$/);
  if (!match) throw new Error("Unsupported PDF format");
  return { type: "document", mimeType: "application/pdf", data: match[1] };
}
