import { whopConfigured } from "@/lib/whop";
import { readEntitlement } from "@/lib/whop-store";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("installId") ?? "";
  if (!/^[a-z0-9-]{8,64}$/.test(id)) return Response.json({ error: "bad_request" }, { status: 400 });
  const configured = whopConfigured();
  try {
    return Response.json({ configured, premium: await readEntitlement(id), source: "verified_webhook" });
  } catch {
    return Response.json({ configured, premium: false, source: "unavailable" }, { status: 503 });
  }
}
