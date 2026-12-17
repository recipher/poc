// PROTOTYPE, throwaway: serves the Shell's chrome with a pretend App frame,
// without sign-in, AWS or a database, on a port of its own.
import tailwindcss from "@tailwindcss/vite";
import { realpathSync } from "node:fs";
import { defineConfig } from "vite";

const repo = import.meta.dirname + "/../../..";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [tailwindcss()],
  cacheDir: import.meta.dirname + "/cache",
  resolve: { dedupe: ["react", "react-dom", "react-router"] },
  oxc: { jsx: { runtime: "automatic" } },
  server: {
    port: 5996,
    strictPort: true,
    // node_modules may be a link to another checkout's.
    fs: { allow: [repo, realpathSync(repo + "/node_modules") + "/.."] },
  },
});
