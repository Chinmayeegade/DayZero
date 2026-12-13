import type { Action } from "./actions";
import { dollars } from "./money";
import { hm, weekday } from "./time";
import type { SimConfig, SimState, Stakeholder } from "./types";

export interface Interpretation {
  actions: Action[];
  clarification?: string;
  summary: string;
  mode: "rules" | "llm";
  notice?: string;
}

const money = (t: string): number | null => {
  const m = t.match(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?/i) ?? t.match(/(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?\s*(?:dollars|usd|bucks)/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) ? dollars(n) : null;
};

export function parseTime(t: string): number | null {
  if (/\bnoon\b/i.test(t)) return hm(12);
  if (/\bmidnight\b/i.test(t)) return hm(24);
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\b/i) ?? t.match(/\bat\s+(\d{1,2}):(\d{2})\b/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const ap = (m[3] ?? "").toLowerCase().replace(/\./g, "");
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 27 || min > 59) return null;
  // early-morning hours after midnight are expressed past 24:00 for bedtimes
  return h * 60 + min;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function parseDay(t: string, s: SimState, cfg: SimConfig): number | null {
  const m = t.match(/\bday\s+(\d{1,2})\b/i);
  if (m) return parseInt(m[1], 10);
  if (/\btomorrow\b/i.test(t)) return s.day + 1;
  if (/\btoday|tonight|this (morning|afternoon|evening)\b/i.test(t)) return s.day;
  const wd = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`, "i").test(t));
  if (wd >= 0) for (let d = s.day + 1; d <= s.day + 7; d++) if (weekday(cfg.startDate, d) === wd) return d;
  return null;
}

function findPerson(t: string, s: SimState): Stakeholder | null {
  const lower = t.toLowerCase();
  let best: { st: Stakeholder; score: number } | null = null;
  for (const st of s.stakeholders) {
    const words = st.name.toLowerCase().replace(/[()]/g, "").split(/\s+/).filter((w) => w.length > 2 && !["the", "and", "co.", "inc"].includes(w));
    let score = words.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(lower)).length;
    if (new RegExp(`\\b${st.role}\\b`).test(lower)) score += 0.5;
    if (score > 0 && (!best || score > best.score)) best = { st, score };
  }
  return best?.st ?? null;
}

function findCommitment(t: string, s: SimState) {
  const lower = t.toLowerCase();
  const open = s.commitments.filter((c) => c.status === "pending" && c.day >= s.day);
  const scored = open.map((c) => {
    const words = c.title.toLowerCase().split(/[^a-z']+/).filter((w) => w.length > 3);
    const st = s.stakeholders.find((x) => x.id === c.stakeholderId);
    let score = words.filter((w) => lower.includes(w.replace(/'s$/, ""))).length;
    if (st && lower.includes(st.name.toLowerCase().split(" ")[0])) score += 1;
    score -= (c.day - s.day) * 0.05;
    return { c, score };
  }).filter((x) => x.score > 0.5).sort((a, b) => b.score - a.score);
  return scored[0]?.c ?? null;
}

function findBlock(t: string, s: SimState) {
  const lower = t.toLowerCase();
  const scored = s.blocks.filter((b) => b.day === s.day && b.status === "planned").map((b) => ({ b, score: b.title.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && lower.includes(w)).length + (lower.includes(b.kind) ? 1 : 0) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return scored[0]?.b ?? null;
}

/** Rule-based interpreter. Produces *proposed* actions; the engine validates them before anything changes. */
export function interpretRules(text: string, s: SimState, cfg: SimConfig): Interpretation {
  const t = text.trim();
  const L = t.toLowerCase();
  const actions: Action[] = [];
  const R = (summary: string, clarification?: string): Interpretation => ({ actions, summary, clarification, mode: "rules" });
  const amt = money(t);
  const time = parseTime(t);
  const day = parseDay(t, s, cfg);

  if (/\b(transfer|move|put|invest)\b.*\b(into|to|in)\b.*\b(business|company|startup)\b/i.test(L)) {
    if (!amt) return R("Transfer savings into the business", "How much do you want to move from personal savings into the business?");
    actions.push({ type: "transfer_to_business", amountCents: amt });
    return R("Move savings into the business");
  }
  if (/\b(pay myself|owner draw|take out|withdraw)\b/i.test(L)) {
    if (!amt) return R("Owner draw", "How much do you want to pay yourself from the business?");
    actions.push({ type: "owner_draw", amountCents: amt });
    return R("Pay yourself from the business");
  }
  if (/\b(order|manufactur|produce|make)\b.*\b(\d+)\s*(units|bottles|pieces|pcs)?/i.test(L) && cfg.business.archetype !== "tech") {
    const units = parseInt(L.match(/\b(\d{2,6})\b/)?.[1] ?? "0", 10);
    const domestic = /\b(domestic|keystone|local|us|usa|pennsylvania)\b/i.test(L);
    const overseas = /\b(overseas|china|lianfa|ningbo|cheap)\b/i.test(L);
    if (!units) return R("Order inventory", "How many units?");
    if (!domestic && !overseas) return R("Order inventory", `From which supplier — Lianfa (overseas, $18/unit, MOQ 500, ~12 days) or Keystone (domestic, $27/unit, MOQ 100, ~5 days)?`);
    actions.push({ type: "order_inventory", supplierId: domestic ? "sup_domestic" : "sup_overseas", units, expedite: /\b(rush|expedite|fast)\b/i.test(L) });
    return R(`Order ${units} units`);
  }
  if (/\b(pre-?order)/i.test(L) && /\b(launch|open|start|take|run)\b/i.test(L)) {
    const days = parseInt(L.match(/(\d{1,2})\s*(days|day)/)?.[1] ?? "0", 10) || (L.match(/(\d)\s*weeks?/) ? parseInt(L.match(/(\d)\s*weeks?/)![1], 10) * 7 : 0);
    actions.push({ type: "launch_sales", mode: "preorder", promisedShipDays: days || 14 });
    return R(`Open preorders${days ? ` shipping in ${days} days` : " (14-day promise)"}`);
  }
  if (/\b(launch|start selling|go live|open (the )?(store|shop))\b/i.test(L)) {
    actions.push({ type: "launch_sales", mode: cfg.business.archetype === "tech" ? "subscription" : "in_stock" });
    return R("Launch sales");
  }
  if (/\b(price|charge|reprice)\b/i.test(L) && amt) {
    actions.push({ type: "set_price", priceCents: amt });
    return R("Change the price");
  }
  if (/\b(ads?|advertis|marketing|campaign|influencer|creator|promot)\b/i.test(L)) {
    if (!amt) return R("Run marketing", "What budget should this campaign have?");
    const channel = /influencer|creator/.test(L) ? "creator" : /content|blog|seo/.test(L) ? "content" : /community|reddit|discord|forum/.test(L) ? "community" : "social_ads";
    actions.push({ type: "run_marketing", channel, budgetCents: amt });
    return R(`Spend on ${channel.replace("_", " ")}`);
  }
  if (/\b(quit|resign|leave)\b.*\b(job|work)\b/i.test(L)) { actions.push({ type: "set_employment", change: "quit" }); return R("Quit your job"); }
  if (/\b(reduce|cut|part[- ]time|fewer)\b.*\b(hours|job)\b/i.test(L)) { actions.push({ type: "set_employment", change: "reduce_hours" }); return R("Reduce job hours"); }
  if (/\b(crunch|all[- ]nighter|grind)\b/i.test(L)) { actions.push({ type: "set_work_mode", mode: "crunch" }); return R("Switch to crunch mode"); }
  if (/\b(push harder|work more|longer hours|push mode)\b/i.test(L)) { actions.push({ type: "set_work_mode", mode: "push" }); return R("Switch to push mode"); }
  if (/\b(sustainable|slow down|sleep more|protect (my )?(time|evenings|sleep)|balance)\b/i.test(L)) { actions.push({ type: "set_work_mode", mode: "sustainable" }); return R("Switch to sustainable mode"); }
  if (/\b(bed|sleep)\b/i.test(L) && time !== null) {
    const bt = time < hm(5) ? time + hm(24) : time;
    actions.push({ type: "set_bedtime", bedtime: bt });
    return R("Change bedtime");
  }
  if (/\brefund\b/i.test(L)) { actions.push({ type: "refund_orders", scope: /\ball\b/.test(L) ? "all_open" : "late" }); return R("Refund orders"); }
  if (/\b(accept|take|sign)\b.*\b(offer|deal|term|loan)/i.test(L) || /\b(decline|reject|turn down|pass on)\b.*\b(offer|deal|term|loan)/i.test(L)) {
    const accept = /\b(accept|take|sign)\b/i.test(L);
    const p = findPerson(t, s);
    const open = s.offers.filter((o) => o.status === "open" && (!p || o.fromId === p.id));
    if (!open.length) return R("Respond to an offer", "There's no open offer matching that. Check your inbox for offers.");
    if (open.length > 1) return R("Respond to an offer", `Which offer — ${open.map((o) => s.stakeholders.find((x) => x.id === o.fromId)?.name).join(" or ")}?`);
    actions.push({ type: "respond_offer", offerId: open[0].id, response: accept ? "accept" : "decline" });
    return R(`${accept ? "Accept" : "Decline"} the offer`);
  }
  if (/\b(hire|bring on|contract)\b/i.test(L)) {
    const p = findPerson(t, s);
    const role = /engineer|developer|dev\b/.test(L) || p?.id === "contractor" ? "engineer" : /ops|operations|fulfil/.test(L) ? "ops" : /sales/.test(L) ? "sales" : /design/.test(L) ? "designer" : null;
    if (!role) return R("Hire", "What role — engineer, ops, sales or designer?");
    const weekly = amt ?? (p?.id === "contractor" ? dollars(1200) : null);
    if (!weekly) return R("Hire", "What weekly pay are you offering?");
    actions.push({ type: "hire", role, weeklyCostCents: weekly, stakeholderId: p?.role === "employee" ? p.id : undefined, hoursPerDay: 6 });
    return R(`Hire ${p?.name ?? `an ${role}`}`);
  }
  if (/\b(cancel|bail on|skip|miss)\b/i.test(L)) {
    const c = findCommitment(t, s);
    if (c) { actions.push({ type: "cancel_commitment", commitmentId: c.id, notify: !/\b(without telling|don't tell|no notice)\b/i.test(L) }); return R(`Cancel "${c.title}"`); }
    const b = findBlock(t, s);
    if (b) { actions.push({ type: "skip_block", blockId: b.id }); return R(`Skip "${b.title}"`); }
    return R("Cancel something", "Which commitment or block do you want to cancel?");
  }
  if (/\b(reschedule|move|push|postpone)\b/i.test(L)) {
    const c = findCommitment(t, s);
    if (c) {
      if (day === null && time === null) return R(`Reschedule "${c.title}"`, "To when? (e.g. 'Day 9 at 7pm' or 'tomorrow at noon')");
      actions.push({ type: "reschedule_commitment", commitmentId: c.id, day: day ?? c.day, start: time ?? c.start });
      return R(`Reschedule "${c.title}"`);
    }
    const b = findBlock(t, s);
    if (b && time !== null) { actions.push({ type: "move_block", blockId: b.id, start: time }); return R(`Move "${b.title}"`); }
  }
  const purpose = /\bpitch\b/.test(L) ? "pitch" : /\binterview\b/.test(L) ? "interview" : /\bdemo\b/.test(L) ? "demo" : /\b(negotiat|loan|wholesale|discount|terms)\b/.test(L) ? "negotiate" : /\b(meet|call|catch up|coffee|schedule)\b/.test(L) ? "catchup" : null;
  if (purpose) {
    const p = findPerson(t, s);
    if (!p) return R("Schedule a meeting", "With whom?");
    if (day === null || time === null) return R(`Meet ${p.name}`, `When? ${p.name} is a ${p.role}; give a day and time (e.g. "Day 8 at 10am").`);
    const pp = purpose === "catchup" && p.role === "investor" ? "pitch" : purpose === "catchup" && p.role === "customer" ? "interview" : purpose;
    actions.push({ type: "request_meeting", stakeholderId: p.id, purpose: pp, day, start: time, durationMin: pp === "pitch" ? 60 : 45 });
    return R(`${pp[0].toUpperCase() + pp.slice(1)} with ${p.name}`);
  }
  if (/\b(add|build|ship)\b.*\b(feature|integration|lid|version)\b/i.test(L)) {
    const name = t.replace(/^(add|build|ship)\s+(a\s+)?/i, "").slice(0, 60);
    const hours = parseInt(L.match(/(\d{1,3})\s*(h|hours)/)?.[1] ?? "12", 10);
    actions.push({ type: "update_product", addFeature: { name, hours }, note: `Add ${name}` });
    return R(`Queue a product change: ${name}`);
  }
  if (/\b(block|schedule|spend|focus)\b.*\b(hour|hours|min|minutes)\b/i.test(L) && time !== null) {
    const hrs = parseFloat(L.match(/(\d+(?:\.\d)?)\s*(h|hours?)/)?.[1] ?? "1");
    const kind = /\b(sell|sales|outreach|customers?)\b/.test(L) ? "sales" : /\b(ops|admin|operations)\b/.test(L) ? "ops" : /\b(rest|nap|relax|off)\b/.test(L) ? "rest" : /\b(gym|run|workout|exercise)\b/.test(L) ? "exercise" : /\b(study|homework)\b/.test(L) ? "study" : "build";
    actions.push({ type: "add_block", kind, start: time, end: time + Math.round(hrs * 60), day: day ?? s.day });
    return R(`Schedule ${hrs}h of ${kind}`);
  }
  return R("Not sure", "I couldn't map that to something you can do in the simulation yet. Try: “move $2,000 into the business”, “reschedule Maya's birthday dinner to Day 7 at 7pm”, “pitch Dana on Day 8 at 10am”, or “open preorders shipping in 21 days”.");
}
