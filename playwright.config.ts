import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "./apps/web/e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run start",
        url: `${baseURL}/api/health`,
        reuseExistingServer: true,
        timeout: 240_000,
        env: { PORT: new URL(baseURL).port || "3000" },
      },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
