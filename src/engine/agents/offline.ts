import { fmt } from "../money";
import type { AgentContext } from "./context";

/**
 * Deterministic, state-grounded agent voice used when no LLM is configured.
 * It reads the founder's message for topics, checks them against facts the agent can see,
 * and pushes back. It never invents numbers: every figure comes from the context.
 */
const TOPICS: Record<string, RegExp> = {
  price: /\b(price|pric|cost(s)? \$|\$\d+|expensive|cheap|premium|worth)\b/i,
  margin: /\b(margin|unit cost|cogs|landed|economics|profit)\b/i,
  competitor: /\b(compet|alternative|vs\.?|versus|hydro|yeti|stanley|chatgpt|incumbent)\b/i,
  durability: /\b(durab|last|warrant|break|leak|quality|steel|material|drop)\b/i,
  customers: /\b(customer|user|demand|traction|sales|orders|interview|waitlist|preorder)\b/i,
  team: /\b(team|hire|cofounder|full[- ]time|quit|job|part[- ]time)\b/i,
  timeline: /\b(ship|deliver|timeline|launch|when|days|weeks|eta|delay)\b/i,
  raise: /\b(raise|invest|valuation|equity|terms|check|round|funding|safe)\b/i,
  sorry: /\b(sorry|apolog|my bad|i messed up)\b/i,
  plans: /\b(dinner|birthday|tonight|weekend|reschedul|cancel|plans|time together|busy)\b/i,
};

function topicsOf(text: string) {
  return Object.entries(TOPICS).filter(([, re]) => re.test(text)).map(([k]) => k);
}

function pick<T>(arr: T[], n: number): T {
  return arr[((n % arr.length) + arr.length) % arr.length];
}

const numIn = (s: string) => s.match(/\$?\d[\d,]*(\.\d+)?%?/g) ?? [];

export function offlineReply(ctx: AgentContext, founderText: string): string {
  const a = ctx.agent;
  const turn = ctx.conversation.filter((t) => t.speaker === a.id).length;
  const t = topicsOf(founderText);
  const price = fmt(ctx.product.priceCents);
  const altPrice = ctx.publicFacts.find((f) => f.startsWith("Competitor"))?.match(/\$[\d,.]+/)?.[0];
  const marginFact = ctx.roleFacts.find((f) => f.startsWith("Gross margin"));
  const revFact = ctx.roleFacts.find((f) => f.startsWith("Revenue"));
  const interviews = ctx.roleFacts.find((f) => f.startsWith("Customer interviews"));
  const profile = ctx.product.profile;
  const firstTurn = turn === 0;
  const claims = numIn(founderText);

  if (a.kind === "personal") {
    const plans = ctx.roleFacts.filter((f) => f.startsWith("Plans with"));
    const hist = ctx.roleFacts.find((f) => f.startsWith("This month"));
    if (t.includes("sorry")) return a.relationship < 50 ? `I appreciate you saying that. It's not about one night — ${hist ? hist.replace("This month the founder", "you've").toLowerCase() : "it's the pattern"}. What would actually be different next week?` : "Thanks for saying it. I know this month is a lot. Just tell me earlier next time, okay?";
    if (t.includes("plans")) return plans.length ? `${plans[0].replace("Plans with the founder: ", "We still have ")}. Are you actually going to make it, or should I plan around you?` : "We don't have anything on the calendar. Want to put something down — something you'll protect?";
    if (a.role === "partner" && /\b(savings|money|invest|transfer|rent)\b/i.test(founderText)) return `${ctx.roleFacts.filter((fact) => fact.startsWith("Shared household") || fact.startsWith("Personal savings")).join(" ")} I need to know rent is covered before more goes into the business. What's the reserve you want to protect?`;
    if (a.role === "manager") return t.includes("team") ? "I'm glad you told me directly. Side projects are your business as long as your deliverables don't slip and you're not using company time. Can you commit to that through the review?" : `${ctx.roleFacts.join(" ")} I need to know your core work is covered. What's your plan?`;
    return pick([
      `How are you actually doing? You've been ${a.relationship < 55 ? "hard to reach" : "pretty busy"} lately.`,
      "Tell me one thing that went well this week that isn't about the business.",
      `I miss just hanging out. ${plans[0] ? plans[0].replace("Plans with the founder: ", "") + " still on?" : "Free this weekend?"}`,
    ], turn);
  }

  switch (a.role) {
    case "investor": {
      const v = ctx.investorVerdict;
      const failing = v?.reasons.filter((r) => !r.ok).map((r) => r.text) ?? [];
      if (firstTurn) return `I'm ${a.name}, ${a.title.toLowerCase()}. ${a.priorities[0]} is what I care about most. Walk me through who buys ${ctx.product.name} and why they'd pay ${price}.`;
      if (claims.length && !ctx.roleFacts.some((f) => claims.some((c) => f.includes(c.replace(/[$,]/g, "")) || f.includes(c)))) return `You said ${claims.slice(0, 2).join(" and ")}. I don't see that in what you've shown me — ${revFact ?? "no revenue data"}. Is that a projection or something that has happened?`;
      if (t.includes("raise")) return v ? (v.decision === "pass" ? `Let me be straight: I'm not the right investor for this today. ${failing[0] ?? ""}` : `If we did something, it would be ${v.decision === "conditional" ? "conditional on" : "around"} ${v.decision === "conditional" ? failing.slice(0, 2).join(" and ").toLowerCase() : `${fmt(v.amountCents)} at roughly ${fmt(v.valuationCents)} pre`}. I'll follow up in writing after we finish.`) : "Let's talk terms after I understand the business.";
      if (t.includes("margin") || t.includes("price")) return `${marginFact ?? ""} After returns and marketing, what's your contribution margin per ${ctx.business.archetype === "tech" ? "customer" : "unit"}, and what's your plan if a competitor undercuts you${altPrice ? ` from ${altPrice}` : ""}?`;
      if (t.includes("competitor")) return `Everyone says they're different. What does your customer stop using when they buy you — and what would make them switch back?`;
      if (t.includes("customers")) return `${interviews ?? ""} What's the most common objection you've heard, and what did you change because of it?`;
      if (t.includes("team")) return ctx.roleFacts.find((f) => f.startsWith("Founder employment")) + " What would have to be true for you to go full-time, and when?";
      if (profile?.observed.length && turn === 2) return `The recorded observations are ${profile.observed.slice(0, 2).join(" and ")}. What evidence do you have for ${profile.claims[0] ?? "your main claim"}?`;
      return pick([
        `What's the biggest assumption in this plan that you haven't tested yet?`,
        failing[0] ? `My concern: ${failing[0]} How do you address that?` : `What happens to this business if you get no funding at all?`,
        `${revFact ?? ""} What does the next 30 days look like, specifically?`,
      ], turn);
    }
    case "judge":
      return judgeFollowUp(ctx, founderText, turn);
    case "customer": {
      if (firstTurn) return ctx.business.demo === "consumer" && (a.title.includes("$25") || /commuter/i.test(a.title)) ? `Honestly my ${altPrice ?? "cheaper"} bottle works fine. Why would I pay ${price}?` : `What problem does ${ctx.product.name} solve for me that I can't already solve?`;
      if (t.includes("durability") && profile?.observed.length) return `The recorded evidence includes ${profile.observed[0]}. What could you demonstrate to show it holds up in real use?`;
      if (t.includes("price")) return `At ${price}${altPrice ? `, compared with the ${altPrice} alternative` : ""}, what difference would I actually notice? Is there a guarantee?`;
      return pick([`Would I need to change how I do things to use it?`, `What do other people like me say after using it?`, `If I bought one today, when would it actually arrive?`], turn);
    }
    case "supplier": {
      const order = ctx.roleFacts.find((f) => f.startsWith("Our order"));
      if (t.includes("timeline")) return order ? `${order.replace("Our order with them", "Your order")}. We're doing our best. An expedited run is possible at a premium if timing is critical.` : "Lead time depends on our line schedule. Place the order and we'll confirm an ETA.";
      if (t.includes("price") || t.includes("margin")) return `${ctx.roleFacts.find((f) => f.startsWith("Our terms")) ?? ""} We can discuss a discount for larger volume — not on a first order of this size.`;
      return `Happy to help. ${ctx.roleFacts[0] ?? ""} What do you need from us?`;
    }
    case "lender":
      return t.includes("raise") || t.includes("price") ? "We look at repayment capacity, not the upside. What's your personal monthly income, and what happens to loan payments if sales are slower than you expect?" : "To start an application we'll schedule a review meeting. Bring income documentation and a use-of-funds breakdown.";
    case "distributor":
      return t.includes("customers") ? "Direct sales are a good sign. What's your sell-through per week, and your return rate?" : "We need 50% margin at wholesale and reliable restocks. Can you hit both?";
    case "expert":
      return pick([`What's your fully landed cost per ${ctx.business.archetype === "tech" ? "active user" : "unit"}, including returns? Most first-time founders are off by 20–40%.`, `What's your plan if your main supplier slips two weeks?`, `Which number would tell you to stop?`], turn);
    case "employee":
      return t.includes("price") || t.includes("team") ? `My rate is ${a.boundaries[0] ?? "fixed"}. With a clear spec I can take build work off your plate. What's the first milestone?` : "Send me the spec and the deadline and I'll give you an honest estimate.";
    default:
      return "Tell me more.";
  }
}

function judgeFollowUp(ctx: AgentContext, text: string, turn: number) {
  const dim = ctx.agent.criteria[0] ?? "overall";
  const claims = numIn(text);
  if (claims.length) return `You cited ${claims.slice(0, 2).join(", ")}. Which of those comes from your simulation record versus an estimate? On ${dim.toLowerCase()}, I need to know what's evidence.`;
  const observation = ctx.product.profile?.observed[0];
  const competitor = ctx.publicFacts.find((fact) => fact.startsWith("Competitor"));
  if (observation && turn % 2 === 0) return `Your recorded evidence includes “${observation}”. What does that establish for a buyer, and what would still need a test?`;
  if (competitor && turn % 3 === 2) return `${competitor} What would a side-by-side test show a buyer that these price assumptions can't?`;
  return pick([`I'm looking at ${dim.toLowerCase()}. Could you show the most important part of ${ctx.product.name} and explain what to look for?`, `Which part of the workflow could you demonstrate differently if this assumption turned out wrong?`, `If you had to cut half your scope, what would you keep for ${ctx.business.targetCustomer}?`], turn);
}
