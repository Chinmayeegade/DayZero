import { ARCHETYPES } from "./archetypes";
import { adjustRelationship, clamp, emit, message, nextId, post, remember, stakeholder } from "./core";
import { runDistributorReview, runLenderReview, runPitch } from "./deals";
import { housingCosts } from "./housing";
import { dollars, fmt } from "./money";
import { payingCustomers } from "./metrics";
import { exo, exoInt, exoNormal, exoPick } from "./rng";
import { accountDay, blockPriority, dayBlocks, findConflicts, planDay, yieldSoftBlocks } from "./schedule";
import { dateForDay, hhmm, hm, isWeekend, SIM_DAYS, weekday } from "./time";
import type { Block, Customer, SimConfig, SimState } from "./types";

const FIRST = ["Jordan", "Casey", "Riley", "Morgan", "Avery", "Quinn", "Jamie", "Taylor", "Rowan", "Skyler", "Emerson", "Drew", "Reese", "Kai", "Sasha", "Noor", "Mateo", "Lena", "Ivy", "Theo"];
const LAST = ["K.", "M.", "S.", "R.", "L.", "T.", "B.", "P.", "D.", "W."];

/** Starts a day: lays out the plan and the world's opportunities for it. */
export function beginDay(s: SimState, cfg: SimConfig) {
  s.minute = s.wake;
  scheduleWorldOpportunities(s, cfg);
  planDay(s, cfg);
  morningNotices(s, cfg);
}

/** Opportunities that the world offers based on time and state (not the founder's choices). */
function scheduleWorldOpportunities(s: SimState, cfg: SimConfig) {
  const a = cfg.business.archetype;
  const venture = cfg.business.venture;
  const day = s.day;
  const add = (b: Omit<Block, "id" | "status">) => {
    const blk: Block = { id: nextId(s, "blk"), status: "planned", ...b };
    s.blocks.push(blk);
    return blk;
  };
  if (day === 2) {
    const inv = venture ? s.stakeholders.find((x) => x.investor) : s.stakeholders.find((x) => x.id === "inv_angel");
    if (inv) {
      const ev = emit(s, { type: "intro", title: `Warm intro to ${inv.name}`, detail: "A mutual connection introduced you. They're open to a meeting.", actor: inv.id, causes: [] });
      message(s, { fromId: inv.id, channel: "email", subject: `Intro: ${cfg.founder.name || "you"} <> ${inv.name}`, body: `Happy to hear more about ${cfg.business.name}. I have a slot on Day 5 (Friday) at 9:00 AM — does that work? If not, propose another weekday time.\n\n(Schedule a pitch from the Boardroom or reply here.)`, causes: [ev.id], eventId: ev.id, actionable: { kind: "reply" } });
      // Tentatively placed — collides with a weekday job by design. The founder must choose.
      add({ day: 5, start: hm(9), end: hm(10), kind: "meeting", meetingPurpose: "pitch", title: `Pitch: ${inv.name} (tentative)`, stakeholderId: inv.id, fixed: false, source: "opportunity" });
      remember(s, inv.id, "Was introduced to the founder and offered a Day 5, 9 AM slot", ev.id);
    }
  }
  if (day === 4) {
    const cust = venture ? s.stakeholders.find((x) => x.customer) : s.stakeholders.find((x) => x.id === (a === "tech" ? "cust_ops" : "cust_athlete"));
    if (cust) {
      const ev = emit(s, { type: "customer_request", title: `${cust.name} wants a demo`, detail: "Only free at 8:00 PM on Day 6.", actor: cust.id });
      const intro = cfg.demo === "consumer" ? "A friend showed me your bottle concept." : `I'd like to see ${cfg.business.product}. ${cust.customer?.needs[0] ?? ""}`;
      message(s, { fromId: cust.id, channel: "text", subject: "Demo?", body: `${intro} I can do 8 PM on Day 6.`, causes: [ev.id], eventId: ev.id, actionable: { kind: "reply" } });
      add({ day: 6, start: hm(20), end: hm(20, 45), kind: "meeting", meetingPurpose: "demo", title: `Demo: ${cust.name} (only slot)`, stakeholderId: cust.id, fixed: false, source: "opportunity" });
      remember(s, cust.id, "Asked for a demo at 8 PM on Day 6", ev.id);
    }
  }
  const risk = venture?.risk;
  if (risk?.day === day) {
    const contact = s.stakeholders.find((x) => x.role === (risk.effect === "disruption" ? "supplier" : "customer"))
      ?? s.stakeholders.find((x) => x.role === "judge");
    const ev = emit(s, { type: "venture_risk", title: risk.title, detail: risk.detail, actor: contact?.id, severity: "warning", minute: hm(8) });
    s.flags.ventureRiskEvent = ev.id;
    if (contact) message(s, { fromId: contact.id, channel: "text", subject: risk.title, body: risk.detail, eventId: ev.id, causes: [ev.id], actionable: { kind: "reply" } });
  }
}

function morningNotices(s: SimState, cfg: SimConfig) {
  const f = { ...cfg.founder, ...housingCosts(s, cfg) };
  // Rent warning three days ahead
  for (let ahead = 3; ahead <= 3; ahead++) {
    const dd = s.day + ahead;
    if (dd <= SIM_DAYS && dateForDay(cfg.startDate, dd).getUTCDate() === f.rentDueDom && f.rent > 0) {
      const short = s.personal.balance < f.rent + f.emergencyReserve;
      const ev = emit(s, { type: "rent_upcoming", title: `Rent of ${fmt(f.rent)} due Day ${dd}`, detail: short ? `Personal balance ${fmt(s.personal.balance)} — that would dip below your reserve.` : `Personal balance ${fmt(s.personal.balance)} covers it.`, severity: short ? "warning" : "info" });
      message(s, { fromId: "system", channel: "notification", subject: `Rent due in ${ahead} days`, body: `${fmt(f.rent)} is due on Day ${dd}. Personal savings: ${fmt(s.personal.balance)}.${short ? " Consider protecting housing before further business spending." : ""}`, causes: [ev.id], eventId: ev.id });
    }
  }
}

function attendance(s: SimState) {
  yieldSoftBlocks(s, s.day);
  const conflicts = findConflicts(s);
  const conflictEvents: string[] = [];
  for (const [a, b] of conflicts) {
    if (a.status !== "planned" || b.status !== "planned") continue;
    const pa = blockPriority(s, a), pb = blockPriority(s, b);
    const [win, lose] = pa >= pb ? [a, b] : [b, a];
    const ev = emit(s, { type: "conflict_resolved", title: `Double-booked: chose "${win.title}" over "${lose.title}"`, detail: `You didn't resolve the overlap at ${hhmm(lose.start)}, so you defaulted to the higher-stakes obligation.`, severity: "warning", minute: lose.start });
    lose.status = "missed";
    conflictEvents.push(ev.id);
    s.flags[`miss_cause_${lose.id}`] = ev.id;
  }
  for (const b of dayBlocks(s)) if (b.status === "planned") b.status = "done";
  return conflictEvents.length;
}

function resolveCommitments(s: SimState) {
  for (const c of s.commitments.filter((x) => x.day === s.day && x.status === "pending")) {
    const blk = s.blocks.find((b) => b.commitmentId === c.id && b.day === s.day);
    const st = stakeholder(s, c.stakeholderId)!;
    if (blk && blk.status === "done") {
      c.status = "honored";
      adjustRelationship(s, st.id, 2 + c.importance, 1);
      if (c.importance === 3) {
        const ev = emit(s, { type: "commitment_honored", title: `Showed up: ${c.title}`, severity: "good", actor: "founder", minute: c.start });
        remember(s, st.id, `You showed up for "${c.title}"`, ev.id);
      }
    } else {
      c.status = "missed";
      const cause = blk ? String(s.flags[`miss_cause_${blk.id}`] ?? "") : "";
      adjustRelationship(s, st.id, -(c.importance * 6), -c.importance * 4);
      const ev = emit(s, { type: "commitment_missed", title: `Missed: ${c.title}`, detail: `${st.name} waited.`, severity: c.importance >= 2 ? "warning" : "info", causes: [cause], minute: c.start });
      remember(s, st.id, `You didn't show up for "${c.title}" and didn't cancel in advance`, ev.id);
      if (c.importance >= 2) message(s, { fromId: st.id, channel: "text", subject: c.title, body: st.role === "partner" ? "I waited. I know things are intense right now, but I need you to tell me when plans change." : st.role === "friend" ? "Missed you tonight. Everything ok?" : st.role === "family" ? "We missed you. Call when you can." : st.role === "manager" ? "You missed our meeting. Let's talk tomorrow." : "You didn't make it today.", causes: [ev.id], eventId: ev.id, actionable: { kind: "reply" } });
    }
  }
}

function meetingOutcomes(s: SimState, cfg: SimConfig) {
  for (const b of dayBlocks(s).filter((x) => x.kind === "meeting" && x.stakeholderId && !x.commitmentId)) {
    const st = stakeholder(s, b.stakeholderId!)!;
    const meetEv = s.events.find((e) => e.type === "meeting_scheduled" && (e.data as { stakeholderId?: string })?.stakeholderId === st.id)?.id;
    if (b.status === "missed" || b.status === "skipped" || b.status === "cancelled") {
      if (b.status === "cancelled") continue;
      adjustRelationship(s, st.id, -10, -12);
      const ev = emit(s, { type: "meeting_missed", title: `No-show: ${b.title}`, severity: "warning", actor: "founder", causes: [String(s.flags[`miss_cause_${b.id}`] ?? ""), meetEv], minute: b.start });
      remember(s, st.id, `The founder missed our ${b.meetingPurpose} on Day ${s.day}`, ev.id);
      if (st.role === "customer") {
        s.flags[`lost_${st.id}`] = true;
        message(s, { fromId: st.id, channel: "text", subject: "Missed demo", body: "No worries, I went with something else for now.", causes: [ev.id] });
      } else message(s, { fromId: st.id, channel: "email", subject: "Missed meeting", body: `We had ${hhmm(b.start)} on the calendar. Let me know if you still want to talk.`, causes: [ev.id] });
      continue;
    }
    if (b.status !== "done" && b.status !== "delegated") continue;
    const met = emit(s, { type: "meeting_held", title: b.title.replace(" (tentative)", "").replace(" (only slot)", ""), actor: "founder", causes: [meetEv], minute: b.start, data: { stakeholderId: st.id, purpose: b.meetingPurpose } });
    switch (b.meetingPurpose) {
      case "pitch": if (st.investor) runPitch(s, cfg, st, [met.id]); break;
      case "interview": {
        s.interviewsDone += 1;
        s.product.insight = clamp(s.product.insight + 8, 0, 100);
        const learned = st.priorities[0] ?? "their needs";
        const ev = emit(s, { type: "interview", title: `Interview insight from ${st.name}`, detail: `Top priority: ${learned}. Objection: ${st.boundaries[0] ?? "none stated"}.`, severity: "good", actor: st.id, causes: [met.id] });
        remember(s, st.id, `Was interviewed about ${cfg.business.product}`, ev.id, true);
        break;
      }
      case "demo": {
        s.interviewsDone += 1;
        s.product.insight = clamp(s.product.insight + 5, 0, 100);
        const quality = s.product.quality - s.product.bugs * 2;
        const ok = quality >= 55 && s.product.salesMode !== "none";
        const ev = emit(s, { type: "demo", title: ok ? `${st.name} wants to buy` : `${st.name} liked it but isn't buying yet`, detail: ok ? "Demo landed." : s.product.salesMode === "none" ? "Nothing on sale yet — they asked to be notified." : `Product quality (${quality}) didn't clear their bar.`, severity: ok ? "good" : "info", actor: st.id, causes: [met.id] });
        if (ok) {
          const c: Customer = { id: nextId(s, "cu"), name: st.name, segment: st.title, wtpCents: s.priceCents + dollars(10), qualityBar: 50, status: cfg.business.archetype === "tech" ? "customer" : "customer", firstDay: s.day, satisfaction: 75 };
          s.customers.push(c);
          sell(s, cfg, c, ev.id, 1);
          s.flags[`referrer_${st.id}`] = true;
        }
        remember(s, st.id, ok ? "Saw a demo and bought" : "Saw a demo, not ready to buy", ev.id, true);
        break;
      }
      case "negotiate":
        if (st.role === "lender") runLenderReview(s, cfg, st, [met.id]);
        else if (st.role === "distributor") runDistributorReview(s, cfg, st, [met.id]);
        else if (st.supplier) {
          const ev = emit(s, { type: "supplier_terms", title: `${st.name} offered better terms on volume`, detail: `5% off unit cost for orders ≥ ${st.supplier.moq * 2} units.`, actor: st.id, causes: [met.id] });
          s.flags[`volume_discount_${st.id}`] = true;
          remember(s, st.id, "Negotiated a volume discount", ev.id, true);
        }
        break;
      case "catchup": adjustRelationship(s, st.id, 6, 3); break;
      case "support":
        for (const c of s.customers.filter((x) => x.satisfaction < 60)) c.satisfaction += 6;
        break;
    }
  }
}

function productivity(s: SimState, totalWorkMin: number) {
  const base = 0.35 + 0.65 * (s.energy / 100);
  const overtime = Math.max(0, totalWorkMin - 600); // >10h of combined work
  return base * (overtime > 0 ? 1 - Math.min(0.5, overtime / 600) : 1);
}

function sell(s: SimState, cfg: SimConfig, c: Customer, causeId: string, units = 1) {
  const price = s.priceCents;
  const mode = s.product.salesMode;
  if (cfg.business.archetype === "tech") {
    c.status = "customer";
    post(s, "business", price, "revenue", `Subscription — ${c.name}`, causeId);
    return "sold";
  }
  const available = s.inventory.onHand - s.inventory.reserved;
  if (cfg.business.archetype === "consumer" && mode === "in_stock" && available < units) return "stockout";
  const order = { id: nextId(s, "ord"), day: s.day, customerId: c.id, units, priceCents: price, status: mode === "preorder" ? ("preorder" as const) : ("paid" as const), promisedDay: s.day + (mode === "preorder" ? s.product.promisedShipDays : (cfg.business.venture?.deliveryDays ?? 0) + 3) };
  if (cfg.business.archetype !== "consumer") order.status = "paid";
  s.orders.push(order);
  c.status = "customer";
  post(s, "business", price * units, "revenue", `Order ${order.id} — ${c.name}`, causeId);
  post(s, "business", -Math.round(price * units * 0.03), "fees", `Payment processing ${order.id}`, causeId);
  return "sold";
}

function demand(s: SimState, cfg: SimConfig, salesMin: number, prod: number) {
  const arch = ARCHETYPES[cfg.business.archetype];
  const venture = cfg.business.venture;
  const seed = cfg.seed;
  const day = s.day;
  const mkt = s.marketingQueue.filter((m) => m.day === day);
  const mktLeads = mkt.reduce((a, m) => a + (m.budgetCents / (venture?.acquisitionCents ?? arch.cplCents)) * (1 / (1 + m.budgetCents / dollars(600))), 0);
  const referrals = s.customers.filter((c) => c.status === "customer" && c.satisfaction >= 70).length * 0.04 + (Object.keys(s.flags).some((k) => k.startsWith("referrer_")) ? 0.5 : 0);
  const buyer = venture ? exoPick(seed, "buyer_segment", s.stakeholders.filter((x) => x.customer), day)?.customer : undefined;
  const affected = venture?.risk.day === day && venture.risk.effect === "demand";
  const organic = (venture?.leadsPerDay ?? arch.baseLeads) * (affected ? 0.55 : 1) * s.market.demandIndex * (0.6 + exo(seed, "organic", day) * 0.8) * (isWeekend(cfg.startDate, day) ? 1.2 : 1);
  const outreach = (salesMin / 60) * 1.1 * prod;
  const total = Math.floor(organic + outreach + mktLeads + referrals);
  if (total <= 0) return;
  const causes = [...new Set(mkt.map((m) => m.eventId))];
  if (affected && s.flags.ventureRiskEvent) causes.push(String(s.flags.ventureRiskEvent));
  const competitorMin = Math.min(...Object.values(s.market.competitorPrices), Infinity);
  let sold = 0, stockouts = 0, waitlist = 0, tooExpensive = 0, quality = 0;
  const effQuality = clamp(s.product.quality - s.product.bugs * 2 + s.product.insight * 0.15, 0, 100);
  for (let i = 0; i < total; i++) {
    // Lead attributes are exogenous: identical across timelines for the same (day, i).
    const wtp = Math.round((buyer?.wtpCents ?? cfg.business.priceCents) * Math.exp(0.32 * exoNormal(seed, "wtp", day, i)));
    const bar = 35 + exo(seed, "qbar", day, i) * 40;
    const c: Customer = { id: nextId(s, "cu"), name: `${exoPick(seed, "fn", FIRST, day, i)} ${exoPick(seed, "ln", LAST, day, i)}`, segment: buyer?.segment ?? cfg.business.targetCustomer, wtpCents: wtp, qualityBar: Math.round(bar), status: "lead", firstDay: day, satisfaction: 60 };
    s.customers.push(c);
    if (s.product.salesMode === "none") { waitlist++; c.reason = "Joined waitlist — nothing on sale"; continue; }
    // Value perceived rises with quality; a cheaper competitor anchors expectations.
    const anchor = Number.isFinite(competitorMin) ? Math.min(1, (competitorMin * 1.8) / s.priceCents) : 1;
    const perceived = wtp * (0.55 + 0.6 * (effQuality / 100)) * (0.75 + 0.25 * anchor) * (s.product.salesMode === "preorder" ? 0.8 : 1);
    if (effQuality < bar) { c.status = "lost"; c.reason = "Quality didn't meet their bar"; quality++; continue; }
    const p = 1 / (1 + Math.exp(-(perceived - s.priceCents) / (0.12 * s.priceCents)));
    if (exo(seed, "buy", day, i) > p * 0.55) { c.status = "lost"; c.reason = perceived < s.priceCents ? "Too expensive for the perceived value" : "Chose an alternative"; tooExpensive++; continue; }
    const r = sell(s, cfg, c, causes[0] ?? "", 1);
    if (r === "stockout") { c.status = "lost"; c.reason = "Out of stock"; stockouts++; }
    else sold++;
  }
  if (cfg.business.archetype === "tech" && s.product.launched) {
    // new paying users this day
  }
  const ev = emit(s, { type: "demand", title: sold ? `${sold} new ${cfg.business.archetype === "tech" ? "subscriber" : "order"}${sold > 1 ? "s" : ""}` : waitlist ? `${waitlist} people joined the waitlist` : "No sales today", detail: `${total} leads: ${sold} bought${waitlist ? `, ${waitlist} waitlisted` : ""}${tooExpensive ? `, ${tooExpensive} declined on price/value` : ""}${quality ? `, ${quality} below quality bar` : ""}${stockouts ? `, ${stockouts} lost to stockouts` : ""}.`, severity: sold ? "good" : stockouts ? "warning" : "info", causes, data: { total, sold, waitlist, tooExpensive, quality, stockouts }, minute: hm(21) });
  if (stockouts > 0) emit(s, { type: "stockout", title: `${stockouts} sales lost to stockouts`, severity: "warning", causes: [ev.id], minute: hm(21) });
}

function operations(s: SimState, cfg: SimConfig, opsMin: number) {
  const seed = cfg.seed;
  const day = s.day;
  const venture = cfg.business.venture;
  const affected = venture?.risk.day === day;
  const disruptionDay = venture ? (venture.risk.effect === "disruption" ? venture.risk.day : null) : Number(s.flags.supplierDisruptionDay);
  // Supplier lots: exogenous disruption hits low-reliability suppliers on the disruption day
  for (const lot of s.inventory.lots.filter((l) => l.status === "in_production")) {
    const sup = stakeholder(s, lot.supplierId)!;
    if (day === disruptionDay && (sup.supplier?.reliability ?? 1) < 0.8 && !s.flags[`delayed_${lot.id}`]) {
      const delay = exoInt(seed, "disruption_len", 6, 9);
      lot.etaDay += delay;
      s.flags[`delayed_${lot.id}`] = true;
      const ev = emit(s, { type: "supplier_delay", title: `${sup.name}: production delayed ${delay} days`, detail: `${venture?.risk.title ?? (cfg.demo === "consumer" ? "Coating line backlog" : "Production backlog")}. New ETA Day ${lot.etaDay} (was Day ${lot.originalEtaDay}).`, severity: "critical", actor: sup.id, causes: [lot.eventId, affected ? String(s.flags.ventureRiskEvent ?? "") : ""] });
      s.flags.supplierDelayEvent = ev.id;
      message(s, { fromId: sup.id, channel: "email", subject: "Production update — delay", body: `We're behind schedule. Your ${lot.units} units will now be ready around Day ${lot.etaDay}. We can offer a 3% discount on your balance.`, causes: [ev.id], eventId: ev.id, actionable: { kind: "lot", refId: lot.id } });
      lot.balanceDueCents = Math.round(lot.balanceDueCents * 0.97);
      remember(s, sup.id, `Told the founder about a ${delay}-day delay`, ev.id);
    }
    if (day >= lot.etaDay) {
      lot.status = "arrived";
      s.inventory.onHand += lot.units;
      const ev = emit(s, { type: "inventory_arrived", title: `${lot.units} units arrived from ${sup.name}`, detail: `Balance of ${fmt(lot.balanceDueCents)} paid.`, severity: "good", causes: [lot.eventId, String(s.flags[`delayed_${lot.id}`] ? s.flags.supplierDelayEvent : "")] });
      post(s, "business", -lot.balanceDueCents, "inventory", `Balance due: ${lot.units} units (${sup.name})`, ev.id);
      lot.balanceDueCents = 0;
      s.flags.lastArrivalEvent = ev.id;
    }
  }
  // Wholesale reservation ships when stock exists
  const wholesale = Number(s.flags.wholesaleUnits ?? 0);
  if (wholesale > 0 && s.inventory.onHand >= wholesale) {
    s.inventory.onHand -= wholesale;
    s.inventory.reserved -= wholesale;
    s.flags.wholesaleUnits = 0;
    emit(s, { type: "wholesale_shipped", title: `Shipped ${wholesale} units to the retailer`, detail: `Net-30: ${fmt(Number(s.flags.receivableCents))} receivable after the simulation window.`, severity: "good" });
  }
  // Fulfillment (consumer/service)
  if (cfg.business.archetype !== "tech") {
    const queue = s.orders.filter((o) => o.status === "paid" || o.status === "preorder" || o.status === "backordered").sort((a, b) => a.day - b.day);
    let capacity = cfg.business.archetype === "consumer" ? Math.floor(20 + (opsMin / 60) * 25 + s.team.filter((t) => t.role === "ops").length * 40) : Math.floor(((opsMin / 60) + s.team.length * 6) / (cfg.business.archetype === "service" ? 2 : 10));
    if (venture) {
      const availableMin = opsMin + s.team.filter((member) => member.startDay <= day && member.role === "ops").reduce((sum, member) => sum + member.hoursPerDay * 60, 0);
      capacity = Math.floor(availableMin * (venture.revenue === "stock" ? venture.fulfillmentPerHour / 60 : 1 / venture.serviceMinutes));
      if (affected && (venture.risk.effect === "capacity" || (venture.risk.effect === "disruption" && venture.revenue !== "stock"))) capacity = Math.floor(capacity / 2);
    }
    let shipped = 0;
    const shipEv = emit(s, { type: "fulfillment", title: "Fulfillment", minute: hm(17) });
    for (const o of queue) {
      if (capacity <= 0) break;
      if (cfg.business.archetype === "consumer" && s.inventory.onHand - s.inventory.reserved < o.units) { if (o.status === "paid") o.status = "backordered"; continue; }
      if (cfg.business.archetype === "consumer") s.inventory.onHand -= o.units;
      o.status = "shipped";
      o.shippedDay = day;
      capacity--;
      shipped++;
      post(s, "business", -cfg.business.variableCostCents * o.units, "fulfillment", `Ship ${o.id}`, shipEv.id);
    }
    if (shipped) { shipEv.title = `Shipped ${shipped} order${shipped > 1 ? "s" : ""}`; shipEv.causes = s.flags.lastArrivalEvent ? [String(s.flags.lastArrivalEvent)] : []; }
    else s.events.splice(s.events.indexOf(shipEv), 1);
    // Delivery and quality outcomes
    for (const o of s.orders.filter((x) => x.status === "shipped" && x.shippedDay! + (venture?.deliveryDays ?? 3) <= day)) {
      o.status = "delivered";
      const c = s.customers.find((x) => x.id === o.customerId);
      const defect = 0.03 + (s.product.bugs * 0.01) + (!venture && s.unitCostCents < dollars(20) ? 0.04 : 0);
      if (exo(seed, "defect", o.id) < defect) {
        const ev = emit(s, { type: "return", title: `${c?.name ?? "A customer"} requested a refund`, detail: cfg.demo === "consumer" ? "Lid seal leaked. Refunded in full." : "The delivery did not meet expectations. Refunded in full.", severity: "warning", minute: hm(15) });
        o.status = "refunded";
        post(s, "business", -o.priceCents, "refund", `Return ${o.id}`, ev.id);
        if (c) { c.status = "refunded"; c.satisfaction = 30; }
        s.market.demandIndex = Math.max(0.5, s.market.demandIndex - 0.03);
      } else if (c) c.satisfaction = clamp(c.satisfaction + 10 - (o.shippedDay! > o.promisedDay ? 15 : 0), 0, 100);
    }
    // Late orders → complaints → refund requests → chargebacks (causal chain)
    const late = s.orders.filter((o) => ["preorder", "backordered", "paid"].includes(o.status) && o.promisedDay < day);
    if (late.length) {
      const delayCause = String(s.flags.supplierDelayEvent ?? "");
      const ev = emit(s, { type: "late_orders", title: `${late.length} order${late.length > 1 ? "s" : ""} past the promised ship date`, detail: "Customers are asking where their orders are.", severity: late.length > 5 ? "critical" : "warning", causes: [delayCause], minute: hm(12) });
      s.market.demandIndex = Math.max(0.5, s.market.demandIndex - 0.01 * Math.min(5, late.length));
      for (const o of late) { const c = s.customers.find((x) => x.id === o.customerId); if (c) c.satisfaction = Math.max(0, c.satisfaction - 6); }
      if (!s.messages.some((m) => m.day === day && m.subject.startsWith("Where is my order"))) message(s, { fromId: "system", channel: "email", subject: `Where is my order? (${late.length} customers)`, body: `Support inbox: ${late.length} customers past their promised date. Reply with an update or issue refunds.`, causes: [ev.id], eventId: ev.id, actionable: { kind: "order" } });
      const angry = late.filter((o) => day - o.promisedDay >= 4);
      if (angry.length) {
        const ev2 = emit(s, { type: "chargebacks", title: `${angry.length} customer${angry.length > 1 ? "s" : ""} filed chargebacks`, detail: `Card disputes after 4+ days late. Refunds plus $15 dispute fee each.`, severity: "critical", causes: [ev.id], minute: hm(16) });
        for (const o of angry) {
          o.status = "refunded";
          post(s, "business", -o.priceCents * o.units, "refund", `Chargeback ${o.id}`, ev2.id);
          post(s, "business", -1500, "fees", `Dispute fee ${o.id}`, ev2.id);
          const c = s.customers.find((x) => x.id === o.customerId);
          if (c) { c.status = "refunded"; c.satisfaction = 10; }
        }
        s.market.demandIndex = Math.max(0.5, s.market.demandIndex - 0.04);
        s.flags.chargebackEvent = ev2.id;
      }
    }
  } else {
    // SaaS: churn & outage
    const paying = s.customers.filter((c) => c.status === "customer");
    if ((day === (venture ? disruptionDay : Number(s.flags.outageDay)) || (affected && venture?.risk.effect === "capacity")) && s.product.launched && paying.length > 0) {
      const handled = opsMin >= 60 || s.team.some((t) => t.role === "engineer");
      const ev = emit(s, { type: "outage", title: venture?.risk.title ?? (handled ? "Service outage — contained in 40 minutes" : "Service outage — down for 6 hours"), detail: handled ? "You had time blocked for ops and caught it fast." : "Nobody was on ops; users noticed before you did.", severity: handled ? "warning" : "critical", causes: affected ? [String(s.flags.ventureRiskEvent ?? "")] : [] });
      if (!handled) for (const c of paying) c.satisfaction -= 20;
      s.flags.outageEvent = ev.id;
    }
    for (const c of paying) {
      const churnP = c.satisfaction < 40 ? 0.12 : s.product.bugs > 3 ? 0.04 : 0.008;
      if (exo(seed, "churn", c.id, day) < churnP) {
        c.status = "churned";
        emit(s, { type: "churn", title: `${c.name} cancelled`, detail: c.satisfaction < 40 ? "Low satisfaction." : "Too many bugs.", severity: "warning", causes: [String(s.flags.outageEvent ?? "")] });
      }
    }
    // Monthly renewals on the subscription anniversary
    for (const c of paying) if (day > c.firstDay && (day - c.firstDay) % 30 === 0) post(s, "business", s.priceCents, "revenue", `Renewal — ${c.name}`);
    const active = s.customers.filter((c) => c.status === "customer").length + s.customers.filter((c) => c.status === "lead").length * 0.1;
    post(s, "business", -Math.round((venture ? 0 : 300) + active * cfg.business.variableCostCents), "infra", venture ? "Recurring service delivery" : "Cloud & API usage");
    if (!venture && active > 25 && !s.flags.infraSpike) {
      s.flags.infraSpike = true;
      const ev = emit(s, { type: "infra_spike", title: "Infrastructure bill jumped", detail: "AI API usage scaled faster than revenue. One-time overage charged.", severity: "warning" });
      post(s, "business", -dollars(180), "infra", "API overage", ev.id);
    }
  }
}

function personalFinance(s: SimState, cfg: SimConfig) {
  const f = { ...cfg.founder, ...housingCosts(s, cfg) };
  const day = s.day;
  const dom = dateForDay(cfg.startDate, day).getUTCDate();
  if (day % 14 === 5 && (s.employed || (s.flags.quitDay && Number(s.flags.quitDay) > day - 14))) {
    const pay = Math.round(((f.monthlyIncome * 12) / 26) * (s.jobHoursReduced ? 0.6 : 1));
    if (pay > 0) post(s, "personal", pay, "salary", "Paycheck (net)", emit(s, { type: "paycheck", title: `Paycheck ${fmt(pay)}`, severity: "good", minute: hm(9) }).id);
  }
  if (dom === f.rentDueDom && f.rent > 0) {
    const ev = emit(s, { type: "rent_paid", title: `Rent paid: ${fmt(f.rent)}`, severity: s.personal.balance < f.rent ? "critical" : "info", minute: hm(8) });
    post(s, "personal", -f.rent, "rent", "Rent", ev.id);
  }
  if (dom === 15 && f.monthlyDebt > 0) post(s, "personal", -f.monthlyDebt, "debt", "Loan/card minimum payment");
  post(s, "personal", -Math.round((f.monthlyLiving * 12) / 365), "living", "Groceries, transit & daily living");
  if (day === Number(s.flags.unexpectedExpenseDay)) {
    const amt = dollars(exoInt(cfg.seed, "unexpected_amt", 280, 820));
    const what = exoPick(cfg.seed, "unexpected_what", ["Laptop screen repair", "Urgent dental visit", "Phone replacement", "Car repair"]);
    const ev = emit(s, { type: "unexpected_expense", title: `${what}: ${fmt(amt)}`, severity: "warning" });
    post(s, "personal", -amt, "unexpected", what, ev.id);
  }
  if (s.personal.balance < 0 && !s.flags[`overdraft_${day}`]) {
    s.flags[`overdraft_${day}`] = true;
    emit(s, { type: "overdraft", title: "Personal account overdrawn", detail: `Balance ${fmt(s.personal.balance)}. In real life this means fees and stress — protect your housing money.`, severity: "critical", causes: [s.events.filter((e) => e.type === "transfer").pop()?.id] });
  }
}

function businessFixed(s: SimState, cfg: SimConfig) {
  post(s, "business", -Math.round((cfg.business.fixedMonthlyCents * 12) / 365), "fixed", cfg.business.venture ? `${cfg.business.industry} operating overhead` : "Software, storage & subscriptions");
  if (weekday(cfg.startDate, s.day) === 5) for (const t of s.team.filter((x) => x.startDay <= s.day)) post(s, "business", -t.weeklyCostCents, "payroll", `Weekly pay — ${t.name}`);
  for (const l of s.loans) if ((s.day - l.startDay) % 30 === 29) post(s, "business", -Math.round((l.principalCents * l.aprBps) / 10000 / 12), "loan", "Loan interest");
  if (s.business.balance < 0 && !s.flags[`biz_negative_${s.day}`]) {
    s.flags[`biz_negative_${s.day}`] = true;
    emit(s, { type: "cash_crunch", title: "Business account is negative", detail: "Bills are bouncing. Move money in, raise, or cut spending.", severity: "critical", causes: [String(s.flags.chargebackEvent ?? s.flags.supplierDelayEvent ?? "")] });
  }
}

function worldMoves(s: SimState, cfg: SimConfig) {
  const day = s.day;
  if (day === Number(s.flags.competitorMoveDay)) {
    const names = Object.keys(s.market.competitorPrices);
    if (names.length) {
      const n = names[0];
      const old = s.market.competitorPrices[n];
      s.market.competitorPrices[n] = Math.round(old * 0.85);
      emit(s, { type: "competitor_price", title: `${n} cut prices 15%`, detail: `${fmt(old)} → ${fmt(s.market.competitorPrices[n])}. Price-sensitive leads will compare.`, severity: "warning", actor: "world" });
    }
  }
  // Investors reconsider when bad news is public to them
  if (s.flags.chargebackEvent && !s.flags.investorConcern) {
    const open = s.offers.find((o) => o.kind === "investment" && (o.status === "open" || o.status === "accepted"));
    if (open) {
      s.flags.investorConcern = true;
      const inv = stakeholder(s, open.fromId)!;
      const ev = emit(s, { type: "investor_concern", title: `${inv.name} heard about the chargebacks`, severity: "warning", actor: inv.id, causes: [String(s.flags.chargebackEvent)] });
      remember(s, inv.id, "Learned of customer chargebacks from late deliveries", ev.id);
      message(s, { fromId: inv.id, channel: "email", subject: "Quick check-in", body: "I'm hearing customers are disputing charges over late deliveries. What happened, and what's the plan?", causes: [ev.id], eventId: ev.id, actionable: { kind: "reply" } });
      if (open.status === "open") { open.status = "expired"; }
    }
  }
  for (const o of s.offers.filter((x) => x.status === "open" && x.expiresDay < day)) o.status = "expired";
  // Personal stakeholders act on their own
  for (const st of s.stakeholders.filter((x) => x.kind === "personal")) {
    if (st.relationship < 45 && !s.flags[`strained_${st.id}`]) {
      s.flags[`strained_${st.id}`] = true;
      const ev = emit(s, { type: "relationship_strain", title: `${st.name} is pulling back`, detail: `Relationship ${st.relationship}/100 after missed or cancelled plans.`, severity: "warning", actor: st.id });
      message(s, { fromId: st.id, channel: "text", subject: "Hey", body: st.role === "partner" ? "Can we talk this weekend? Not about the business — about us and how this month is going." : st.role === "friend" ? "Feels like you've disappeared. I'm going to stop pinging you about plans for a bit — reach out when you're free." : st.role === "manager" ? "I've noticed your focus slipping. Let's make sure your core work is covered." : "We're worried about you. Please call.", causes: [ev.id], eventId: ev.id, actionable: { kind: "reply" } });
      if (st.role === "friend") for (const c of s.commitments.filter((x) => x.stakeholderId === st.id && x.status === "pending" && x.importance === 1)) c.status = "cancelled";
    }
  }
  // Manager notices sustained low energy
  const mgr = s.stakeholders.find((x) => x.role === "manager");
  if (mgr && s.employed) {
    const lowDays = s.records.slice(-3).filter((r) => r.energyEnd < 40).length;
    if (lowDays >= 3 && !s.flags.mgrNoticed) {
      s.flags.mgrNoticed = true;
      adjustRelationship(s, mgr.id, -6, -8);
      const ev = emit(s, { type: "manager_notice", title: `${mgr.name} noticed you're exhausted`, severity: "warning", actor: mgr.id });
      message(s, { fromId: mgr.id, channel: "email", subject: "Checking in", body: "You've seemed exhausted in meetings this week. Is everything okay? I need your project on track for the quarterly review.", causes: [ev.id], eventId: ev.id, actionable: { kind: "reply" } });
    }
    if (day === 20 && !s.flags.reviewDone) {
      s.flags.reviewDone = true;
      const ok = mgr.trust >= 50;
      emit(s, { type: "performance_review", title: ok ? "Quarterly review: meets expectations" : "Quarterly review: performance concerns", detail: ok ? "Your job is stable." : "Placed on an improvement plan. Your income is at risk if focus doesn't recover.", severity: ok ? "good" : "critical", actor: mgr.id });
    }
  }
  // Tech: accelerator deadline nudges; consumer: distributor reaches out with traction
  if (cfg.business.archetype === "consumer" && !s.flags.distributorPing && s.orders.filter((o) => o.status !== "refunded").length >= 12) {
    s.flags.distributorPing = true;
    const d = s.stakeholders.find((x) => x.role === "distributor");
    if (d) message(s, { fromId: d.id, channel: "email", subject: "Wholesale?", body: `A few of our customers asked about ${cfg.business.product}. Want to talk wholesale? Book a negotiation on a weekday.`, causes: [], actionable: { kind: "reply" } });
  }
  if (cfg.business.archetype === "tech" && day === 18) {
    const acc = stakeholder(s, "accel");
    if (acc) message(s, { fromId: acc.id, channel: "email", subject: "Applications close Day 24", body: "We'd love to see a pitch before applications close on Day 24. Standard deal: $50k for 5%.", causes: [] });
  }
}

/** Ends the current day: resolves the schedule, runs the world, records the day, opens the next one. */
export function endDay(s: SimState, cfg: SimConfig) {
  if (s.ended) return;
  const bedtime = Number(s.flags[`bedtime_${s.day}`] ?? s.bedtime);
  const conflicts = attendance(s);
  resolveCommitments(s);
  const use = accountDay(s, bedtime, s.wake);
  const blocks = dayBlocks(s).filter((b) => b.status === "done");
  const minOf = (k: string) => blocks.filter((b) => b.kind === k).reduce((a, b) => a + (b.end - b.start), 0);
  const prod = productivity(s, use.bizMin + use.jobMin);

  // Build progress (founder + engineers), with fatigue-driven defects
  const teamBuild = s.team.filter((t) => t.role === "engineer" && t.startDay <= s.day && !isWeekend(cfg.startDate, s.day)).reduce((a, t) => a + t.hoursPerDay, 0);
  const delegatedBuild = dayBlocks(s).filter((b) => b.status === "delegated" && b.kind === "build").reduce((a, b) => a + (b.end - b.start) / 60, 0);
  let buildHours = (minOf("build") / 60) * prod + teamBuild * 0.8 + delegatedBuild * 0.8;
  if (minOf("build") > 0 && s.energy < 45) {
    const hrs = Math.ceil(minOf("build") / 60);
    let bugs = 0;
    for (let h = 0; h < hrs; h++) if (exo(cfg.seed, "fatigue_bug", s.day, h) < 0.18) bugs++;
    if (bugs) {
      s.product.bugs += bugs;
      s.product.quality = Math.max(20, s.product.quality - bugs);
      emit(s, { type: "fatigue_bugs", title: `${bugs} bug${bugs > 1 ? "s" : ""} introduced while exhausted`, detail: `Energy ${s.energy}/100 during product work.`, severity: "warning", minute: hm(23) });
    }
  }
  if (s.product.bugs > 0 && buildHours >= 2 && s.energy >= 60) { s.product.bugs -= 1; buildHours -= 1; }
  for (const f of s.features.filter((x) => !x.shippedDay)) {
    if (buildHours <= 0) break;
    const take = Math.min(buildHours, f.hoursNeeded - f.hoursDone);
    f.hoursDone += take;
    buildHours -= take;
    if (f.hoursDone >= f.hoursNeeded - 1e-6) {
      f.shippedDay = s.day;
      s.product.quality = Math.min(100, s.product.quality + (f.name.startsWith("MVP") ? 12 : 6));
      const cur = s.product.versions[s.product.versions.length - 1];
      s.product.versions.push({ ...cur, version: cur.version + 1, day: s.day, features: [...cur.features, f.name], changeNote: `Shipped: ${f.name}` });
      emit(s, { type: "feature_shipped", title: `Shipped: ${f.name}`, severity: "good", actor: "founder", minute: hm(22) });
    }
  }
  if (cfg.business.archetype !== "tech" && minOf("build") > 0) s.product.quality = Math.min(90, s.product.quality + (minOf("build") / 60) * prod * 0.4);

  meetingOutcomes(s, cfg);
  demand(s, cfg, minOf("sales") + dayBlocks(s).filter((b) => b.status === "delegated" && b.kind === "sales").reduce((a, b) => a + (b.end - b.start), 0) + s.team.filter((t) => t.role === "sales" && t.startDay <= s.day).length * 300, prod);
  operations(s, cfg, minOf("ops") + dayBlocks(s).filter((b) => b.status === "delegated" && b.kind === "ops").reduce((a, b) => a + (b.end - b.start), 0));
  personalFinance(s, cfg);
  businessFixed(s, cfg);

  // Energy: sleep debt, overwork, and recovery from rest, exercise and people
  const sleep = use.sleepMin;
  s.sleepDebtMin = Math.max(0, s.sleepDebtMin + (450 - sleep) - (sleep >= 480 ? 30 : 0));
  const workLoad = use.bizMin + use.jobMin;
  const restore = Math.min(10, use.restMin / 30) + (use.exerciseMin > 0 ? 4 : 0) + Math.min(6, use.personalMin / 40);
  s.energy = Math.round(clamp(92 - s.sleepDebtMin / 9 - Math.max(0, workLoad - 540) / 12 + restore - 6, 5, 100));
  if (sleep < 300) emit(s, { type: "short_sleep", title: `Only ${(sleep / 60).toFixed(1)}h of sleep`, detail: "Simulated consequence: focus and mood drop tomorrow. (In real life: please sleep.)", severity: "warning", minute: bedtime % 1440 });

  worldMoves(s, cfg);

  const honored = s.commitments.filter((c) => c.day === s.day && c.status === "honored").length;
  const missed = s.commitments.filter((c) => c.day === s.day && c.status === "missed").length;
  s.records.push({ day: s.day, sleepMin: sleep, bizMin: use.bizMin, jobMin: use.jobMin, personalMin: use.personalMin, restMin: use.restMin, exerciseMin: use.exerciseMin, energyEnd: s.energy, commitmentsHonored: honored, commitmentsMissed: missed, personalCash: s.personal.balance, businessCash: s.business.balance, revenueToDate: s.business.txns.filter((t) => t.category === "revenue" || t.category === "refund").reduce((a, t) => a + t.amount, 0), customers: payingCustomers(s) + s.orders.filter((o) => o.status !== "refunded").length, workMode: s.workMode, conflicts });

  if (s.day >= SIM_DAYS) {
    s.ended = true;
    emit(s, { type: "sim_end", title: "Day 30 complete", detail: "The simulation is over. Your debrief is ready.", severity: "info", minute: hm(23, 59) });
    return;
  }
  s.day += 1;
  beginDay(s, cfg);
}
