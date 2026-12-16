// PROTOTYPE (#847), throwaway: serves the Working pattern tab without
// sign-in, the Shell or a database, on a port of its own.
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
export default defineConfig({
  root: import.meta.dirname + "/..",
  plugins: [tailwindcss()],
  cacheDir: import.meta.dirname + "/cache",
  resolve: { dedupe: ["react", "react-dom", "react-router"] },
  optimizeDeps: {
    include: [
      "react",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "react-dom",
      "react-dom/client",
      "react-router",
    ],
  },
  oxc: { jsx: { runtime: "automatic" } },
  server: { port: 5997, strictPort: true, fs: { allow: [".."] } },
});
