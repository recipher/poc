import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";

export default defineConfig({
  test: {
    coverage: coverage(["src/**/*.{ts,tsx}"]),
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
  },
});
