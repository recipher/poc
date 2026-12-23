import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

export default defineConfig({
  test: {
    coverage: coverage(["src/**/*.ts"]),
    testTimeout,
    unstubGlobals: true,
    setupFiles: ["../../vitest.console.ts"],
    // A migrated database holding the keys table, copied for each test file.
    globalSetup: ["./test/global-setup.ts"],
  },
});
