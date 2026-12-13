import { verifyWebhook, type WhopEvent } from "@/lib/whop";
import { persistVerifiedEvent } from "@/lib/whop-store";

export async function POST(req: Request) {
  const raw = await req.text();
  const v = verifyWebhook(req.headers, raw, process.env.WHOP_WEBHOOK_SECRET);
  if (!v.ok) return Response.json({ error: v.reason }, { status: v.reason === "no_secret" ? 503 : 401 });
  let event: WhopEvent;
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid webhook payload");
    event = body;
  } catch { return Response.json({ error: "bad_json" }, { status: 400 }); }
  try {
    const result = await persistVerifiedEvent(v.id, event);
    return Response.json({ received: true, duplicate: result.duplicate });
  } catch { return Response.json({ error: "entitlement_store_unavailable" }, { status: 503 }); }
}
