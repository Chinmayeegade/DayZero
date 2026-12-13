import { test } from "@playwright/test";
test.skip(!process.env.SHOTS, "screenshots only on demand");
test("screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/demo");
  await page.getByRole("button", { name: /Tidewell/ }).click();
  await page.waitForURL(/\/sim/);
  const g = page.getByRole("dialog", { name: "Guided demo" });
  for (let i = 0; i < 3; i++) {
    await g.getByRole("button", { name: /Do it/ }).click();
    const c = page.getByRole("button", { name: "Do it anyway" });
    if (await c.isVisible({ timeout: 800 }).catch(() => false)) await c.click();
    await page.waitForTimeout(300);
  }
  await g.getByRole("button", { name: /Advance 7/ }).click(); await page.waitForTimeout(500); await page.keyboard.press("Escape");
  await g.getByRole("button", { name: /Advance 10/ }).click(); await page.waitForTimeout(500); await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Close guide" }).click().catch(() => {});
  for (const v of ["today", "business", "life", "calendar", "boardroom", "debrief", "market", "lab"]) {
    await page.evaluate((h) => { location.hash = h; }, v); await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/shots/${v}.png`, fullPage: true });
  }
  await page.evaluate(() => { location.hash = "debrief"; }); await page.waitForTimeout(500);
  const t = page.getByRole("button", { name: /Test it/ }).first();
  if (await t.isVisible().catch(() => false)) { await t.click(); await page.waitForTimeout(1500); }
  await page.evaluate(() => { location.hash = "timeline"; }); await page.waitForTimeout(800);
  const sel = page.locator("select").first();
  const opts = await sel.locator("option").allTextContents();
  if (opts.length > 1) await sel.selectOption({ index: 1 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/shots/timeline.png", fullPage: true });
});
