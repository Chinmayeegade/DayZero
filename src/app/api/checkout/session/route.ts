import { z } from "zod";
import { CheckoutError, createCheckoutSession } from "@/lib/bilt/checkout";

const Body = z.object({ lines: z.array(z.object({ skuId: z.string().max(255), quantity: z.number().int() })).max(20), simId: z.string().max(80).optional(), requestId: z.uuid().optional() });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request", message: "Invalid cart." }, { status: 400 });
  const origin = new URL(req.url).origin;
  const okOrigin = /^http:\/\/localhost(:\d+)?$/.test(origin) || origin.startsWith("https://");
  if (!okOrigin) return Response.json({ error: "bad_origin", message: "Checkout redirects must be https or localhost." }, { status: 400 });
  try {
    const s = await createCheckoutSession(parsed.data.lines, { success: `${origin}/sim?checkout=success#launch`, cancel: `${origin}/sim?checkout=cancel#launch`, expired: `${origin}/sim?checkout=expired#launch` }, { source: "dayzero_launch_plan", simId: parsed.data.simId ?? "" }, parsed.data.requestId);
    return Response.json(s);
  } catch (e) {
    if (e instanceof CheckoutError) return Response.json({ error: e.code, message: e.message }, { status: e.status });
    return Response.json({ error: "unknown", message: "Checkout failed." }, { status: 500 });
  }
}
