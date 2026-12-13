"use client";

import { useState } from "react";
import { Bell, Mail, MessageCircle, Phone } from "lucide-react";
import { fmt } from "@/engine/money";
import { hhmm } from "@/engine/time";
import type { Message, Offer } from "@/engine/types";
import { Conversation } from "@/components/conversation";
import { Meeting } from "@/components/meeting";
import { Button, Card, cn, Empty, inputCls, Modal, Pill, SectionTitle, textareaCls } from "@/components/ui";
import { useWorld } from "@/components/workspace";

const ICON = { email: Mail, text: MessageCircle, call: Phone, notification: Bell };

export function InboxView() {
  const { state } = useWorld();
  const [filter, setFilter] = useState<"all" | "business" | "personal" | "open">("all");
  const msgs = state.messages.filter((m) => m.day <= state.day).slice().reverse().filter((m) => {
    const st = state.stakeholders.find((s) => s.id === m.fromId);
    if (filter === "business") return !st || st.kind === "business";
    if (filter === "personal") return st?.kind === "personal";
    if (filter === "open") return !m.handled && !!m.actionable;
    return true;
  });
  const [sel, setSel] = useState<string | null>(msgs[0]?.id ?? null);
  const m = state.messages.find((x) => x.id === sel);
  return (
    <div>
      <SectionTitle eyebrow="Inbox" title="What the world wants from you">
        <div className="flex gap-1 p-1 bg-paper-2 rounded-lg text-[13px]">
          {(["all", "open", "business", "personal"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={cn("px-3 h-8 rounded-md capitalize", filter === f ? "bg-card shadow-sm font-medium" : "text-muted")}>{f}</button>)}
        </div>
      </SectionTitle>
      {msgs.length === 0 ? <Empty title="Nothing here yet">Messages arrive as the world reacts to your decisions — and as people make their own plans.</Empty> : (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5">
          <Card className="overflow-hidden max-h-[70vh] overflow-y-auto">
            {msgs.map((x) => {
              const st = state.stakeholders.find((s) => s.id === x.fromId);
              const I = ICON[x.channel];
              return (
                <button key={x.id} onClick={() => setSel(x.id)} className={cn("w-full text-left px-4 py-3 border-b border-line/70 flex gap-3", sel === x.id ? "bg-paper-2" : "hover:bg-paper-2/50")}>
                  <I size={15} className="text-muted mt-1 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className={cn("text-sm truncate", !x.handled && x.actionable && "font-semibold")}>{st?.name ?? "DAYZERO"}</span><span className="ml-auto text-[11px] text-muted tabular shrink-0">D{x.day}</span></div>
                    <div className="text-sm text-ink-2 truncate">{x.subject}</div>
                    {!x.handled && x.actionable && <Pill tone="accent" className="mt-1">Needs a response</Pill>}
                  </div>
                </button>
              );
            })}
          </Card>
          {m ? <MessageDetail key={m.id} m={m} /> : <Empty title="Select a message" />}
        </div>
      )}
    </div>
  );
}

function MessageDetail({ m }: { m: Message }) {
  const { state, run } = useWorld();
  const st = state.stakeholders.find((s) => s.id === m.fromId);
  const offer = m.actionable?.kind === "offer" ? state.offers.find((o) => o.id === m.actionable!.refId) : undefined;
  const [reply, setReply] = useState("");
  const [talk, setTalk] = useState(false);
  const [call, setCall] = useState(false);
  const late = m.subject.startsWith("Where is my order");
  return (
    <Card className="p-6">
      <div className="text-xs text-muted">{st ? `${st.name} · ${st.title}` : "DAYZERO system"} · Day {m.day}, {hhmm(m.minute)} · {m.channel}</div>
      <h3 className="font-serif text-[28px] leading-tight mt-1">{m.subject}</h3>
      <div className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{m.body}</div>
      {offer && <OfferCard o={offer} />}
      {late && !m.handled && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => run({ type: "refund_orders", scope: "late" })}>Refund late orders</Button>
          <Button onClick={() => run({ type: "reply_message", messageId: m.id, text: "Sorry — our manufacturer was delayed. Your order ships as soon as stock lands; reply for a full refund anytime." })}>Send an honest update</Button>
        </div>
      )}
      {st && !m.handled && !late && (
        <form className="mt-6 space-y-2" onSubmit={async (e) => { e.preventDefault(); if (reply.trim() && (await run({ type: "reply_message", messageId: m.id, text: reply }))) setReply(""); }}>
          <textarea className={textareaCls} rows={3} placeholder={`Reply to ${st.name.split(" ")[0]}…`} value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="flex gap-2 justify-end"><Button type="button" variant="quiet" onClick={() => setTalk(true)}>Talk it through live</Button><Button type="submit" variant="primary" disabled={!reply.trim()}>Send reply</Button></div>
          <p className="text-xs text-muted">Replies are recorded in their memory and affect trust. Answering promptly matters.</p>
        </form>
      )}
      {m.handled && <div className="mt-5 text-sm text-good">Handled.</div>}
      {st && <Button className="mt-4" size="sm" onClick={() => setCall(true)}><Phone size={15} /> Start a call</Button>}
      {talk && st && <div className="mt-6 pt-6 border-t border-line"><Conversation agentId={st.id} compact /></div>}
      {st && <Modal open={call} onClose={() => setCall(false)} title={"Call with " + st.name} dark wide>
        {call && <Meeting participants={[st]} agenda={m.subject} />}
      </Modal>}
    </Card>
  );
}

export function OfferCard({ o }: { o: Offer }) {
  const { state, run } = useWorld();
  const st = state.stakeholders.find((s) => s.id === o.fromId)!;
  const [amt, setAmt] = useState(o.amountCents / 100);
  const [eq, setEq] = useState((o.equityBps ?? 1000) / 100);
  const [counter, setCounter] = useState(false);
  return (
    <div className="mt-5 border border-line rounded-lg p-4 bg-paper-2/40">
      <div className="flex items-center gap-2"><span className="eyebrow">Simulated {o.kind} offer</span><Pill tone={o.status === "open" ? "accent" : o.status === "accepted" ? "good" : "neutral"}>{o.status}</Pill></div>
      <div className="text-2xl tabular mt-2">{fmt(o.amountCents)}{o.equityBps ? <span className="text-ink-2"> for {(o.equityBps / 100).toFixed(1)}%</span> : null}{o.aprBps ? <span className="text-ink-2"> at {(o.aprBps / 100).toFixed(1)}% APR</span> : null}</div>
      {o.equityBps ? <div className="text-xs text-muted mt-1 tabular">Your ownership would go from {(state.founderEquityBps / 100).toFixed(1)}% to {((state.founderEquityBps * (10000 - o.equityBps)) / 10000 / 100).toFixed(1)}%.</div> : null}
      {o.conditions.length > 0 && <ul className="mt-3 space-y-1 text-sm">{o.conditions.map((c) => <li key={c}>• {c}</li>)}</ul>}
      <div className="text-xs text-muted mt-2">Expires end of Day {o.expiresDay}. Fictional — not real investor interest.</div>
      {o.status === "open" && (
        <div className="flex flex-wrap gap-2 mt-4">
          <Button variant="primary" onClick={() => run({ type: "respond_offer", offerId: o.id, response: "accept" })}>Accept</Button>
          <Button onClick={() => run({ type: "respond_offer", offerId: o.id, response: "decline" })}>Decline</Button>
          {o.kind === "investment" && <Button variant="quiet" onClick={() => setCounter((c) => !c)}>Negotiate</Button>}
        </div>
      )}
      {counter && o.status === "open" && (
        <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <label className="text-xs">Amount ($)<input type="number" className={inputCls} value={amt} onChange={(e) => setAmt(parseInt(e.target.value) || 0)} /></label>
          <label className="text-xs">Equity (%)<input type="number" step="0.5" className={inputCls} value={eq} onChange={(e) => setEq(parseFloat(e.target.value) || 0)} /></label>
          <Button onClick={() => run({ type: "counter_offer", offerId: o.id, amountCents: Math.round(amt * 100), equityBps: Math.round(eq * 100) })}>Counter</Button>
          <p className="col-span-3 text-xs text-muted">{st.name} will accept only within their check size and valuation limits.</p>
        </div>
      )}
    </div>
  );
}
