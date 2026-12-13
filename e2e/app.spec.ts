import { expect, test, type Page } from "@playwright/test";

async function openView(page: Page, label: string, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("button", { name: "More sections" }).click();
    await page.getByRole("dialog").getByRole("button", { name: label, exact: true }).click();
  } else {
    await page.locator("aside").getByRole("button", { name: label, exact: true }).click();
  }
}

test("landing page explains the product and links to the demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("ZERO").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /demo/i }).first()).toBeVisible();
});

test("guided consumer demo: act, end a day, branch a parallel life", async ({ page, isMobile }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /Tidewell/ }).click();
  await page.waitForURL(/\/sim/);
  await expect(page.getByRole("dialog", { name: "Guided demo" })).toBeVisible();
  // Guide step 1: order inventory (validated by the engine; warnings require confirmation)
  await page.getByRole("dialog", { name: "Guided demo" }).getByRole("button", { name: /Do it/ }).click();
  const confirm = page.getByRole("button", { name: /Do it anyway|Confirm|Proceed/i });
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await page.getByTestId("end-day").click();
  await expect(page.getByText(/Day 1/).first()).toBeVisible();
  await page.keyboard.press("Escape");

  await openView(page, "Parallel lives", isMobile);
  await page.getByRole("button", { name: /Branch from today/ }).click();
  await expect(page.locator("main").getByText(/What if… \(from Day 2\)/).first()).toBeVisible();

  await openView(page, "Business", isMobile);
  await expect(page.getByText("Business cash").first()).toBeVisible();
});

test("integrations degrade honestly without credentials", async ({ page, isMobile }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /Handoff/ }).click();
  await page.waitForURL(/\/sim/);
  await page.getByRole("button", { name: "Close guide" }).click();
  await openView(page, "Bilt Life Context", isMobile);
  await expect(page.getByText(/localhost:45454/).first()).toBeVisible();
  await page.getByRole("button", { name: /Load synthetic demo context/ }).click();
  await expect(page.getByText(/synthetic example/).first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await openView(page, "Launch plan", isMobile);
  await expect(page.getByText("Checkout not configured")).toBeVisible();
  await page.goto("/pricing");
  await expect(page.getByText(/Whop isn.t configured/)).toBeVisible();
});

test("APIs refuse unsafe or unconfigured operations", async ({ request }) => {
  const status = await (await request.get("/api/status")).json();
  expect(Object.values(status).every((v) => typeof v === "boolean" || typeof v === "string")).toBe(true);
  expect(JSON.stringify(status)).not.toMatch(/sk-|secret|token/i);
  const login = await request.get("/api/bilt/login", { maxRedirects: 0 });
  expect(login.status()).toBe(400);
  expect((await login.json()).error).toBe("redirect_not_approved");
  const cb = await request.get("/callback?code=x&state=forged", { maxRedirects: 0 });
  expect([302, 303, 307, 400]).toContain(cb.status());
  const ctx = await request.post("/api/bilt/context", { data: { tools: ["make_reservation"] } });
  expect(ctx.status()).toBe(401);
  const wh = await request.post("/api/whop/webhook", { data: { type: "membership.activated" } });
  expect(wh.ok()).toBe(false);
});
