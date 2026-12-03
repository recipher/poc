import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Served under /_apps/worker by the Router (infra/worker.ts), so builds need a
// `base` matching `basename` in react-router.config.ts. The dev server must go
// without: SST insists `base` ends in a slash and `basename` doesn't, but
// React Router's dev server insists `basename` starts with `base`. SST reads
// the base path with a regex on this file, so keep it a string literal.
export default defineConfig(({ command }) => ({
  plugins: [tailwindcss(), reactRouter()],
  ...(command === "build" && { base: "/_apps/worker/" }),
  // Fixed to match `dev.url` in infra/worker.ts.
  server: { port: 5175, strictPort: true },
  resolve: {
    tsconfigPaths: true,
  },
}));
