import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";

export default defineConfig({
  test: {
    coverage: coverage(["src/**/*.ts"]),
    // A migrated database holding an outbox, copied for each test file.
    globalSetup: ["./test/global-setup.ts"],
  },
});
