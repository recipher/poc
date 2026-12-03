import { defineConfig, devices } from "@playwright/test";

/** Each app's dev server, on the ports `infra/` fixes for `sst dev`. */
export const urls = {
  platform: "http://localhost:5173",
  home: "http://localhost:5174",
  worker: "http://localhost:5175",
  account: "http://localhost:5176",
} as const;

/** Stands in for `sst dev`'s link: `Resource.<Name>.url` reads this. */
function resource(url: string) {
  return JSON.stringify({ url });
}

const apps = { home: "Home", worker: "Worker", account: "Account" } as const;

/**
 * Runs against `npm run dev` if it's already up; otherwise starts the four
 * dev servers itself, wired as `sst dev` would, with no AWS involved.
 */
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npx react-router dev",
      cwd: "../core",
      url: urls.platform,
      reuseExistingServer: true,
      env: {
        SST_RESOURCE_Home: resource(urls.home),
        SST_RESOURCE_Worker: resource(urls.worker),
        SST_RESOURCE_Account: resource(urls.account),
      },
    },
    ...Object.keys(apps).map((app) => ({
      command: "npx react-router dev",
      cwd: `../${app}`,
      url: urls[app as keyof typeof apps],
      reuseExistingServer: true,
      env: { PLATFORM_URL: urls.platform },
    })),
  ],
});
