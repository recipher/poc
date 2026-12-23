import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

export default defineConfig({
  test: {
    coverage: coverage(["src/**/*.{ts,tsx}"]),
    testTimeout,
    unstubGlobals: true,
    environment: "jsdom",
    setupFiles: ["../../vitest.console.ts", "./vitest.setup.ts"],
  },
});
