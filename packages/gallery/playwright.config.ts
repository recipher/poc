import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  // Starts the built gallery and the browser, and sets the addresses below
  // before the workers that read them start.
  globalSetup: "./global-setup.ts",
  fullyParallel: true,
  // Playwright's default, half the cores, leaves CI's 4 vCPUs part idle.
  workers: process.env.CI ? 4 : undefined,
  forbidOnly: !!process.env.CI,
  // A picture that only sometimes matches is a fault in its example.
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  // No `{platform}`: every picture is drawn by the same image.
  snapshotPathTemplate: "pictures/{arg}-{projectName}{ext}",
  // Only `npm run pictures` makes pictures: a missing one fails the check.
  updateSnapshots: "none",
  expect: {
    // Playwright's default, 0.2, doesn't see red turn to orange.
    toHaveScreenshot: { threshold: 0.05 },
  },
  use: {
    baseURL: process.env.GALLERY_URL,
    connectOptions: {
      wsEndpoint: process.env.GALLERY_BROWSER ?? "",
      // Lets the browser, in its container, reach the gallery on this machine.
      exposeNetwork: "<loopback>",
    },
    viewport: { width: 1024, height: 640 },
    trace: "retain-on-failure",
  },
  projects: [
    { name: "light", use: { colorScheme: "light" } },
    { name: "dark", use: { colorScheme: "dark" } },
  ],
});
