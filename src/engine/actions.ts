import { z } from "zod";
import { adjustRelationship, emit, message, nextId, post, remember, stakeholder, transfer } from "./core";
import { fmt } from "./money";
import { MarketSnapshotSchema } from "./market-evidence";
import { dayBlocks, overlaps, yieldFlexWork } from "./schedule";
import { hhmm, hm, SIM_DAYS, isWeekend } from "./time";
import type { Block, SimConfig, SimState } from "./types";

const cents = z.number().int();
const strs = z.array(z.string().max(400)).max(20);
const HousingSchema = z.strictObject({
  rent: cents.min(0).max(10_000_000), rentDueDom: z.number().int().min(1).max(28),
  monthlyLiving: cents.min(0).max(10_000_000), monthlyDebt: cents.min(0).max(10_000_000),
});
export const ProfileSchema = z.object({
  capturedAt: z.string(),
  source: z.enum(["camera", "screen", "upload", "url", "manual", "synthetic_demo"]),
  analyzer: z.enum(["vision_model", "manual", "synthetic_demo"]),
  observed: strs, claims: strs, intendedUse: z.string().max(400), design: strs, specs: strs, questions: strs, limitations: strs, unverified: strs,
  imageDataUrl: z.string().max(400_000).optional(),
});
const minute = z.number().int().min(0).max(hm(27));

export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("transfer_to_business"), amountCents: cents.positive() }),
  z.object({ type: z.literal("owner_draw"), amountCents: cents.positive() }),
  z.object({ type: z.literal("order_inventory"), supplierId: z.string(), units: z.number().int().positive(), expedite: z.boolean().default(false) }),
  z.object({ type: z.literal("launch_sales"), mode: z.enum(["in_stock", "preorder", "subscription"]), promisedShipDays: z.number().int().min(1).max(60).optional() }),
  z.object({ type: z.literal("pause_sales") }),
  z.object({ type: z.literal("set_price"), priceCents: cents.positive() }),
  z.object({ type: z.literal("run_marketing"), channel: z.enum(["social_ads", "creator", "content", "community"]), budgetCents: cents.min(0) }),
  z.object({ type: z.literal("add_block"), kind: z.enum(["build", "sales", "ops", "rest", "exercise", "personal", "study", "household"]), start: minute, end: minute, title: z.string().max(120).optional(), day: z.number().int().optional() }),
  z.object({ type: z.literal("move_block"), blockId: z.string(), start: minute }),
  z.object({ type: z.literal("skip_block"), blockId: z.string() }),
  z.object({ type: z.literal("delegate_block"), blockId: z.string(), toId: z.string() }),
  z.object({ type: z.literal("set_work_mode"), mode: z.enum(["sustainable", "push", "crunch"]) }),
  z.object({ type: z.literal("set_bedtime"), bedtime: minute }),
  z.object({ type: z.literal("reschedule_commitment"), commitmentId: z.string(), day: z.number().int(), start: minute }),
  z.object({ type: z.literal("cancel_commitment"), commitmentId: z.string(), notify: z.boolean() }),
  z.object({ type: z.literal("request_meeting"), stakeholderId: z.string(), purpose: z.enum(["pitch", "interview", "negotiate", "catchup", "demo", "support"]), day: z.number().int(), start: minute, durationMin: z.number().int().min(15).max(240).default(45) }),
  z.object({ type: z.literal("respond_offer"), offerId: z.string(), response: z.enum(["accept", "decline"]) }),
  z.object({ type: z.literal("counter_offer"), offerId: z.string(), amountCents: cents.positive(), equityBps: z.number().int().min(1).max(5000).optional() }),
  z.object({
    type: z.literal("update_product"),
    name: z.string().max(80).optional(),
    addFeature: z.object({ name: z.string().max(80), hours: z.number().min(1).max(120) }).optional(),
    packaging: z.string().max(200).optional(),
    positioning: z.string().max(200).optional(),
    note: z.string().max(400),
  }),
  z.object({ type: z.literal("hire"), stakeholderId: z.string().optional(), role: z.enum(["engineer", "ops", "sales", "designer"]), weeklyCostCents: cents.positive(), hoursPerDay: z.number().min(1).max(8).default(6) }),
  z.object({ type: z.literal("let_go"), employeeId: z.string() }),
  z.object({ type: z.literal("refund_orders"), scope: z.enum(["late", "all_open"]) }),
  z.object({ type: z.literal("reply_message"), messageId: z.string(), text: z.string().min(1).max(2000) }),
  z.object({ type: z.literal("set_employment"), change: z.enum(["quit", "reduce_hours", "restore_hours"]) }),
  z.object({ type: z.literal("note"), text: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("record_evidence"), profile: ProfileSchema }),
  z.object({ type: z.literal("apply_reviewed_housing"), costs: HousingSchema.nullable() }),
  z.object({ type: z.literal("apply_reviewed_market"), snapshot: MarketSnapshotSchema.nullable() }),
  z.object({ type: z.literal("end_day") }),
]);

export type Action = z.infer<typeof ActionSchema>;
export type ActionType = Action["type"];

export interface Validation { ok: boolean; errors: string[]; warnings: string[] }

const AVAILABILITY: Record<string, { days: "weekday" | "any" | "evenings_weekends"; from: number; to: number }> = {
  investor: { days: "weekday", from: hm(9), to: hm(18) },
  lender: { days: "weekday", from: hm(9), to: hm(17) },
  supplier: { days: "weekday", from: hm(8), to: hm(18) },
  distributor: { days: "weekday", from: hm(10), to: hm(17) },
  customer: { days: "evenings_weekends", from: hm(18), to: hm(21, 30) },
  expert: { days: "any", from: hm(8), to: hm(20) },
  employee: { days: "any", from: hm(9), to: hm(19) },
};

export function availability(role: string, id?: string): { days: "weekday" | "any" | "evenings_weekends"; from: number; to: number } {
  // The overseas manufacturer is 12–13 hours ahead: their business day is your late evening.
  if (id === "sup_overseas") return { days: "any" as const, from: hm(20), to: hm(23, 30) };
  return AVAILABILITY[role] ?? { days: "any" as const, from: hm(8), to: hm(21) };
}

function v(errors: string[], warnings: string[] = []): Validation {
  return { ok: errors.length === 0, errors, warnings };
}

/** Pure validation against current state. Never mutates. */
export function validateAction(s: SimState, cfg: SimConfig, a: Action): Validation {
  const parsed = ActionSchema.safeParse(a);
  if (!parsed.success) return v(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  if (s.ended && a.type !== "note") return v(["The 30-day simulation has ended."]);
  const E: string[] = [];
  const W: string[] = [];
  const arch = cfg.business.archetype;
  const bedtime = Number(s.flags[`bedtime_${s.day}`] ?? s.bedtime);
  switch (a.type) {
    case "apply_reviewed_market":
      if (a.snapshot && (!MarketSnapshotSchema.safeParse(a.snapshot).success || !a.snapshot.profiles.length)) E.push("Select at least one valid public profile.");
      break;
    case "apply_reviewed_housing":
      if (a.costs !== null && !HousingSchema.safeParse(a.costs).success) E.push("Enter valid monthly costs in dollars and a housing due day from 1 to 28.");
      break;
    case "transfer_to_business":
      if (a.amountCents > s.personal.balance) E.push(`You only have ${fmt(s.personal.balance)} in personal savings.`);
      else if (s.personal.balance - a.amountCents < cfg.founder.emergencyReserve) W.push(`This leaves ${fmt(s.personal.balance - a.amountCents)} — below your ${fmt(cfg.founder.emergencyReserve)} emergency reserve.`);
      break;
    case "owner_draw":
      if (a.amountCents > s.business.balance) E.push(`The business only has ${fmt(s.business.balance)}.`);
      break;
    case "order_inventory": {
      if (cfg.business.venture ? cfg.business.venture.revenue !== "stock" : arch === "tech" || arch === "freelance") { E.push("This business doesn't hold physical inventory."); break; }
      const sup = stakeholder(s, a.supplierId);
      if (!sup?.supplier) { E.push("Unknown supplier."); break; }
      if (a.units < sup.supplier.moq) E.push(`${sup.name} has a minimum order of ${sup.supplier.moq} units.`);
      const unit = Math.round(sup.supplier.unitCostCents * (a.expedite ? 1 + sup.supplier.expediteFeePct / 100 : 1));
      const deposit = Math.round((unit * a.units * sup.supplier.depositPct) / 100);
      if (deposit > s.business.balance) E.push(`Deposit of ${fmt(deposit)} exceeds business cash (${fmt(s.business.balance)}).`);
      else if (unit * a.units - deposit > s.business.balance - deposit) W.push(`The ${fmt(unit * a.units - deposit)} balance due on delivery exceeds what you'd have left. You'll need revenue or more capital by arrival.`);
      break;
    }
    case "launch_sales":
      if (s.product.salesMode === a.mode) E.push("Sales are already running in that mode.");
      if (a.mode === "subscription" && arch !== "tech") E.push("This business does not sell recurring subscriptions.");
      if (a.mode !== "subscription" && arch === "tech") E.push("This business launches with recurring subscriptions.");
      if (a.mode === "subscription" && s.features.some((f, i) => !f.shippedDay && (cfg.business.venture ? i === 0 : f.name.startsWith("MVP")))) E.push("Finish the first product milestone before launching — schedule product work first.");
      if (a.mode === "in_stock" && arch === "consumer" && s.inventory.onHand <= 0) E.push("No inventory on hand. Order inventory first or launch preorders.");
      if (a.mode === "preorder" && !a.promisedShipDays) W.push("No ship promise set; defaulting to 14 days.");
      break;
    case "set_price":
      if (a.priceCents < 100) E.push("Price must be at least $1.");
      if (arch === "consumer" && a.priceCents < s.unitCostCents + cfg.business.variableCostCents) W.push(`Below landed cost (${fmt(s.unitCostCents + cfg.business.variableCostCents)}): every sale loses money.`);
      break;
    case "run_marketing":
      if (a.budgetCents > s.business.balance) E.push(`Budget exceeds business cash (${fmt(s.business.balance)}).`);
      if (!s.product.launched && s.product.salesMode === "none") W.push("Nothing is on sale yet — leads will join a waitlist instead of buying.");
      break;
    case "add_block": {
      const day = a.day ?? s.day;
      if (day < s.day || day > SIM_DAYS) E.push("Can only plan today or future days.");
      if (a.end <= a.start) E.push("End must be after start.");
      if (day === s.day && (a.start < s.wake || a.end > bedtime + 180)) E.push(`Outside your waking hours (${hhmm(s.wake)}–${hhmm(bedtime)}). Move your bedtime first.`);
      const hard = dayBlocks(s, day).filter((b) => b.status === "planned" && !(b.source === "founder" && ["build", "sales", "ops"].includes(b.kind)));
      const clash = hard.find((b) => overlaps(b, a));
      if (clash) E.push(`Overlaps "${clash.title}" (${hhmm(clash.start)}–${hhmm(clash.end)}). Reschedule or skip it first.`);
      break;
    }
    case "move_block": {
      const b = s.blocks.find((x) => x.id === a.blockId);
      if (!b || b.status !== "planned") { E.push("That block isn't on the schedule."); break; }
      if (b.fixed) E.push(`"${b.title}" is fixed and can't be moved.`);
      if (b.commitmentId) E.push("Use reschedule for commitments with other people.");
      const moved = { start: a.start, end: a.start + (b.end - b.start) };
      const clash = dayBlocks(s, b.day).filter((x) => x.id !== b.id && x.status === "planned" && !(x.source === "founder" && ["build", "sales", "ops"].includes(x.kind))).find((x) => overlaps(x, moved));
      if (clash) E.push(`Would overlap "${clash.title}".`);
      if (b.stakeholderId && b.kind === "meeting") {
        const st = stakeholder(s, b.stakeholderId)!;
        const av = availability(st.role, st.id);
        if (moved.start < av.from || moved.end > av.to) E.push(`${st.name} is only available ${hhmm(av.from)}–${hhmm(av.to)}.`);
      }
      break;
    }
    case "skip_block": {
      const b = s.blocks.find((x) => x.id === a.blockId);
      if (!b || b.status !== "planned") E.push("That block isn't on the schedule.");
      else if (b.commitmentId) E.push("Use cancel or reschedule for commitments with other people.");
      else if (b.kind === "job") W.push("Skipping work without notice will be noticed by your manager.");
      else if (b.kind === "class") W.push("Missing class affects your academic standing.");
      break;
    }
    case "delegate_block": {
      const b = s.blocks.find((x) => x.id === a.blockId);
      if (!b || b.status !== "planned") { E.push("That block isn't on the schedule."); break; }
      if (["job", "class", "personal", "exercise", "meal", "commute"].includes(b.kind) || b.commitmentId) E.push("You can't delegate your own job, classes, health or personal commitments.");
      const emp = s.team.find((t) => t.id === a.toId);
      const room = s.stakeholders.find((x) => x.id === a.toId && x.role === "roommate");
      if (!emp && !(room && b.kind === "household")) E.push(emp === undefined && s.team.length === 0 ? "You have nobody to delegate to. Hire help first." : "That person can't take this on.");
      if (b.kind === "meeting" && b.meetingPurpose === "pitch") E.push("Investors expect the founder at a pitch.");
      break;
    }
    case "set_bedtime":
      if (a.bedtime < hm(21) || a.bedtime > hm(27)) E.push("Bedtime must be between 9:00 PM and 3:00 AM.");
      else if (a.bedtime - s.wake > hm(19)) W.push("That leaves under 5 hours of sleep.");
      break;
    case "reschedule_commitment": {
      const c = s.commitments.find((x) => x.id === a.commitmentId);
      if (!c || c.status !== "pending") { E.push("That commitment isn't open."); break; }
      if (a.day < s.day || a.day > SIM_DAYS) E.push("Pick a day within the simulation.");
      if (c.day === s.day && c.start < s.minute + 60) W.push("Rescheduling at the last minute will be noticed.");
      break;
    }
    case "cancel_commitment": {
      const c = s.commitments.find((x) => x.id === a.commitmentId);
      if (!c || c.status !== "pending") E.push("That commitment isn't open.");
      else if (c.importance === 3) W.push("This one matters a lot to them.");
      break;
    }
    case "request_meeting": {
      const st = stakeholder(s, a.stakeholderId);
      if (!st) { E.push("Unknown person."); break; }
      if (a.day < s.day || a.day > SIM_DAYS) E.push("Pick a day within the simulation.");
      const av = availability(st.role, st.id);
      if (av.days === "weekday" && isWeekend(cfg.startDate, a.day)) E.push(`${st.name} doesn't take meetings on weekends.`);
      if (av.days === "evenings_weekends" && !isWeekend(cfg.startDate, a.day) && a.start < av.from) E.push(`${st.name} is only free on weekday evenings (${hhmm(av.from)}–${hhmm(av.to)}) or weekends.`);
      else if (a.start < av.from && av.days !== "evenings_weekends") E.push(`${st.name} is only available ${hhmm(av.from)}–${hhmm(av.to)}.`);
      if (a.start + a.durationMin > (av.days === "evenings_weekends" && isWeekend(cfg.startDate, a.day) ? hm(20) : av.to)) E.push(`That runs past ${st.name}'s availability.`);
      if (a.purpose === "pitch" && st.role !== "investor") E.push("Pitches are for investors. Use negotiate for lenders, suppliers and distributors.");
      if (a.purpose === "pitch" && a.day < s.day + 2 && !s.pitchesDone.includes(st.id)) E.push("Investors need at least two days' notice for a first pitch.");
      if (a.purpose === "pitch" && s.pitchesDone.filter((x) => x === st.id).length >= 2) E.push(`${st.name} has already heard two pitches. Come back with new evidence after the simulation.`);
      if (a.purpose === "demo" && arch === "tech" && !s.product.launched) W.push("There's no working product yet — the demo will be a mockup walkthrough.");
      const clash = dayBlocks(s, a.day).filter((b) => b.status === "planned" && !(b.source === "founder" && ["build", "sales", "ops"].includes(b.kind))).find((b) => overlaps(b, { start: a.start, end: a.start + a.durationMin }));
      if (clash) W.push(`This conflicts with "${clash.title}" — you'll have to choose.`);
      if (s.blocks.some((b) => b.stakeholderId === st.id && b.status === "planned" && b.kind === "meeting" && b.day >= s.day)) E.push(`You already have a meeting scheduled with ${st.name}.`);
      break;
    }
    case "respond_offer": {
      const o = s.offers.find((x) => x.id === a.offerId);
      if (!o || o.status !== "open") E.push("That offer isn't open.");
      else if (a.response === "accept" && o.kind === "contract" && s.inventory.onHand - s.inventory.reserved < Math.round(o.amountCents / Math.max(1, Math.round(s.priceCents * 0.5))) && s.inventory.lots.every((l) => l.status === "arrived")) W.push("You don't have enough inventory to fulfill this order yet.");
      break;
    }
    case "counter_offer": {
      const o = s.offers.find((x) => x.id === a.offerId);
      if (!o || o.status !== "open") E.push("That offer isn't open.");
      else if (o.kind !== "investment") E.push("Only investment terms can be countered in this version.");
      break;
    }
    case "update_product":
      if (!a.name && !a.addFeature && !a.packaging && !a.positioning) E.push("Describe at least one change.");
      break;
    case "hire":
      if (a.weeklyCostCents * 2 > s.business.balance) E.push(`Two weeks of pay (${fmt(a.weeklyCostCents * 2)}) exceeds business cash.`);
      if (a.stakeholderId === "contractor" && a.weeklyCostCents < 120000) E.push("Diego's minimum is $1,200/week.");
      if (s.team.length >= 3) E.push("Team size is capped at 3 in this simulation.");
      break;
    case "let_go":
      if (!s.team.find((t) => t.id === a.employeeId)) E.push("No such team member.");
      break;
    case "refund_orders":
      break;
    case "reply_message":
      if (!s.messages.find((m) => m.id === a.messageId)) E.push("Message not found.");
      break;
    case "set_employment":
      if (!s.employed && a.change !== "restore_hours") E.push("You aren't currently employed.");
      if (a.change === "restore_hours" && !s.jobHoursReduced) E.push("Your hours aren't reduced.");
      if (a.change === "quit") W.push(`You'll stop receiving ${fmt(cfg.founder.monthlyIncome)}/month in income.`);
      break;
  }
  return v(E, W);
}

function block(s: SimState, id: string) {
  return s.blocks.find((b) => b.id === id)!;
}

/** Applies a validated action. Returns the root event for causal linking. */
export function applyAction(s: SimState, cfg: SimConfig, a: Action, decisionId?: string): string | undefined {
  const d = (o: Parameters<typeof emit>[1]) => emit(s, { actor: "founder", decisionId, ...o });
  switch (a.type) {
    case "transfer_to_business": {
      const ev = d({ type: "transfer", title: `Moved ${fmt(a.amountCents)} from savings into the business`, severity: "info" });
      transfer(s, "personal", "business", a.amountCents, "Founder capital contribution", ev.id);
      return ev.id;
    }
    case "owner_draw": {
      const ev = d({ type: "owner_draw", title: `Paid yourself ${fmt(a.amountCents)} from the business` });
      transfer(s, "business", "personal", a.amountCents, "Owner draw", ev.id);
      return ev.id;
    }
    case "order_inventory": {
      const sup = stakeholder(s, a.supplierId)!;
      const p = sup.supplier!;
      const unit = Math.round(p.unitCostCents * (a.expedite ? 1 + p.expediteFeePct / 100 : 1));
      const total = unit * a.units;
      const deposit = Math.round((total * p.depositPct) / 100);
      const lead = a.expedite ? Math.max(2, Math.round(p.leadDays * 0.6)) : p.leadDays;
      const ev = d({ type: "inventory_ordered", title: `Ordered ${a.units} units from ${sup.name}`, detail: `${fmt(unit)}/unit, ${fmt(deposit)} deposit now, ${fmt(total - deposit)} due on delivery. ETA Day ${s.day + lead}.`, severity: "info", data: { units: a.units, total } });
      post(s, "business", -deposit, "inventory", `Deposit: ${a.units} units (${sup.name})`, ev.id);
      s.inventory.lots.push({ id: nextId(s, "lot"), supplierId: sup.id, units: a.units, unitCostCents: unit, orderedDay: s.day, etaDay: s.day + lead, originalEtaDay: s.day + lead, status: "in_production", balanceDueCents: total - deposit, eventId: ev.id });
      // landed unit cost follows the latest order
      s.unitCostCents = unit;
      remember(s, sup.id, `Received an order for ${a.units} units, ETA Day ${s.day + lead}`, ev.id);
      return ev.id;
    }
    case "launch_sales": {
      s.product.salesMode = a.mode;
      s.product.launched = true;
      if (a.mode === "preorder") s.product.promisedShipDays = a.promisedShipDays ?? 14;
      const ev = d({ type: "launch", title: a.mode === "preorder" ? `Opened preorders (ships in ${s.product.promisedShipDays} days)` : a.mode === "subscription" ? "Launched paid subscriptions" : "Launched sales from inventory", severity: "good" });
      return ev.id;
    }
    case "pause_sales": {
      s.product.salesMode = "none";
      return d({ type: "pause_sales", title: "Paused sales" }).id;
    }
    case "set_price": {
      const old = s.priceCents;
      s.priceCents = a.priceCents;
      const cur = s.product.versions[s.product.versions.length - 1];
      s.product.versions.push({ ...cur, version: cur.version + 1, day: s.day, priceCents: a.priceCents, changeNote: `Price ${fmt(old)} → ${fmt(a.priceCents)}`, profile: cur.profile });
      return d({ type: "price_change", title: `Changed price ${fmt(old)} → ${fmt(a.priceCents)}` }).id;
    }
    case "run_marketing": {
      const ev = d({ type: "marketing", title: `${fmt(a.budgetCents)} on ${a.channel.replace("_", " ")}`, detail: "Reach builds over the next 3 days." });
      if (a.budgetCents > 0) post(s, "business", -a.budgetCents, "marketing", `Marketing: ${a.channel}`, ev.id);
      s.market.adSpendToDate += a.budgetCents;
      for (let i = 0; i < 3; i++) s.marketingQueue.push({ day: s.day + i, channel: a.channel, budgetCents: Math.round(a.budgetCents / 3), eventId: ev.id });
      return ev.id;
    }
    case "add_block": {
      const day = a.day ?? s.day;
      const titles: Record<string, string> = { build: "Product work", sales: "Customer outreach & sales", ops: "Operations & admin", rest: "Rest", exercise: "Workout", personal: "Personal time", study: "Study", household: "Household" };
      const b: Block = { id: nextId(s, "blk"), day, start: a.start, end: a.end, kind: a.kind, title: a.title ?? titles[a.kind], fixed: false, source: "founder", status: "planned" };
      yieldFlexWork(s, b);
      s.blocks.push(b);
      return d({ type: "schedule", title: `Scheduled ${b.title} ${hhmm(b.start)}–${hhmm(b.end)}${day !== s.day ? ` on Day ${day}` : ""}` }).id;
    }
    case "move_block": {
      const b = block(s, a.blockId);
      const len = b.end - b.start;
      const from = b.start;
      b.start = a.start;
      b.end = a.start + len;
      yieldFlexWork(s, b);
      return d({ type: "schedule", title: `Moved ${b.title} ${hhmm(from)} → ${hhmm(a.start)}` }).id;
    }
    case "skip_block": {
      const b = block(s, a.blockId);
      b.status = "skipped";
      const ev = d({ type: "skip", title: `Skipped ${b.title}`, severity: b.kind === "job" || b.kind === "class" ? "warning" : "info" });
      if (b.kind === "job") {
        const mgr = s.stakeholders.find((x) => x.role === "manager");
        if (mgr) { adjustRelationship(s, mgr.id, -8, -10); remember(s, mgr.id, `You skipped work on Day ${s.day}`, ev.id); }
        s.flags.jobSkips = Number(s.flags.jobSkips ?? 0) + 1;
      }
      return ev.id;
    }
    case "delegate_block": {
      const b = block(s, a.blockId);
      b.status = "delegated";
      b.delegatedTo = a.toId;
      const ev = d({ type: "delegate", title: `Delegated ${b.title}` });
      if (b.kind === "household") adjustRelationship(s, a.toId, -2);
      return ev.id;
    }
    case "set_work_mode": {
      const prev = s.workMode;
      s.workMode = a.mode;
      return d({ type: "work_mode", title: `Work mode: ${prev} → ${a.mode}`, detail: "Applies from tomorrow's plan.", severity: a.mode === "crunch" ? "warning" : "info" }).id;
    }
    case "set_bedtime": {
      s.bedtime = a.bedtime;
      s.flags[`bedtime_${s.day}`] = Math.max(Number(s.flags[`bedtime_${s.day}`] ?? 0), a.bedtime);
      return d({ type: "bedtime", title: `Bedtime set to ${hhmm(a.bedtime)}` }).id;
    }
    case "reschedule_commitment": {
      const c = s.commitments.find((x) => x.id === a.commitmentId)!;
      const st = stakeholder(s, c.stakeholderId)!;
      const lastMinute = c.day === s.day;
      // Deterministic acceptance: flexibility, relationship and notice.
      const score = st.flexibility * 60 + st.relationship * 0.4 - (lastMinute ? 25 : 0) - (c.importance === 3 ? 20 : 0) - (a.day - c.day > 3 ? 10 : 0);
      const accepted = score >= 45;
      const ev = d({ type: accepted ? "reschedule_accepted" : "reschedule_declined", title: accepted ? `${st.name} agreed to move "${c.title}"` : `${st.name} couldn't move "${c.title}"`, detail: accepted ? `New time: Day ${a.day}, ${hhmm(a.start)}.` : "They'd already made plans around it. It's still on — or you can cancel.", severity: accepted ? "info" : "warning", data: { score } });
      if (accepted) {
        c.status = "rescheduled";
        adjustRelationship(s, st.id, lastMinute ? -4 : -1);
        const len = c.end - c.start;
        const nc = { ...c, id: nextId(s, "cm"), day: a.day, start: a.start, end: a.start + len, status: "pending" as const, notified: true };
        s.commitments.push(nc);
        for (const b of s.blocks.filter((x) => x.commitmentId === c.id && x.status === "planned")) b.status = "cancelled";
        if (a.day === s.day) {
          const nb: Block = { id: nextId(s, "blk"), day: a.day, start: nc.start, end: nc.end, kind: st.kind === "business" ? "meeting" : "personal", title: nc.title, stakeholderId: st.id, commitmentId: nc.id, fixed: false, source: "commitment", status: "planned" };
          yieldFlexWork(s, nb);
          s.blocks.push(nb);
        }
        remember(s, st.id, `You asked to move "${c.title}" to Day ${a.day}; they agreed`, ev.id, true);
      } else remember(s, st.id, `You asked to move "${c.title}"; they couldn't`, ev.id, true);
      return ev.id;
    }
    case "cancel_commitment": {
      const c = s.commitments.find((x) => x.id === a.commitmentId)!;
      const st = stakeholder(s, c.stakeholderId)!;
      c.status = "cancelled";
      c.notified = a.notify;
      for (const b of s.blocks.filter((x) => x.commitmentId === c.id && x.status === "planned")) b.status = "cancelled";
      const hit = c.importance * (a.notify ? 4 : 7);
      adjustRelationship(s, st.id, -hit, a.notify ? -2 : -6);
      const ev = d({ type: "commitment_cancelled", title: `Cancelled "${c.title}"`, detail: a.notify ? `You let ${st.name} know.` : `${st.name} wasn't told in advance.`, severity: c.importance >= 2 ? "warning" : "info" });
      remember(s, st.id, `You cancelled "${c.title}"${a.notify ? " and told them" : " without telling them"}`, ev.id, a.notify);
      return ev.id;
    }
    case "request_meeting": {
      const st = stakeholder(s, a.stakeholderId)!;
      const ev = d({ type: "meeting_scheduled", title: `${a.purpose[0].toUpperCase() + a.purpose.slice(1)} with ${st.name} — Day ${a.day}, ${hhmm(a.start)}`, data: { stakeholderId: st.id, purpose: a.purpose } });
      const b: Block = { id: nextId(s, "blk"), day: a.day, start: a.start, end: a.start + a.durationMin, kind: "meeting", meetingPurpose: a.purpose, title: `${a.purpose === "pitch" ? "Pitch" : a.purpose === "interview" ? "Customer interview" : a.purpose === "demo" ? "Product demo" : a.purpose === "negotiate" ? "Negotiation" : a.purpose === "support" ? "Support call" : "Catch-up"}: ${st.name}`, stakeholderId: st.id, fixed: false, source: "founder", status: "planned" };
      yieldFlexWork(s, b);
      s.blocks.push(b);
      remember(s, st.id, `Agreed to a ${a.purpose} meeting on Day ${a.day}`, ev.id, true);
      return ev.id;
    }
    case "respond_offer": {
      const o = s.offers.find((x) => x.id === a.offerId)!;
      const st = stakeholder(s, o.fromId)!;
      if (a.response === "decline") {
        o.status = "declined";
        const ev = d({ type: "offer_declined", title: `Declined ${st.name}'s ${o.kind} offer`, causes: [o.eventId] });
        remember(s, st.id, "You declined their offer", ev.id, true);
        return ev.id;
      }
      o.status = "accepted";
      const ev = d({ type: "offer_accepted", title: `Accepted ${st.name}'s ${o.kind} offer`, severity: "good", causes: [o.eventId], data: { amount: o.amountCents, equityBps: o.equityBps } });
      if (o.kind === "investment") {
        post(s, "business", o.amountCents, "funding", `Simulated investment from ${st.name}`, ev.id);
        const eq = o.equityBps ?? 0;
        for (const h of s.capTable) h.bps = Math.round((h.bps * (10000 - eq)) / 10000);
        s.capTable.push({ holderId: st.id, name: st.name, bps: eq, investedCents: o.amountCents });
        s.founderEquityBps = s.capTable.find((h) => h.holderId === "founder")!.bps;
        for (const c of o.conditions) s.flags[`obligation_${o.id}`] = c;
      } else if (o.kind === "loan") {
        post(s, "business", o.amountCents, "loan", `Loan from ${st.name}`, ev.id);
        s.loans.push({ id: o.id, principalCents: o.amountCents, aprBps: o.aprBps ?? 1200, startDay: s.day, lenderId: st.id });
      } else if (o.kind === "contract") {
        const units = Math.round(o.amountCents / Math.max(1, Math.round(s.priceCents * 0.5)));
        s.inventory.reserved += units;
        s.flags.receivableCents = Number(s.flags.receivableCents ?? 0) + o.amountCents;
        s.flags.wholesaleUnits = Number(s.flags.wholesaleUnits ?? 0) + units;
      }
      remember(s, st.id, `You accepted their ${o.kind} offer`, ev.id, true);
      adjustRelationship(s, st.id, 5, 5);
      return ev.id;
    }
    case "counter_offer": {
      const o = s.offers.find((x) => x.id === a.offerId)!;
      const st = stakeholder(s, o.fromId)!;
      const inv = st.investor!;
      const reqEq = a.equityBps ?? o.equityBps ?? 1000;
      const impliedPost = Math.round((a.amountCents / reqEq) * 10000);
      const impliedPre = impliedPost - a.amountCents;
      const within = a.amountCents >= inv.checkMin && a.amountCents <= inv.checkMax && impliedPre <= inv.maxValuation;
      o.status = "countered";
      if (!within) {
        const why = a.amountCents > inv.checkMax ? `above their maximum check of ${fmt(inv.checkMax)}` : a.amountCents < inv.checkMin ? `below their minimum check of ${fmt(inv.checkMin)}` : `an implied ${fmt(impliedPre)} pre-money is above the ${fmt(inv.maxValuation)} they'll pay at this stage`;
        const ev = d({ type: "counter_rejected", title: `${st.name} rejected your counter`, detail: `Your ask is ${why}. Original offer withdrawn.`, severity: "warning", causes: [o.eventId] });
        remember(s, st.id, `You countered at ${fmt(a.amountCents)} for ${(reqEq / 100).toFixed(1)}%; outside their range`, ev.id, true);
        message(s, { fromId: st.id, channel: "email", subject: "Re: terms", body: `I appreciate the counter, but ${why}. I'll step back for now.`, causes: [ev.id] });
        return ev.id;
      }
      const ev = d({ type: "counter_accepted", title: `${st.name} accepted revised terms`, detail: `${fmt(a.amountCents)} for ${(reqEq / 100).toFixed(1)}%`, severity: "good", causes: [o.eventId] });
      const no = { ...o, id: nextId(s, "of"), amountCents: a.amountCents, equityBps: reqEq, status: "open" as const, day: s.day, eventId: ev.id, rationale: [`Revised terms after negotiation (implied ${fmt(impliedPre)} pre-money).`] };
      s.offers.push(no);
      message(s, { fromId: st.id, channel: "email", subject: "Revised terms", body: `Okay — ${fmt(a.amountCents)} for ${(reqEq / 100).toFixed(1)}% works for me.`, actionable: { kind: "offer", refId: no.id }, causes: [ev.id] });
      return ev.id;
    }
    case "update_product": {
      const cur = s.product.versions[s.product.versions.length - 1];
      const features = [...cur.features];
      if (a.addFeature) {
        s.features.push({ id: nextId(s, "ft"), name: a.addFeature.name, hoursNeeded: a.addFeature.hours, hoursDone: 0 });
      }
      const nv = { ...cur, version: cur.version + 1, day: s.day, name: a.name ?? cur.name, features, packaging: a.packaging ?? cur.packaging, positioning: a.positioning ?? cur.positioning, changeNote: a.note, profile: cur.profile };
      s.product.versions.push(nv);
      if (a.packaging && !cur.packaging) s.product.quality = Math.min(100, s.product.quality + 3);
      if (a.positioning) s.product.quality = Math.min(100, s.product.quality + 1);
      return d({ type: "product_update", title: `Product v${nv.version}: ${a.note}`, detail: a.addFeature ? `Queued "${a.addFeature.name}" (~${a.addFeature.hours}h of build time).` : "" }).id;
    }
    case "hire": {
      const st = a.stakeholderId ? stakeholder(s, a.stakeholderId) : undefined;
      const emp = { id: nextId(s, "emp"), name: st?.name ?? `New ${a.role}`, role: a.role, weeklyCostCents: a.weeklyCostCents, startDay: s.day + 1, hoursPerDay: a.hoursPerDay };
      s.team.push(emp);
      const ev = d({ type: "hire", title: `Hired ${emp.name} (${a.role}) at ${fmt(a.weeklyCostCents)}/week`, detail: "Starts tomorrow. Paid weekly." });
      if (st) remember(s, st.id, `You hired them at ${fmt(a.weeklyCostCents)}/week`, ev.id, true);
      return ev.id;
    }
    case "let_go": {
      const emp = s.team.find((t) => t.id === a.employeeId)!;
      s.team = s.team.filter((t) => t.id !== a.employeeId);
      return d({ type: "let_go", title: `Ended engagement with ${emp.name}`, severity: "warning" }).id;
    }
    case "refund_orders": {
      const targets = s.orders.filter((o) => (a.scope === "late" ? o.promisedDay < s.day : true) && ["preorder", "backordered", "paid"].includes(o.status));
      const ev = d({ type: "refunds_issued", title: `Refunded ${targets.length} order(s)`, severity: targets.length ? "warning" : "info" });
      for (const o of targets) {
        o.status = "refunded";
        post(s, "business", -o.priceCents * o.units, "refund", `Refund ${o.id}`, ev.id);
        const c = s.customers.find((x) => x.id === o.customerId);
        if (c) { c.status = "refunded"; c.satisfaction = Math.max(c.satisfaction, 45); }
      }
      return ev.id;
    }
    case "reply_message": {
      const m = s.messages.find((x) => x.id === a.messageId)!;
      m.handled = true;
      m.read = true;
      const ev = d({ type: "reply", title: `Replied to ${stakeholder(s, m.fromId)?.name ?? "message"}`, detail: a.text.slice(0, 160), causes: m.eventId ? [m.eventId] : [] });
      if (m.fromId !== "system") {
        adjustRelationship(s, m.fromId, m.day === s.day ? 3 : 1, 2);
        remember(s, m.fromId, `You replied: "${a.text.slice(0, 200)}"`, ev.id, true);
      }
      if (m.subject.toLowerCase().includes("where is my order")) for (const c of s.customers.filter((x) => x.status === "customer" && x.satisfaction < 60)) c.satisfaction += 8;
      return ev.id;
    }
    case "set_employment": {
      const mgr = s.stakeholders.find((x) => x.role === "manager");
      if (a.change === "quit") {
        s.employed = false;
        for (const b of s.blocks.filter((x) => x.kind === "job" || (x.kind === "commute" && x.day >= s.day))) if (b.status === "planned" && b.day >= s.day) b.status = "cancelled";
        for (const c of s.commitments.filter((x) => x.stakeholderId === mgr?.id && x.status === "pending")) c.status = "cancelled";
        const ev = d({ type: "quit_job", title: "Quit your job to go full-time", severity: "warning", detail: `Income of ${fmt(cfg.founder.monthlyIncome)}/month stops. Final paycheck on the next payday.` });
        s.flags.quitDay = s.day;
        if (mgr) remember(s, mgr.id, "You resigned", ev.id, true);
        return ev.id;
      }
      s.jobHoursReduced = a.change === "reduce_hours";
      const ev = d({ type: "job_hours", title: a.change === "reduce_hours" ? "Negotiated reduced hours (60%) at your job" : "Returned to full hours", detail: a.change === "reduce_hours" ? "Pay drops to 60% from the next paycheck." : "" });
      if (mgr) { adjustRelationship(s, mgr.id, a.change === "reduce_hours" ? -3 : 2); remember(s, mgr.id, a.change === "reduce_hours" ? "You asked to drop to reduced hours" : "You returned to full hours", ev.id, true); }
      return ev.id;
    }
    case "note":
      return d({ type: "note", title: "Journal", detail: a.text }).id;
    case "apply_reviewed_housing":
      s.reviewedHousing = a.costs ?? undefined;
      return d({ type: "reviewed_housing", title: a.costs ? "Applied reviewed housing and living costs" : "Restored onboarding housing and living costs", detail: "Applies from this simulated day forward." }).id;
    case "apply_reviewed_market":
      s.reviewedMarket = a.snapshot ?? undefined;
      return;
    case "record_evidence": {
      const cur = s.product.versions[s.product.versions.length - 1];
      const nv = { ...cur, version: cur.version + 1, day: s.day, profile: a.profile, changeNote: `Product evidence captured (${a.profile.source}, ${a.profile.analyzer.replace("_", " ")})` };
      s.product.versions.push(nv);
      return d({ type: "evidence", title: `Product evidence recorded (v${nv.version})`, detail: `${a.profile.observed.length} observations, ${a.profile.claims.length} founder claims, ${a.profile.limitations.length} stated limitations.` }).id;
    }
    case "end_day":
      return undefined;
  }
}
