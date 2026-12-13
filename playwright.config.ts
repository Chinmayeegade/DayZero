import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const existingUrl = process.env.DAYZERO_E2E_URL;
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: existingUrl || `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: existingUrl ? undefined : {
    command: `npx next dev -p ${PORT}`,
    env: { DAYZERO_E2E_SERVER: "1", DAYZERO_LLM: "off" },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
