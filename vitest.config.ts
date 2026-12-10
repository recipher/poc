import { defineConfig } from "vitest/config";
import { coverage } from "./vitest.coverage.ts";

// infra/'s and scripts/' tests, run from the root. Each package has its own
// config.
export default defineConfig({
  test: {
    include: ["{infra,scripts}/**/*.test.ts"],
    coverage: coverage(["infra/**/*.{ts,tsx}", "scripts/maintenance/**/*.ts"]),
  },
});
