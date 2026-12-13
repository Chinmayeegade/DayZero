import { test, expect, type Page } from "@playwright/test";
import { localVenture } from "../src/engine/venture";

async function openView(page: Page, label: string, mobile: boolean) {
  if (mobile) {
    await page.getByRole("button", { name: "More sections" }).click();
    await page.getByRole("dialog").getByRole("button", { name: label, exact: true }).click();
  } else {
    await page.locator("aside").getByRole("button", { name: label, exact: true }).click();
  }
}

async function demo(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: /Tidewell/ }).click();
  await page.getByRole("button", { name: "Close guide" }).click();
}

test("homepage preview covers every workspace and works without live providers", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let outbound = 0;
  await page.route(/\/api\/(vision|agent|venture|market-intelligence|research|bilt\/login)$/, (route) => {
    outbound++;
    return route.abort();
  });
  await page.goto("/");
  const carousel = page.getByRole("region", { name: "DAYZERO interactive application preview" });
  const chapters = carousel.getByLabel("Preview chapters");
  const names = ["Create a venture", "Today", "Market Intelligence", "Product Lab", "Inbox", "Boardroom", "Mock judging", "Business", "Business finances", "Bilt Life Context", "Calendar", "Personal life", "Parallel lives", "Debrief", "Launch plan"];
  await expect(chapters.getByRole("button")).toHaveCount(names.length);
  const play = carousel.getByRole("button", { name: "Play preview", exact: true });
  await expect(play).toBeVisible();
  for (const name of names) {
    const chapter = chapters.getByRole("button", { name, exact: true });
    await chapter.click();
    await expect(chapter).toHaveAttribute("aria-current", "step");
    await expect(carousel.locator(".tour-window-bar")).toContainText(name);
    await expect(carousel.locator(".tour-content")).toBeVisible();
  }
  await carousel.getByRole("button", { name: "Previous slide" }).click();
  await expect(carousel.locator(".tour-window-bar")).toContainText("Debrief");
  await carousel.getByRole("button", { name: "Next slide" }).click();
  await expect(carousel.locator(".tour-window-bar")).toContainText("Launch plan");
  await carousel.getByRole("button", { name: "Next slide" }).press("Home");
  await expect(carousel.locator(".tour-window-bar")).toContainText("Create a venture");
  await carousel.getByRole("button", { name: "Next slide" }).press("ArrowRight");
  await expect(carousel.locator(".tour-window-bar")).toContainText("Today");
  if (isMobile) {
    await carousel.locator(".tour-stage").evaluate((stage) => {
      const origin = new Touch({ identifier: 1, target: stage, clientX: 160, clientY: 50 });
      const finish = new Touch({ identifier: 1, target: stage, clientX: 55, clientY: 55 });
      stage.dispatchEvent(new TouchEvent("touchstart", { touches: [origin], bubbles: true }));
      stage.dispatchEvent(new TouchEvent("touchend", { changedTouches: [finish], bubbles: true }));
    });
    await expect(carousel.locator(".tour-window-bar")).toContainText("Market Intelligence");
  }
  await expect(carousel.getByRole("progressbar")).toHaveAttribute("aria-valuenow", /\d+/);
  const sound = carousel.getByRole("button", { name: "Sound off", exact: true });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await expect(carousel.getByRole("button", { name: "Sound on", exact: true })).toHaveAttribute("aria-pressed", "true");
  await carousel.getByRole("button", { name: "Sound on", exact: true }).click();
  await carousel.getByRole("button", { name: "Replay preview" }).click();
  await expect(carousel.locator(".tour-window-bar")).toContainText("Create a venture");
  await carousel.getByRole("button", { name: "Pause preview" }).click();
  await expect(play).toBeVisible();
  expect(outbound).toBe(0);
});

test("homepage preview progresses automatically and pauses while focused", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/");
  const carousel = page.getByRole("region", { name: "DAYZERO interactive application preview" });
  await carousel.scrollIntoViewIfNeeded();
  await expect(carousel.getByRole("button", { name: "Pause preview" })).toBeVisible();
  await page.clock.runFor(7900);
  await expect(carousel.locator(".tour-window-bar")).toContainText("Today");
  await carousel.getByRole("button", { name: "Next slide" }).focus();
  await page.clock.runFor(8900);
  await expect(carousel.locator(".tour-window-bar")).toContainText("Today");
});

test("cinematic preview selects chapters and starts a free-form venture", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Parallel lives", exact: true }).click();
  await expect(page.getByText("24-day promise")).toBeVisible();
  await page.getByRole("button", { name: "Play preview" }).click();
  await expect(page.getByRole("button", { name: "Pause preview" })).toBeVisible();
  await page.getByRole("link", { name: "Start your own business simulation" }).click();
  await expect(page.getByRole("heading", { name: "Tell me what you want to build." })).toBeVisible();
  const description = "A late-night bookstore and coffee shop";
  await page.route("**/api/venture", async (route) => {
    expect(route.request().postDataJSON().idea).toBe(description);
    await route.fulfill({ json: { venture: localVenture(description), mode: "offline" } });
  });
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill(description);
  await page.getByRole("button", { name: "Draft my world" }).click();
  await expect(page.getByText(/Which brings visitors in after dinner/)).toBeVisible();
  for (let step = 0; step < 5; step++) {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await expect(page.getByText(/Curate the opening shelf/).first()).toBeVisible();
  await page.getByRole("button", { name: "Begin Day 1" }).click();
  await expect(page.getByRole("region", { name: "Live the day" })).toBeVisible();
  await page.getByRole("button", { name: "Next situation" }).click();
  await expect(page.getByRole("button", { name: "Previous situation" })).toBeEnabled();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("investor and judge calls capture camera and screen frames, keep captions and assess answers", async ({ page, isMobile }) => {
  const frames: string[] = [];
  await page.addInitScript(() => {
    function fakeMedia(color: string) {
      const canvas = document.createElement("canvas");
      canvas.width = 240; canvas.height = 180;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = color; ctx.fillRect(0, 0, 240, 180);
      const stream = canvas.captureStream(20);
      requestAnimationFrame(() => ctx.fillRect(4, 4, 30, 30));
      return Promise.resolve(stream);
    }
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: () => fakeMedia("blue") });
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: () => fakeMedia("orange") });
    const heard: string[] = [];
    Object.defineProperty(window, "meetingSpeech", { value: heard });
    Object.defineProperty(window.speechSynthesis, "speak", { value: (line: SpeechSynthesisUtterance) => {
      heard.push(line.text);
      setTimeout(() => line.dispatchEvent(new Event("end")), 20);
    } });
    class FounderMic {
      onresult?: (event: unknown) => void;
      onend?: () => void;
      private stopped = false;
      start() { setTimeout(() => {
        if (this.stopped) return;
        this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "This is our stainless prototype." }], { isFinal: true })] });
        this.onend?.();
      }, 30); }
      stop() { if (!this.stopped) { this.stopped = true; this.onend?.(); } }
      abort() { this.stop(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: FounderMic });
  });
  await page.route("**/api/status", (r) => r.fulfill({ json: { llm: true, llmModel: "test-model", string: false, biltMcpLocal: false, biltCheckout: false, whop: false } }));
  await page.route("**/api/vision", (r) => r.fulfill({ json: { mode: "llm", observed: ["Colored rectangular test frame"], claims: [], intendedUse: "", design: [], specs: [], questions: [], limitations: [], unverified: [] } }));
  await page.route("**/api/agent", async (route) => {
    const { message, image } = route.request().postDataJSON();
    if (image) frames.push(image);
    await route.fulfill({ json: { mode: "llm", reply: message.includes("stainless") ? "How did you test the stainless finish?" : "Can you show the second view and explain what it proves?" } });
  });
  await demo(page);
  await openView(page, "Boardroom", isMobile);
  await page.getByRole("button", { name: "Join meeting" }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await expect.poll(() => page.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Capture frame" }).click();
  await page.getByRole("checkbox", { name: "Share product frame on next turn" }).check();
  await page.getByRole("button", { name: "Voice off" }).click();
  await page.getByRole("button", { name: "Start microphone" }).click();
  await expect(page.getByText("How did you test the stainless finish?")).toBeVisible();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByText("Screen share", { exact: true })).toBeVisible();
  await expect.poll(() => page.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Capture frame" }).click();
  await page.getByRole("button", { name: "Inspect and save evidence" }).click();
  await expect(page.getByText(/Saved to Product Lab/)).toBeVisible();
  await page.getByRole("checkbox", { name: "Share screen frame on next turn" }).check();
  await page.getByRole("textbox", { name: "Meeting message" }).fill("Here's the software walkthrough.");
  await page.getByRole("button", { name: "Send meeting message" }).click();
  await expect(page.getByText(/Can you show the second view/)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { meetingSpeech: string[] }).meetingSpeech)).toEqual([
    "How did you test the stainless finish?", "Can you show the second view and explain what it proves?",
  ]);
  expect(frames).toHaveLength(2);
  expect(frames[0]).not.toBe(frames[1]);

  await page.getByRole("button", { name: "Mock judging" }).click();
  await page.getByRole("button", { name: "Join meeting" }).click();
  for (const answer of ["The customer needs a lightweight product.", "We measured it with two samples."]) {
    await page.getByRole("textbox", { name: "Meeting message" }).fill(answer);
    await page.getByRole("button", { name: "Send meeting message" }).click();
    await expect(page.getByText(answer, { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "End and assess" }).click();
  await expect(page.getByText(/Founder said.+We measured it with two samples/)).toBeVisible();
  await expect(page.getByText(/Recorded visual evidence: Colored rectangular test frame/).first()).toBeVisible();
});

test("reviewed Bilt example requires consent before updating timeline costs", async ({ page, isMobile }) => {
  await demo(page);
  await openView(page, "Bilt Life Context", isMobile);
  await page.getByRole("button", { name: "Load synthetic demo context" }).click();
  await page.getByRole("button", { name: "Review costs for this timeline" }).click();
  await page.getByRole("combobox", { name: "Use a reviewed value for Housing per month" }).selectOption({ label: "Monthly rent (synthetic example) · $2,100" });
  await expect(page.getByRole("button", { name: "Confirm simulation costs" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /I reviewed these monthly totals/ }).check();
  await page.getByRole("button", { name: "Confirm simulation costs" }).click();
  await expect(page.getByText(/Current monthly amounts are \$2,100/)).toBeVisible();
  await page.getByRole("button", { name: "Restore onboarding amounts" }).click();
  await expect(page.getByText(/Current monthly amounts are \$1,850/)).toBeVisible();
});

test("market results require selection and appear in the debrief after approval", async ({ page, isMobile }) => {
  await page.route("**/api/market-intelligence", (route) => {
    expect(route.request().postDataJSON()).toEqual({ topic: "robotics" });
    return route.fulfill({ json: { snapshot: { topic: "robotics", retrievedAt: "2026-12-12T00:00:00.000Z", profiles: [
      { id: "Q123", name: "Fixture robotics supplier", description: "Fixture source description", website: "https://example.com/", match: "industry", founders: [] },
    ] } } });
  });
  await demo(page);
  await openView(page, "Market Intelligence", isMobile);
  await page.getByRole("textbox", { name: "Public market search term" }).fill("robotics");
  await page.getByRole("button", { name: "Search public records" }).click();
  const approve = page.getByRole("button", { name: "Approve selected for this timeline" });
  await expect(approve).toBeDisabled();
  await page.getByRole("checkbox", { name: /Review Fixture robotics supplier/ }).check();
  await approve.click();
  await expect(page.getByText("Approved for this life")).toBeVisible();
  await openView(page, "Debrief", isMobile);
  await expect(page.getByRole("link", { name: "Fixture robotics supplier" })).toHaveAttribute("href", "https://www.wikidata.org/wiki/Q123");
});

test("Bilt tool discovery recovers when the connection drops", async ({ page, isMobile }) => {
  await page.route("**/api/status", (r) => r.fulfill({ json: { biltMcpLocal: true } }));
  await page.route("**/api/bilt/status", (r) => r.fulfill({ json: { connected: true, accessNotEnabled: false } }));
  await page.route("**/api/bilt/tools", (r) => r.abort(), { times: 1 });
  await demo(page);
  await expect(page.getByRole("textbox", { name: "Decide in your own words" })).toBeVisible();
  await openView(page, "Bilt Life Context", isMobile);
  const list = page.getByRole("button", { name: "See what DAYZERO could read" });
  await list.click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn’t list Bilt tools. Try again." })).toBeVisible();
  await expect(list).toBeEnabled();
  await page.route("**/api/bilt/tools", (r) => r.fulfill({ json: { tools: [{ name: "Read example", readOnly: true }] } }));
  await list.click();
  await expect(page.getByRole("checkbox", { name: "Read example" })).toBeVisible();
});

test("camera and microphone permission denial leave text conversation available", async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) });
    class DeniedMic {
      onerror?: (event: { error: string }) => void;
      onend?: () => void;
      start() { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: DeniedMic });
  });
  await page.route("**/api/status", (r) => r.fulfill({ json: { llm: false, string: false, biltMcpLocal: false, biltCheckout: false, whop: false } }));
  await demo(page);
  await openView(page, "Boardroom", isMobile);
  await page.getByRole("button", { name: "Join meeting" }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await expect(page.getByText(/Camera access was unavailable or denied/)).toBeVisible();
  await page.getByRole("button", { name: "Start microphone" }).click();
  await expect(page.getByText(/Microphone permission was denied/)).toBeVisible();
  await page.getByRole("textbox", { name: "Meeting message" }).fill("Who should I talk to first?");
  await page.getByRole("button", { name: "Send meeting message" }).click();
  await expect(page.getByText(/Walk me through who buys/i)).toBeVisible();
});
