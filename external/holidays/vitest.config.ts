import { defineConfig } from "vitest/config";

// Kept separate from vite.config.ts: the React Router plugin isn't meant to
// run under Vitest.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // A migrated, seeded copy of Holidays' database for each test file.
    globalSetup: ["./vitest.global-setup.ts"],
  },
});
