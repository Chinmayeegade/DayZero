import { z } from "zod";
import { createCheckout, WhopError } from "@/lib/whop";

const Body = z.object({ installId: z.string().regex(/^[a-z0-9-]{8,64}$/) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  try {
    return Response.json(await createCheckout(parsed.data.installId, `${new URL(req.url).origin}/pricing?whop=return`));
  } catch (e) {
    if (e instanceof WhopError) return Response.json({ error: e.code, message: e.message }, { status: e.status });
    return Response.json({ error: "unknown" }, { status: 500 });
  }
}
