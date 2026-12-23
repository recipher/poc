import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

// Kept separate from vite.config.ts: the React Router plugin isn't meant to
// run under Vitest.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    coverage: coverage(["app/**/*.{ts,tsx}", "db/**/*.{ts,tsx}"]),
    testTimeout,
    unstubGlobals: true,
    environment: "jsdom",
    setupFiles: ["../../vitest.console.ts", "./vitest.setup.ts"],
    // A migrated, seeded copy of Service's database for each test file.
    globalSetup: ["./vitest.global-setup.ts"],
  },
});
