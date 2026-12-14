import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

export default defineConfig({
  test: {
    coverage: coverage(["src/**/*.ts"]),
    testTimeout,
    // A migrated database holding an outbox, copied for each test file.
    globalSetup: ["./test/global-setup.ts"],
  },
});
