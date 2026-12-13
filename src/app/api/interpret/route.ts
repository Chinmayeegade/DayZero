import { z } from "zod";
import { readProviderJson, withProviderQuota } from "@/lib/provider-guard";
import { ActionSchema } from "@/engine/actions";
import { complete, llmAvailable, parseJsonObject } from "@/lib/llm";

const id = z.string().max(100);
const name = z.string().max(180);
const Digest = z.object({
  day: z.number().int().min(1).max(30), archetype: name, businessCashCents: z.number().int(), priceCents: z.number().int(), salesMode: name,
  stakeholders: z.array(z.object({ id, name, role: name })).max(80),
  suppliers: z.array(z.object({ id, name, unitCostCents: z.number().int(), moq: z.number(), leadDays: z.number(), depositPct: z.number() })).max(15),
  openCommitments: z.array(z.object({ id, title: name, day: z.number(), start: z.number(), startLabel: name })).max(80),
  todayBlocks: z.array(z.object({ id, title: name, kind: name, start: z.number(), end: z.number() })).max(70),
  openOffers: z.array(z.object({ id, fromId: id, kind: name, amountCents: z.number(), equityBps: z.number().optional() })).max(35),
  team: z.array(z.object({ id, name, role: name })).max(40),
  unreadMessages: z.array(z.object({ id, fromId: id, subject: name })).max(8),
}).partial();
const Body = z.object({ text: z.string().min(1).max(2000), digest: Digest });

const SYSTEM = `You translate a founder's natural-language decision inside the DAYZERO simulation into structured actions.
Return ONLY a JSON object: {"actions": Action[], "clarification": string | null, "summary": string}.
Use only IDs present in the digest. Money is integer cents. Times are minutes after midnight (7pm = 1140). Days are 1-30.
If the request is ambiguous, impossible, or needs information you don't have, return no actions and a short clarification question.
Never invent stakeholders, offers or blocks. Creative requests that the action set can't express should get a clarification suggesting the closest supported action.
Action types (TypeScript-ish):
transfer_to_business{amountCents} | owner_draw{amountCents} | order_inventory{supplierId,units,expedite} | launch_sales{mode:"in_stock"|"preorder"|"subscription",promisedShipDays?} | pause_sales{} | set_price{priceCents} | run_marketing{channel:"social_ads"|"creator"|"content"|"community",budgetCents} | add_block{kind:"build"|"sales"|"ops"|"rest"|"exercise"|"personal"|"study"|"household",start,end,title?,day?} | move_block{blockId,start} | skip_block{blockId} | delegate_block{blockId,toId} | set_work_mode{mode:"sustainable"|"push"|"crunch"} | set_bedtime{bedtime} | reschedule_commitment{commitmentId,day,start} | cancel_commitment{commitmentId,notify} | request_meeting{stakeholderId,purpose:"pitch"|"interview"|"negotiate"|"catchup"|"demo"|"support",day,start,durationMin} | respond_offer{offerId,response:"accept"|"decline"} | counter_offer{offerId,amountCents,equityBps?} | update_product{name?,addFeature?{name,hours},packaging?,positioning?,note} | hire{stakeholderId?,role:"engineer"|"ops"|"sales"|"designer",weeklyCostCents,hoursPerDay} | let_go{employeeId} | refund_orders{scope:"late"|"all_open"} | reply_message{messageId,text} | set_employment{change:"quit"|"reduce_hours"|"restore_hours"} | note{text}
Each action object must include "type".`;

export async function POST(req: Request) {
  if (!llmAvailable()) return Response.json({ error: "llm_unavailable" }, { status: 503 });
  const raw = await readProviderJson(req, 64_000);
  if ("response" in raw) return raw.response;
  const parsed = Body.safeParse(raw.data);
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  return withProviderQuota(req, async (signal) => {
    try {
      const out = await complete({ signal, system: SYSTEM, messages: [{ role: "user", content: `Digest of the current simulation state:\n${JSON.stringify(parsed.data.digest)}\n\nFounder says: ${parsed.data.text}` }], maxTokens: 2048, effort: "low", responseFormat: "json" });
      const json = parseJsonObject<{ actions?: unknown[]; clarification?: string | null; summary?: string }>(out);
      const actions = (json.actions ?? []).map((a) => ActionSchema.safeParse(a)).filter((r) => r.success).map((r) => r.data).filter((action) => action.type !== "apply_reviewed_market");
      const dropped = (json.actions?.length ?? 0) - actions.length;
      return Response.json({ actions, clarification: json.clarification ?? (dropped && !actions.length ? "I couldn't turn that into a valid action. Could you rephrase?" : null), summary: json.summary ?? "", mode: "llm" });
    } catch {
      console.warn("[interpret] Provider response unavailable");
      return Response.json({ error: "llm_error" }, { status: 502 });
    }
  });
}
