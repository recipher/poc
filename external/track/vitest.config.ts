import { configDefaults, defineConfig } from "vitest/config";

// Kept separate from vite.config.ts: the React Router plugin isn't meant to
// run under Vitest.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    // Playwright's, run by `npm run e2e`.
    exclude: [...configDefaults.exclude, "e2e/**"],
    setupFiles: ["./vitest.setup.ts"],
    // Room for a test's several 8 s waits (vitest.setup.ts) on a slow run.
    // The platform's copy, which this can't import, is in the poc repo's
    // vitest.timeouts.ts: keep the two the same.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // A migrated, seeded copy of Track's database for each test file.
    globalSetup: ["./vitest.global-setup.ts"],
  },
});
