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
    // Room for a test's several 4 s waits (vitest.setup.ts) on a slow run.
    testTimeout: 20_000,
    // A migrated, seeded copy of Time's database for each test file.
    globalSetup: ["./vitest.global-setup.ts"],
  },
});
