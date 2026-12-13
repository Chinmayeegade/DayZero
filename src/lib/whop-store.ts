import "server-only";
import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { entitlementChange, isEntitled, processWebhookEvent, type WhopEvent } from "./whop";

interface EntitlementRecord {
  premium: boolean;
  receipts: string[];
}

const durable = () => process.env.DAYZERO_WHOP_STORE === "netlify";
const store = () => getStore({ name: "dayzero-entitlements", consistency: "strong" });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function readEntitlement(install: string) {
  if (!durable()) return isEntitled(install);
  const record = await store().get(hash(install), { type: "json" }) as EntitlementRecord | null;
  return record?.premium === true;
}

export async function persistVerifiedEvent(id: string, event: WhopEvent) {
  if (!durable()) return processWebhookEvent(id, event);
  const change = entitlementChange(event);
  if (!change) return { duplicate: false };
  const blobs = store();
  const key = hash(change.install);
  const receipt = hash(id);
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await blobs.getWithMetadata(key, { type: "json" });
    const record = current?.data as EntitlementRecord | undefined;
    if (record?.receipts.includes(receipt)) return { duplicate: true };
    if (current && !current.etag) throw new Error("Entitlement version unavailable");
    const next: EntitlementRecord = { premium: change.premium, receipts: [...(record?.receipts ?? []).slice(-511), receipt] };
    const result = await blobs.setJSON(key, next, current ? { onlyIfMatch: current.etag! } : { onlyIfNew: true });
    if (result.modified) return { duplicate: false };
  }
  throw new Error("Entitlement record changed concurrently");
}
