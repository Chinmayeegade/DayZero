"use client";

import { ProfileSchema, type Action } from "@/engine/actions";
import { buildAgentContext } from "@/engine/agents/context";
import { offlineReply } from "@/engine/agents/offline";
import { interpretRules, type Interpretation } from "@/engine/nl";
import { hhmm } from "@/engine/time";
import type { ConversationTurn, ProductProfile, SimConfig, SimState } from "@/engine/types";

const tid = () => `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export async function inspectProduct({ image, notes, source, cfg, llm, signal }: {
  image: string; notes: string; source: ProductProfile["source"]; cfg: SimConfig; llm: boolean; signal?: AbortSignal;
}): Promise<ProductProfile> {
  const capturedAt = new Date().toISOString();
  const imageDataUrl = image.length <= 400_000 ? image : await downscale(image, 640, 0.7);
  const common = { source, capturedAt, imageDataUrl };
  if (llm) {
    try {
      const res = await fetch("/api/vision", {
        method: "POST", headers: { "content-type": "application/json" }, signal,
        body: JSON.stringify({ image, notes: notes.slice(0, 2000), productName: cfg.business.product.slice(0, 200), archetype: cfg.business.archetype }),
      });
      if (res.ok) return ProfileSchema.parse({ ...(await res.json()), ...common, analyzer: "vision_model" });
    } catch { /* Manual evidence keeps the image without claiming observations. */ }
  }
  const claims = notes.split("\n").map((line) => line.trim().slice(0, 400)).filter(Boolean).slice(0, 20);
  return ProfileSchema.parse({
    ...common, analyzer: "manual", observed: [], claims, intendedUse: "", design: [], specs: [], questions: [], unverified: claims,
    limitations: [llm ? "Visual analysis was unavailable. The frame was recorded without visual observations." : "Manual record. No automated visual analysis was run."],
  });
}

/** One exchange with an agent. Uses the LLM when configured; otherwise the deterministic offline agent. */
export async function talkTo(opts: { state: SimState; cfg: SimConfig; agentId: string; history: ConversationTurn[]; text: string; image?: string; llm: boolean; panel?: boolean; publicDiscussion?: string; signal?: AbortSignal }): Promise<{ founder: ConversationTurn; reply: ConversationTurn; error?: string }> {
  const { state, cfg, agentId, history, text, image, llm, panel, publicDiscussion, signal } = opts;
  const at = new Date().toISOString();
  const ctx = buildAgentContext(state, cfg, agentId, history);
  // Personal characters may know exact household totals. Keep their dialogue and history local.
  const external = llm && ctx.agent.kind === "business";
  const founder: ConversationTurn = { id: tid(), day: state.day, speaker: "founder", text, at, mode: external ? "llm" : "offline", imageRef: image ? "product" : undefined };
  if (external) {
    try {
      const r = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ context: ctx, message: text, image, panel, publicDiscussion }), signal });
      if (r.ok) {
        const j = await r.json();
        return { founder, reply: { id: tid(), day: state.day, speaker: agentId, text: j.reply, at: new Date().toISOString(), mode: "llm" } };
      }
      const err = (await r.json().catch(() => ({}))).error ?? r.status;
      const reply = offlineReply(ctx, text);
      return { founder, reply: { id: tid(), day: state.day, speaker: agentId, text: reply, at: new Date().toISOString(), mode: "offline" }, error: `AI agent unavailable (${err}); answered by the offline agent.` };
    } catch {
      if (!signal?.aborted) {
        return { founder, reply: { id: tid(), day: state.day, speaker: agentId, text: offlineReply(ctx, text), at: new Date().toISOString(), mode: "offline" }, error: "The AI service could not be reached. The offline agent answered." };
      }
    }
  }
  return { founder, reply: { id: tid(), day: state.day, speaker: agentId, text: offlineReply(ctx, text), at: new Date().toISOString(), mode: "offline" } };
}

/** Compact, id-bearing description of the world for the LLM interpreter. */
export function digest(s: SimState, cfg: SimConfig) {
  return {
    day: s.day,
    archetype: cfg.business.archetype,
    businessCashCents: s.business.balance,
    priceCents: s.priceCents,
    salesMode: s.product.salesMode,
    stakeholders: s.stakeholders.map((x) => ({ id: x.id, name: x.name, role: x.role })),
    suppliers: s.stakeholders.filter((x) => x.supplier).map((x) => ({ id: x.id, name: x.name, ...x.supplier })),
    openCommitments: s.commitments.filter((c) => c.status === "pending" && c.day >= s.day && c.day <= s.day + 10).map((c) => ({ id: c.id, title: c.title, day: c.day, start: c.start, startLabel: hhmm(c.start) })),
    todayBlocks: s.blocks.filter((b) => b.day === s.day && b.status === "planned").map((b) => ({ id: b.id, title: b.title, kind: b.kind, start: b.start, end: b.end })),
    openOffers: s.offers.filter((o) => o.status === "open").map((o) => ({ id: o.id, fromId: o.fromId, kind: o.kind, amountCents: o.amountCents, equityBps: o.equityBps })),
    team: s.team.map((t) => ({ id: t.id, name: t.name, role: t.role })),
    unreadMessages: s.messages.filter((m) => !m.handled && m.fromId !== "system").slice(-8).map((m) => ({ id: m.id, fromId: m.fromId, subject: m.subject })),
  };
}

export async function interpret(text: string, s: SimState, cfg: SimConfig, llm: boolean): Promise<Interpretation> {
  const rules = interpretRules(text, s, cfg);
  if (!llm) return rules;
  // Prefer deterministic rules when they produce a confident action; otherwise ask the LLM.
  if (rules.actions.length && !rules.clarification) return rules;
  try {
    const r = await fetch("/api/interpret", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, digest: digest(s, cfg) }) });
    if (!r.ok) return { ...rules, notice: r.status === 429 ? "AI reached its usage limit. The local rules evaluated this request." : "AI interpretation was unavailable. The local rules evaluated this request." };
    const j = await r.json();
    return { actions: j.actions as Action[], clarification: j.clarification ?? undefined, summary: j.summary ?? "", mode: "llm" };
  } catch {
    return { ...rules, notice: "AI interpretation was unavailable. The local rules evaluated this request." };
  }
}

/** Downscale an image to keep localStorage usage sane (~50–120 KB). */
export async function downscale(dataUrl: string, max = 640, quality = 0.78): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

export function describeAction(a: Action, s: SimState): string {
  const name = (id: string) => s.stakeholders.find((x) => x.id === id)?.name ?? id;
  const $ = (c: number) => `$${(c / 100).toLocaleString()}`;
  switch (a.type) {
    case "transfer_to_business": return `Move ${$(a.amountCents)} from personal savings into the business`;
    case "owner_draw": return `Pay yourself ${$(a.amountCents)} from the business`;
    case "order_inventory": return `Order ${a.units} units from ${name(a.supplierId)}${a.expedite ? " (expedited)" : ""}`;
    case "launch_sales": return a.mode === "preorder" ? `Open preorders promising shipment in ${a.promisedShipDays ?? 14} days` : a.mode === "subscription" ? "Launch paid subscriptions" : "Start selling from inventory";
    case "pause_sales": return "Pause sales";
    case "set_price": return `Change price to ${$(a.priceCents)}`;
    case "run_marketing": return `Spend ${$(a.budgetCents)} on ${a.channel.replace("_", " ")}`;
    case "add_block": return `Schedule ${a.title ?? a.kind} ${hhmm(a.start)}–${hhmm(a.end)}${a.day && a.day !== s.day ? ` on Day ${a.day}` : ""}`;
    case "move_block": return `Move "${s.blocks.find((b) => b.id === a.blockId)?.title}" to ${hhmm(a.start)}`;
    case "skip_block": return `Skip "${s.blocks.find((b) => b.id === a.blockId)?.title}"`;
    case "delegate_block": return `Delegate "${s.blocks.find((b) => b.id === a.blockId)?.title}"`;
    case "set_work_mode": return `Switch to ${a.mode} work mode`;
    case "set_bedtime": return `Go to bed at ${hhmm(a.bedtime)}`;
    case "reschedule_commitment": { const c = s.commitments.find((x) => x.id === a.commitmentId); return `Ask to move "${c?.title}" to Day ${a.day} at ${hhmm(a.start)}`; }
    case "cancel_commitment": { const c = s.commitments.find((x) => x.id === a.commitmentId); return `Cancel "${c?.title}"${a.notify ? " and let them know" : " without notice"}`; }
    case "request_meeting": return `${a.purpose[0].toUpperCase() + a.purpose.slice(1)} with ${name(a.stakeholderId)} — Day ${a.day}, ${hhmm(a.start)}`;
    case "respond_offer": { const o = s.offers.find((x) => x.id === a.offerId); return `${a.response === "accept" ? "Accept" : "Decline"} ${name(o?.fromId ?? "")}'s ${o?.kind} offer`; }
    case "counter_offer": return `Counter at ${$(a.amountCents)}${a.equityBps ? ` for ${(a.equityBps / 100).toFixed(1)}%` : ""}`;
    case "update_product": return a.note;
    case "hire": return `Hire ${a.stakeholderId ? name(a.stakeholderId) : `a ${a.role}`} at ${$(a.weeklyCostCents)}/week`;
    case "let_go": return "End a team member's engagement";
    case "refund_orders": return a.scope === "late" ? "Refund all late orders" : "Refund all open orders";
    case "reply_message": return `Reply: “${a.text.slice(0, 60)}”`;
    case "set_employment": return a.change === "quit" ? "Quit your job" : a.change === "reduce_hours" ? "Negotiate reduced hours at work" : "Return to full hours";
    case "note": return `Journal: ${a.text.slice(0, 60)}`;
    case "record_evidence": return "Record product evidence";
    case "apply_reviewed_housing": return a.costs ? "Apply reviewed housing costs" : "Restore onboarding housing costs";
    case "apply_reviewed_market": return a.snapshot ? "Approve public market evidence" : "Remove public market evidence";
    case "end_day": return "End the day";
  }
}
