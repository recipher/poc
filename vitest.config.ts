import { defineConfig } from "vitest/config";
import { coverage } from "./vitest.coverage.ts";

// infra/'s tests, run from the root. Each package has its own config.
export default defineConfig({
  test: {
    dir: "infra",
    coverage: coverage(["infra/**/*.{ts,tsx}"]),
  },
});
