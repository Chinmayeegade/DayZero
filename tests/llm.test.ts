import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as agent } from "@/app/api/agent/route";
import { POST as interpret } from "@/app/api/interpret/route";
import { POST as research } from "@/app/api/research/route";
import { POST as vision } from "@/app/api/vision/route";
import { GET as status } from "@/app/api/status/route";
import { buildAgentContext } from "@/engine/agents/context";
import { scenarioConsumer } from "@/engine/scenarios";
import { replay } from "@/engine/simulation";
import { complete, imageBlock, llmModel, LlmUnavailable } from "@/lib/llm";

const { createMessage } = vi.hoisted(() => ({ createMessage: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { create: createMessage } };
  },
}));

const image = "data:image/jpeg;base64,AA==";
const config = scenarioConsumer();
const { state } = replay(config, []);
const investor = state.stakeholders.find((stakeholder) => stakeholder.role === "investor")!;
const context = buildAgentContext(state, config, investor.id);
const prompt = { system: "Ground the reply in the simulation.", messages: [{ role: "user" as const, content: "Hello" }] };
const modelResponse = (text: string) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text: "hidden", thought: true }, { text }] } }],
});

function request(body: unknown) {
  return new Request("http://localhost:3000", { method: "POST", body: JSON.stringify(body) });
}

describe("AI provider selection and route compatibility", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    for (const name of ["DAYZERO_LLM", "DAYZERO_LLM_PROVIDER", "DAYZERO_GEMINI_MODEL", "DAYZERO_MODEL", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) {
      vi.stubEnv(name, undefined);
    }
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    fetchMock.mockReset();
    createMessage.mockReset();
  });

  it("prefers Gemini and reports its model without disclosing the key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    expect(llmModel()).toBe("gemini-3.5-flash-lite");
    vi.stubEnv("DAYZERO_GEMINI_MODEL", "gemini-custom");
    const res = await status(new Request("http://localhost:3000/api/status"));
    const body = await res.text();
    expect(JSON.parse(body)).toMatchObject({ llm: true, llmModel: "gemini-custom" });
    expect(body).not.toContain("test-gemini-key");
  });

  it("honors the off switch even when both providers have keys", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    vi.stubEnv("DAYZERO_LLM", "off");
    expect((await vision(request({ image }))).status).toBe(503);
    await expect(complete(prompt)).rejects.toBeInstanceOf(LlmUnavailable);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createMessage).not.toHaveBeenCalled();
  });

  it("uses the Anthropic SDK, model settings and multimodal message format when selected", async () => {
    vi.stubEnv("DAYZERO_LLM_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "test-anthropic-token");
    createMessage.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "Reply" }] });
    await expect(complete({ ...prompt, messages: [{ role: "user", content: [imageBlock(image)] }] })).resolves.toBe("Reply");
    expect(createMessage).toHaveBeenCalledWith(expect.objectContaining({
      model: "claude-opus-5-5",
      output_config: { effort: "low" },
      fallbacks: "default",
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AA==" } }] }],
    }));
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("DAYZERO_LLM_PROVIDER", undefined);
    vi.stubEnv("GEMINI_API_KEY", undefined);
    expect(llmModel()).toBe("claude-opus-5-5");
  });

  it("keeps an explicitly selected Gemini provider offline if its key is absent", async () => {
    vi.stubEnv("DAYZERO_LLM_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    await expect(complete(prompt)).rejects.toBeInstanceOf(LlmUnavailable);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it("passes alternating stakeholder history and returns visible dialogue", async () => {
    fetchMock.mockResolvedValue(modelResponse("What is your gross margin?"));
    const res = await agent(request({
      context: { ...context, conversation: [{ speaker: "founder", text: "I have a prototype." }, { speaker: investor.id, text: "How is it priced?" }] },
      message: "It costs $40.",
    }));
    expect(await res.json()).toEqual({ reply: "What is your gross margin?", mode: "llm" });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).contents).toEqual([
      { role: "user", parts: [{ text: "I have a prototype." }] },
      { role: "model", parts: [{ text: "How is it priced?" }] },
      { role: "user", parts: [{ text: "It costs $40." }] },
    ]);
  });

  it("sends image evidence and a JSON request through Gemini", async () => {
    fetchMock.mockResolvedValue(modelResponse('{"observed":["Blue lid"]}'));
    const res = await vision(request({ image }));
    expect(await res.json()).toMatchObject({ observed: ["Blue lid"], mode: "llm" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-gemini-key");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      systemInstruction: { parts: [{ text: expect.stringContaining("ONLY what is visible") }] },
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: "AA==" } }, { text: expect.any(String) }] }],
      generationConfig: { maxOutputTokens: 2048, responseMimeType: "application/json" },
    });
  });

  it("validates Gemini action proposals through the existing action schema", async () => {
    fetchMock.mockResolvedValue(modelResponse('{"actions":[{"type":"set_price","priceCents":4999},{"type":"set_price","priceCents":"invalid"}]}'));
    const res = await interpret(request({ text: "Set the price to $49.99", digest: {} }));
    expect(await res.json()).toMatchObject({ actions: [{ type: "set_price", priceCents: 4999 }], mode: "llm" });
  });

  it("reports a refusal through the existing agent fallback status", async () => {
    fetchMock.mockResolvedValue(Response.json({ promptFeedback: { blockReason: "SAFETY" } }));
    const res = await agent(request({ context, message: "Hello" }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "refusal" });
  });

  it("uses Gemini for String extraction while keeping the existing source check", async () => {
    vi.stubEnv("STRING_API_KEY", "test-string-key");
    const url = "https://example.com/bottles";
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith("/search")) return Response.json({ results: [{ url, title: "Bottles", snippet: "Example costs $25." }] });
      if (String(input).endsWith("/fetch")) return Response.json({ data: "Example costs $25." });
      return modelResponse(JSON.stringify({ competitors: [
        { name: "Example", priceUSD: 25, sourceUrl: url },
        { name: "Invented", priceUSD: 20, sourceUrl: "https://example.org" },
      ] }));
    });
    const res = await research(request({ idea: "Reusable bottles" }));
    expect(await res.json()).toMatchObject({
      provider: "string",
      extraction: "llm_from_sources",
      competitors: [{ name: "Example", priceCents: 2500, sourceUrl: url }],
    });
  });

  it("rejects a Gemini quota failure without revealing its body or switching providers", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    fetchMock.mockResolvedValue(new Response("upstream details", { status: 429 }));
    await expect(complete(prompt)).rejects.toThrow(/^Gemini request failed \(429\)$/);
    expect(createMessage).not.toHaveBeenCalled();
  });
});
