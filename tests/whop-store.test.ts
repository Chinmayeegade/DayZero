import { afterEach, expect, it, vi } from "vitest";
import { persistVerifiedEvent, readEntitlement } from "@/lib/whop-store";

const { get, getWithMetadata, setJSON } = vi.hoisted(() => ({
  get: vi.fn(), getWithMetadata: vi.fn(), setJSON: vi.fn(),
}));
vi.mock("@netlify/blobs", () => ({ getStore: () => ({ get, getWithMetadata, setJSON }) }));

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("writes a verified entitlement atomically and ignores a retry after cancellation", async () => {
  vi.stubEnv("DAYZERO_WHOP_STORE", "netlify");
  let revision = 0;
  let record: { premium: boolean; receipts: string[] } | undefined;
  get.mockImplementation(() => record ?? null);
  getWithMetadata.mockImplementation(() => record ? { data: record, etag: String(revision) } : null);
  setJSON.mockResolvedValueOnce({ modified: false }).mockImplementation((_key, next, condition) => {
    expect(condition).toEqual(record ? { onlyIfMatch: String(revision) } : { onlyIfNew: true });
    record = next;
    revision++;
    return { modified: true };
  });
  const install = "test-installation";
  const data = { metadata: { dayzero_install_id: install } };
  await expect(persistVerifiedEvent("activate", { type: "membership.activated", data })).resolves.toEqual({ duplicate: false });
  await expect(readEntitlement(install)).resolves.toBe(true);
  await persistVerifiedEvent("cancel", { type: "membership.cancelled", data });
  await expect(persistVerifiedEvent("activate", { type: "membership.activated", data })).resolves.toEqual({ duplicate: true });
  await expect(readEntitlement(install)).resolves.toBe(false);
  expect(setJSON).toHaveBeenCalledTimes(3);
});
