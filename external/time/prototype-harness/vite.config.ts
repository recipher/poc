// PROTOTYPE, throwaway (#1441).
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
export default defineConfig({
  root: import.meta.dirname + "/..",
  plugins: [
    tailwindcss(),
    {
      // Every address is the one page, so each template's can be opened.
      name: "one-page",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.headers.accept?.includes("text/html"))
            req.url = "/prototype-harness/index.html";
          next();
        });
      },
    },
  ],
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
  server: {
    port: 5997,
    strictPort: true,
    fs: { strict: false },
    // Edits aren't noticed here without it.
    watch: { usePolling: true, interval: 500 },
  },
});
