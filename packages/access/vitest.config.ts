import { defineConfig } from "vitest/config";

// Access's own logic, on Node: its route handlers' and Management API
// client's, and the browser helpers that need no DOM. Next builds the App;
// Vitest only runs these.
export default defineConfig({
  test: {
    environment: "node",
  },
});
