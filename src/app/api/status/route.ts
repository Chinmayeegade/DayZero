import { llmModel } from "@/lib/llm";
import { providerRequestsEnabled } from "@/lib/provider-guard";
import { checkoutConfigured } from "@/lib/bilt/checkout";
import { whopConfigured } from "@/lib/whop";

/** Reports integration availability and the selected model name. */
export async function GET(request: Request) {
  const host = new URL(request.url).host;
  const enabled = providerRequestsEnabled();
  const model = enabled ? llmModel() : undefined;
  return Response.json({
    llm: Boolean(model),
    llmModel: model,
    string: enabled && Boolean(process.env.STRING_API_KEY),
    stringPreview: process.env.NODE_ENV === "development" && !process.env.STRING_API_KEY,
    biltCheckout: checkoutConfigured(),
    // App-side Bilt OAuth only works on the approved localhost redirect.
    biltMcpLocal: /^(localhost|127\.0\.0\.1):45454$/.test(host),
    whop: whopConfigured(),
  });
}
