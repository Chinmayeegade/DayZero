import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const base = process.env.DAYZERO_REHEARSAL_URL || "http://localhost:3112";
const directory = path.resolve(process.env.DAYZERO_REHEARSAL_DIR || "playwright-report/final-meeting-rehearsal");
const idea = process.env.DAYZERO_REHEARSAL_IDEA || "A recurring scheduling service for independent music teachers who share rehearsal studios. Teachers collect a monthly fee for recurring lesson slots and manage cancellations without double-booking rooms.";
const topic = process.env.DAYZERO_REHEARSAL_TOPIC || "appointment scheduling";
const landing = new URL(base);
if (!["localhost", "127.0.0.1", "dayzero-sim.netlify.app"].includes(landing.hostname)) throw new Error("Use a local DAYZERO server or its public Netlify site.");
await mkdir(directory, { recursive: true });

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const context = await browser.newContext({
  baseURL: base, viewport: { width: 1440, height: 1080 },
  permissions: ["camera", "microphone"], recordVideo: { dir: directory, size: { width: 1440, height: 1080 } },
});
const page = await context.newPage();
await page.addInitScript(() => {
  const speech = window.speechSynthesis;
  const speak = speech.speak.bind(speech);
  window.dayzeroRehearsalSpeech = [];
  speech.speak = (utterance) => {
    const record = { queuedAt: Date.now(), startedAt: null, endedAt: null, error: null };
    window.dayzeroRehearsalSpeech.push(record);
    utterance.addEventListener("start", () => { record.startedAt = Date.now(); });
    utterance.addEventListener("end", () => { record.endedAt = Date.now(); });
    utterance.addEventListener("error", (event) => { record.error = event.error; });
    speak(utterance);
  };
});
const video = page.video();
const start = Date.now();
const excerpts = [];
const findings = {};

async function view(name) {
  await page.locator("aside").getByRole("button", { name, exact: true }).click();
}

async function send(text) {
  await page.getByRole("textbox", { name: "Meeting message" }).fill(text);
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/agent") && response.request().method() === "POST", { timeout: 35_000 }),
    page.getByRole("button", { name: "Send meeting message" }).click(),
  ]);
  const data = await response.json();
  if (!response.ok() || data.mode !== "llm" || !data.reply) throw new Error(`A live AI turn was unavailable (${response.status()}).`);
  await page.getByText(data.reply, { exact: true }).waitFor({ state: "visible" });
  excerpts.push({ founder: text, modelReply: data.reply, elapsedMs: Date.now() - start });
}

try {
  await page.goto("/start");
  await page.getByRole("textbox", { name: "Your idea" }).fill(idea);
  const generated = page.waitForResponse((response) => response.url().endsWith("/api/venture"));
  await page.getByRole("button", { name: "Draft my world" }).click();
  const world = await (await generated).json();
  if (world.mode !== "llm") throw new Error("The venture draft used the offline provider.");
  findings.world = world.venture?.draft?.name ?? world.venture?.name ?? "Live venture draft";
  for (let index = 0; index < 5; index++) {
    const funding = page.getByLabel("Want outside investment?");
    if (await funding.isVisible()) await funding.selectOption("y");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await page.getByRole("button", { name: "Begin Day 1" }).click();
  await view("Market Intelligence");
  await page.getByRole("textbox", { name: "Public market search term" }).fill(topic);
  await page.getByRole("button", { name: "Search public records" }).click();
  const candidates = page.getByRole("checkbox", { name: /^Review .+ for comparison$/ });
  await candidates.first().waitFor({ timeout: 18_000 });
  const record = (await candidates.first().getAttribute("aria-label")) || (await candidates.first().evaluate((element) => element.labels?.[0]?.textContent ?? ""));
  findings.selectedPublicCandidate = record.replace(/^Review | for comparison$/g, "").trim();
  await candidates.first().check();
  await page.getByRole("button", { name: "Approve selected for this timeline" }).click();
  await page.getByText("Approved for this life").waitFor();
  await view("Boardroom");
  await page.getByRole("button", { name: "Join meeting" }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.waitForFunction(() => (document.querySelector("video")?.videoWidth ?? 0) > 0);
  await page.getByRole("button", { name: "Voice off" }).click();
  await send(`What would you ask about differentiation relative to ${findings.selectedPublicCandidate}, and what evidence would you want to see first?`);
  await page.getByRole("button", { name: "Send meeting message" }).waitFor();
  await page.screenshot({ path: path.join(directory, "investor-captions-test-camera.png"), fullPage: true });
  await page.getByRole("button", { name: "Capture frame" }).click();
  const inspection = page.waitForResponse((response) => response.url().endsWith("/api/vision"), { timeout: 25_000 });
  await page.getByRole("button", { name: "Inspect and save evidence" }).click();
  const image = await (await inspection).json();
  if (image.mode !== "llm" || !image.observed?.length) throw new Error("Live vision did not return observations.");
  await page.getByText(/Saved to Product Lab/).waitFor();
  findings.actualVisualObservations = image.observed;
  await page.screenshot({ path: path.join(directory, "live-vision-observations.png"), fullPage: true });
  const interrupt = page.getByRole("button", { name: "Interrupt reply" });
  if (await interrupt.isVisible()) await interrupt.click();
  await page.getByRole("checkbox", { name: "Share product frame on next turn" }).check();
  await send("I am sharing a synthetic test-camera frame. What is visibly present in this frame, and what would you ask me to demonstrate on a prototype next?");
  await page.screenshot({ path: path.join(directory, "live-visual-follow-up.png"), fullPage: true });
  await page.waitForTimeout(4500);
  await page.getByRole("button", { name: "Leave meeting" }).click();
  if (await page.locator("video").count()) throw new Error("Founder preview remained mounted after leaving.");
  findings.browserSpeechEvents = await page.evaluate(() => window.dayzeroRehearsalSpeech);
} finally {
  await context.close();
  if (video) await video.saveAs(path.join(directory, "browser-meeting.webm"));
  await browser.close();
  await writeFile(path.join(directory, "meeting-evidence.json"), JSON.stringify({
    video: "Playwright visual capture. The on-screen camera is Chromium's synthetic color test pattern. Founder input was typed.",
    audio: "Browser speech was enabled. Playwright browser videos contain no audio track.",
    findings,
    excerpts,
  }, null, 2));
}
