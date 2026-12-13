import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "@playwright/test";

const baseURL = process.env.DAYZERO_REHEARSAL_URL || "https://dayzero-sim.netlify.app";
const origin = new URL(baseURL).origin;
if (!["localhost", "127.0.0.1", "dayzero-sim.netlify.app"].includes(new URL(baseURL).hostname)) throw new Error("Use a DAYZERO origin.");
const directory = path.resolve(process.env.DAYZERO_REVIEW_DIR || "playwright-report/final-product-review");
const idea = "A modular actuator kit for school robotics labs, with a safe low-force classroom mode, replaceable silicone grippers and teacher training. Sell the kit to programs and replacement parts separately.";
const topic = "robotics";
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const releaseEvidence = [];
let initialStorage;
let reviewedStorage;

async function readAppStorage(page) {
  return page.evaluate(() => Object.entries(localStorage).filter(([name]) => name.startsWith("dayzero.") && !name.startsWith("dayzero.bilt.")).map(([name, value]) => ({ name, value })));
}

try {
  for (const [size, profile] of [["desktop", { viewport: { width: 1440, height: 1000 } }], ["mobile", devices["Pixel 7"]]]) {
    const mobile = size === "mobile";
    const folder = path.join(directory, size);
    await mkdir(folder, { recursive: true });
    const context = await browser.newContext({ ...profile, baseURL, reducedMotion: "reduce", permissions: ["camera"], storageState: initialStorage ? { cookies: [], origins: [{ origin, localStorage: reviewedStorage ?? initialStorage }] } : undefined });
    const page = await context.newPage();
    const capture = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(folder, name + ".png"), fullPage: true, animations: "disabled" });
      releaseEvidence.push(size + "/" + name);
    };
    const to = async (view, text) => {
      await page.evaluate((hash) => { location.hash = hash; }, view);
      await page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout: 8000 });
    };
    try {
      await page.goto("/");
      await capture("01-landing");
      const chapters = page.getByLabel("Preview chapters");
      for (const [chapter, file] of [["Market Intelligence", "01b-preview-market"], ["Boardroom", "01c-preview-boardroom"], ["Parallel lives", "01d-preview-parallel-lives"]]) {
        await chapters.getByRole("button", { name: chapter, exact: true }).click();
        await capture(file);
      }
      await page.goto("/start");
      await page.getByRole("textbox", { name: "Your idea" }).fill(idea);
      await capture("02-original-onboarding");
      if (!mobile) {
        const [response] = await Promise.all([
          page.waitForResponse((res) => res.url().endsWith("/api/venture")),
          page.getByRole("button", { name: "Draft my world" }).click(),
        ]);
        const draft = await response.json();
        const mode = draft.mode;
        if (!mode) throw new Error(`Venture returned ${response.status()}.`);
        for (let index = 0; index < 5; index++) {
          const funding = page.getByLabel("Want outside investment?");
          if (await funding.isVisible()) await funding.selectOption("y");
          await page.getByRole("button", { name: "Continue", exact: true }).click();
        }
        await capture(`03-generated-world-${mode}`);
        await page.getByRole("button", { name: "Begin Day 1" }).click();
        await page.getByText("Company briefing", { exact: false }).waitFor();
        initialStorage = await readAppStorage(page);
      } else {
        await page.goto("/sim");
        await page.getByText("Company briefing", { exact: false }).waitFor();
      }
      await capture("04-founder-command-center");
      await to("market", "Public competitor discovery");
      if (!mobile) {
        await page.getByRole("textbox", { name: "Public market search term" }).fill(topic);
        const [response] = await Promise.all([
          page.waitForResponse((res) => res.url().endsWith("/api/market-intelligence")),
          page.getByRole("button", { name: "Search public records" }).click(),
        ]);
        if (response.ok()) {
          const candidates = page.getByRole("checkbox", { name: /^Review .+ for comparison$/ });
          if (await candidates.count() < 2) await candidates.first().waitFor({ timeout: 8000 });
          for (let index = 0; index < Math.min(3, await candidates.count()); index++) await candidates.nth(index).check();
          await page.getByRole("button", { name: "Approve selected for this timeline" }).click();
          await page.getByText("Approved for this life").waitFor();
          reviewedStorage = await readAppStorage(page);
        }
      }
      await capture("05-market-intelligence");
      const cited = page.getByText("Public profile and source", { exact: true }).first();
      if (await cited.count()) {
        await cited.click();
        await capture("06-competitor-profile-citation");
        const compare = page.getByRole("button", { name: "Compare selected" });
        if (await compare.isEnabled()) { await compare.click(); await capture("07-competitor-comparison"); }
      }
      await to("lab", "Build, show, and test your product");
      await capture("08-product-lab");
      await to("boardroom", "Face the room");
      await page.getByRole("button", { name: "Join meeting" }).click();
      await capture("09-active-investor-meeting");
      await page.getByRole("button", { name: "Camera", exact: true }).click();
      await page.waitForFunction(() => (document.querySelector("video")?.videoWidth ?? 0) > 0);
      await capture("10-investor-test-camera");
      await page.getByRole("button", { name: "Leave meeting" }).click();
      await page.getByRole("button", { name: "One-on-one" }).click();
      const world = await page.evaluate(() => {
        const raw = Object.entries(localStorage).find(([name]) => name.startsWith("dayzero.sim.sim-"))?.[1];
        return raw ? JSON.parse(raw).config.business.venture?.stakeholders ?? [] : [];
      });
      for (const role of ["customer", "supplier"]) {
        const stakeholder = world.find((person) => person.role === role);
        if (!stakeholder) continue;
        await page.getByRole("button", { name: stakeholder.name + " " + stakeholder.title }).click();
        await page.getByRole("button", { name: "Join meeting" }).click();
        await capture(`11-${role}-meeting`);
        await page.getByRole("button", { name: "Leave meeting" }).click();
      }
      await page.getByRole("button", { name: "Mock judging" }).click();
      await page.getByRole("button", { name: "Join meeting" }).click();
      await capture("12-mock-judging");
      await page.getByRole("button", { name: "End and assess" }).click();
      await to("business", "Cash by ledger");
      await capture("13-business-and-finance");
      await to("bilt", "Business runway");
      await capture("14-founder-runway");
      await page.getByRole("button", { name: "Load synthetic demo context" }).click();
      await page.getByRole("button", { name: "Review costs for this timeline" }).click();
      await page.getByRole("combobox", { name: "Use a reviewed value for Housing per month" }).selectOption({ label: "Monthly rent (synthetic example) · $2,100" });
      await page.getByRole("checkbox", { name: /I reviewed these monthly totals/ }).check();
      await page.getByRole("button", { name: "Confirm simulation costs" }).click();
      await capture("15-reviewed-synthetic-bilt");
      await to("life", "The rest of your life is still happening");
      await capture("16-personal-life");
      await to("today", "Company briefing");
      await page.getByRole("button", { name: "Move money" }).click();
      await page.getByRole("button", { name: "Business → You" }).click();
      await page.getByRole("spinbutton", { name: "Amount ($)" }).fill("500");
      await page.getByRole("button", { name: "Transfer", exact: true }).click();
      const warning = page.getByRole("button", { name: "Do it anyway" });
      if (await warning.isVisible()) await warning.click();
      await page.getByRole("dialog", { name: "Move money" }).waitFor({ state: "hidden" });
      await to("timeline", "Change one decision");
      const transfer = page.getByText(/^Pay yourself \$500 .*from the business$/).first();
      await transfer.locator("..").getByRole("button", { name: "What if not?" }).click();
      await page.getByRole("button", { name: "Remove it and replay everything else" }).click();
      await page.getByRole("combobox", { name: "Compare against" }).selectOption({ index: 1 });
      await page.getByText("Business cash difference").waitFor();
      await capture("17-parallel-lives");
      await to("debrief", "What this month taught you");
      await capture("18-debrief");
      await to("launch", "From simulation to the real first week");
      await capture("19-launch-plan");
    } catch (error) {
      console.warn(size, error.message);
      await capture("review-interruption").catch(() => {});
      process.exitCode = 1;
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  await writeFile(path.join(directory, "review-manifest.json"), JSON.stringify({ baseURL, note: "Fictional inputs; Chromium test camera; Bilt example is synthetic. Public market results are included only if the actual provider returned them.", files: releaseEvidence }, null, 2));
}
