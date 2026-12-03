import { defineConfig, devices } from "@playwright/test";

/**
 * Each package's port for the suite: its own, 100 above the ports `infra/`
 * fixes for `sst dev`, so the suite can run while `npm run dev` is up.
 */
const ports = { shell: 5273, home: 5274, worker: 5275, account: 5276 } as const;

type Package = keyof typeof ports;

/** Each package's URL in the suite. */
export const urls = Object.fromEntries(
  Object.entries(ports).map(([name, port]) => [
    name,
    `http://localhost:${port}`,
  ]),
) as Record<Package, string>;

/** Stands in for `sst dev`'s link: `Resource.<Name>.url` reads this. */
function resource(url: string) {
  return JSON.stringify({ url });
}

const apps = ["home", "worker", "account"] as const;

/** Starts a package's dev server on its port for the suite. */
function server(name: Package, env: Record<string, string>) {
  return {
    command: `npx react-router dev --port ${ports[name]} --strictPort`,
    cwd: `../${name}`,
    url: urls[name],
    // Only ever the suite's own servers, left up by an earlier run.
    reuseExistingServer: true,
    env,
  };
}

/**
 * Starts the four dev servers on the suite's own ports, wired as `sst dev`
 * would wire them, with no AWS involved.
 */
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    server("shell", {
      SST_RESOURCE_Home: resource(urls.home),
      SST_RESOURCE_Worker: resource(urls.worker),
      SST_RESOURCE_Account: resource(urls.account),
    }),
    ...apps.map((app) => server(app, { SHELL_URL: urls.shell })),
  ],
});
