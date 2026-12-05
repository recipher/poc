import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage";

// Access's own logic, on Node: its route handlers' and Management API
// client's, and the browser helpers that need no DOM. Next builds the App;
// Vitest only runs these.
export default defineConfig({
  test: {
    coverage: coverage(["app/**/*.{ts,tsx}", "proxy.ts"]),
    environment: "node",
  },
});
