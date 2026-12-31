// PROTOTYPE, never merge to main.
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname + "/..",
  plugins: [
    tailwindcss(),
    {
      name: "prototype-stubs",
      enforce: "pre",
      resolveId: (source) =>
        source.endsWith("track-data.server") ||
        source === "@poc/fga/react-router.server" ||
        source === "@poc/nudge/react-router"
          ? import.meta.dirname + "/stubs.ts"
          : undefined,
    },
    {
      name: "prototype-index",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.headers.accept?.includes("text/html")) {
            req.url = "/prototype-harness/index.html";
          }
          next();
        });
      },
    },
  ],
  cacheDir: import.meta.dirname + "/../node_modules/.vite-prototype",
  resolve: { dedupe: ["react", "react-dom", "react-router"] },
  optimizeDeps: {
    entries: ["prototype-harness/index.html"],
    include: [
      "react",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "react-dom",
      "react-dom/client",
      "react-router",
    ],
  },
  // Polled: the file watcher went quiet here and served old code.
  server: {
    watch: {
      usePolling: true,
      interval: 500,
      ignored: ["**/vendor/**", "**/.sst/**", "**/build/**"],
    },
    port: 5194,
    strictPort: true,
    fs: { strict: false },
  },
});
