import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const packages = path.resolve(import.meta.dirname, "../../../packages");

// Resolves @poc/* to this checkout's packages, as a worktree's node_modules
// are the main checkout's.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [tailwindcss()],
  cacheDir: import.meta.dirname + "/cache",
  resolve: {
    dedupe: ["react", "react-dom", "react-router"],
    alias: [
      {
        find: /^@poc\/ui\/(components|lib|hooks|flags)\/(.*)$/,
        replacement: `${packages}/ui/src/$1/$2`,
      },
      {
        find: /^@poc\/chrome\/(.*)$/,
        replacement: `${packages}/chrome/src/$1`,
      },
    ],
  },
  oxc: { jsx: { runtime: "automatic" } },
  server: { port: 5996, strictPort: true, fs: { strict: false } },
});
