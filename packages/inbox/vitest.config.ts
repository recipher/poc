import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

// Next builds the App; Vitest only runs its tests. Its pages render in
// jsdom, as Access's do; the subscriber's and Novu setup's tests run on Node
// (`// @vitest-environment node`).
export default defineConfig({
  test: {
    coverage: coverage([
      "app/**/*.{ts,tsx}",
      "proxy.ts",
      "novu/**/*.ts",
      "subscriber/**/*.ts",
    ]),
    testTimeout,
    unstubGlobals: true,
    environment: "jsdom",
    setupFiles: ["../../vitest.console.ts", "./vitest.setup.ts"],
  },
});
