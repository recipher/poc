import { defineConfig } from "@playwright/test";

import suite from "./playwright.config.ts";

/**
 * A recorded walkthrough of Time, on the e2e suite's servers, seed and
 * fixed today: `npm run e2e -- --config playwright.demo.config.ts`.
 */
export default defineConfig({
  ...suite,
  testDir: "e2e/demo",
  testMatch: "*.demo.ts",
  outputDir: "test-results/demo",
  retries: 0,
  workers: 1,
  timeout: 10 * 60_000,
  expect: { timeout: 15_000 },
  use: {
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 720 },
    video: { mode: "on", size: { width: 1280, height: 720 } },
    launchOptions: { slowMo: 120 },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
