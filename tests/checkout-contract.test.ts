import { afterEach, expect, it, vi } from "vitest";
import { checkoutConfigured, createCheckoutSession, getCheckoutSession } from "@/lib/bilt/checkout";

const callbacks = {
  success: "http://localhost:45454/sim?checkout=success",
  cancel: "http://localhost:45454/sim?checkout=cancel",
  expired: "http://localhost:45454/sim?checkout=expired",
};

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("uses staging, organizer prices, and the same idempotency key on a checkout retry", async () => {
  vi.stubEnv("BILT_CHECKOUT_CLIENT_ID", "fictional-staging-id");
  vi.stubEnv("BILT_CHECKOUT_CLIENT_SECRET", "fictional-staging-secret");
  vi.stubEnv("BILT_CHECKOUT_CATALOG_JSON", JSON.stringify([{ skuId: "fixture-sku", title: "Fixture item", unitPriceCents: 2590 }]));
  const staging = "https://staging.partnerapi.biltrewards.com/partner/checkout/v1/checkout-sessions";
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/token")) return Response.json({ access_token: "fixture-token", expires_in: 600 });
    if (url === staging && init?.method === "POST") return Response.json({ data: { sessionId: "staging-session", launchCode: "test-code", status: "OPEN" } });
    if (url === staging + "/staging-session") return Response.json({ data: { status: "COMPLETED" } });
    throw new Error("Unexpected test request");
  });
  vi.stubGlobal("fetch", fetchMock);
  const requestId = "8fcfb96a-55bc-4c26-acf4-71c2fa587c74";
  for (let attempt = 0; attempt < 2; attempt++) {
    await expect(createCheckoutSession([{ skuId: "fixture-sku", quantity: 2 }], callbacks, { source: "test" }, requestId)).resolves.toMatchObject({ totalCents: 5180 });
  }
  const posts = fetchMock.mock.calls.filter(([url]) => url === staging);
  expect(posts).toHaveLength(2);
  expect(new Headers(posts[0][1]?.headers).get("Idempotency-Key")).toBe("dz_" + requestId);
  expect(posts[0][1]?.body).toEqual(posts[1][1]?.body);
  expect(JSON.parse(String(posts[0][1]?.body))).toMatchObject({
    lineItems: [{ integratorSkuId: "fixture-sku", quantity: 2, unitPriceCents: 2590, amountCents: 5180, currency: "USD" }],
    redirectOverrides: { paymentSuccess: callbacks.success },
  });
  await expect(getCheckoutSession("staging-session")).resolves.toEqual({ status: "COMPLETED" });
  vi.stubEnv("BILT_CHECKOUT_API_BASE", "https://partnerapi.biltrewards.com");
  expect(checkoutConfigured()).toBe(false);
});
