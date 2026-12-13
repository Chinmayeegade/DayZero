import { CheckoutError, getCheckoutSession } from "@/lib/bilt/checkout";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("sessionId") ?? "";
  try {
    return Response.json(await getCheckoutSession(id));
  } catch (e) {
    if (e instanceof CheckoutError) return Response.json({ error: e.code, message: e.message }, { status: e.status });
    return Response.json({ error: "unknown" }, { status: 500 });
  }
}
