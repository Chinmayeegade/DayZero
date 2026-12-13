import { assertCents, type Cents } from "./money";
import type { LedgerId, Message, Severity, SimEvent, SimState, Txn, TxnCategory } from "./types";

export function nextId(s: SimState, prefix: string): string {
  s.seq += 1;
  return `${prefix}_${s.seq}`;
}

export interface EmitOpts {
  type: string;
  title: string;
  detail?: string;
  actor?: SimEvent["actor"];
  severity?: Severity;
  causes?: (string | undefined)[];
  decisionId?: string;
  data?: Record<string, unknown>;
  minute?: number;
}

export function emit(s: SimState, o: EmitOpts): SimEvent {
  const ev: SimEvent = {
    id: nextId(s, "ev"),
    day: s.day,
    minute: o.minute ?? s.minute,
    type: o.type,
    title: o.title,
    detail: o.detail ?? "",
    actor: o.actor ?? "world",
    severity: o.severity ?? "info",
    causes: (o.causes ?? []).filter((c): c is string => !!c),
    decisionId: o.decisionId,
    data: o.data,
  };
  s.events.push(ev);
  return ev;
}

export function post(s: SimState, ledger: LedgerId, amount: Cents, category: TxnCategory, memo: string, eventId?: string, transferId?: string): Txn {
  assertCents(amount);
  const txn: Txn = { id: nextId(s, "tx"), ledger, day: s.day, amount, category, memo, eventId, transferId };
  const l = s[ledger];
  l.txns.push(txn);
  l.balance += amount;
  return txn;
}

/** Moves money between ledgers as a paired, balanced transfer. */
export function transfer(s: SimState, from: LedgerId, to: LedgerId, amount: Cents, memo: string, eventId?: string) {
  assertCents(amount);
  if (amount <= 0) throw new Error("transfer amount must be positive");
  if (from === to) throw new Error("cannot transfer to same ledger");
  const transferId = nextId(s, "xfer");
  const category: TxnCategory = from === "personal" ? "capital" : "owner_draw";
  const a = post(s, from, -amount, "transfer", memo, eventId, transferId);
  const b = post(s, to, amount, category, memo, eventId, transferId);
  return [a, b] as const;
}

/** Recomputes balance from transactions — used by tests and integrity checks. */
export function ledgerIntegrity(s: SimState): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  for (const id of ["personal", "business"] as const) {
    const sum = s[id].txns.reduce((a, t) => a + t.amount, 0);
    if (sum !== s[id].balance) problems.push(`${id} balance ${s[id].balance} != sum ${sum}`);
    for (const t of s[id].txns) if (!Number.isInteger(t.amount)) problems.push(`non-integer txn ${t.id}`);
  }
  const transfers = new Map<string, Txn[]>();
  for (const t of [...s.personal.txns, ...s.business.txns]) if (t.transferId) transfers.set(t.transferId, [...(transfers.get(t.transferId) ?? []), t]);
  for (const [id, legs] of transfers) {
    if (legs.length !== 2) problems.push(`transfer ${id} has ${legs.length} legs`);
    else if (legs[0].amount + legs[1].amount !== 0) problems.push(`transfer ${id} unbalanced`);
    else if (legs[0].ledger === legs[1].ledger) problems.push(`transfer ${id} same ledger`);
  }
  return { ok: problems.length === 0, problems };
}

export function message(s: SimState, m: Omit<Message, "id" | "day" | "read" | "handled" | "minute"> & { minute?: number }): Message {
  const msg: Message = { id: nextId(s, "msg"), day: s.day, minute: m.minute ?? s.minute, read: false, handled: false, ...m };
  s.messages.push(msg);
  return msg;
}

export function remember(s: SimState, stakeholderId: string, text: string, eventId?: string, shared = false) {
  const st = s.stakeholders.find((x) => x.id === stakeholderId);
  if (!st) return;
  st.memory.push({ day: s.day, text, eventId, shared });
  if (st.memory.length > 40) st.memory.splice(0, st.memory.length - 40);
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function adjustRelationship(s: SimState, id: string, delta: number, trustDelta = 0) {
  const st = s.stakeholders.find((x) => x.id === id);
  if (!st) return;
  st.relationship = clamp(Math.round(st.relationship + delta), 0, 100);
  st.trust = clamp(Math.round(st.trust + trustDelta), 0, 100);
}

export const stakeholder = (s: SimState, id: string) => s.stakeholders.find((x) => x.id === id);
