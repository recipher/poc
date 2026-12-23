import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

/**
 * Two projects: the server's modules under Node, against DynamoDB Local,
 * which the global setup brings up; and the panel under jsdom.
 */
export default defineConfig({
  test: {
    coverage: coverage(["src/**/*.{ts,tsx}"]),
    projects: [
      {
        test: {
          name: "server",
          include: [
            "src/server/**/*.test.ts",
            "src/checks/**/*.test.ts",
            "src/*.test.ts",
          ],
          environment: "node",
          testTimeout,
          unstubGlobals: true,
          setupFiles: ["../../vitest.console.ts"],
          globalSetup: ["./vitest.global-setup.ts"],
        },
      },
      {
        test: {
          name: "panel",
          include: ["src/panel/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          testTimeout,
          unstubGlobals: true,
          setupFiles: ["../../vitest.console.ts", "./vitest.setup.ts"],
        },
      },
    ],
  },
});
