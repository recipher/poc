import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname + "/..",
  plugins: [
    tailwindcss(),
    {
      name: "prototype-index-rewrite",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === "/" || req.url?.startsWith("/?")) {
            req.url =
              "/prototype-harness/index.html" + (req.url.slice(1) ?? "");
          }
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
  server: { port: 5179, strictPort: true, fs: { strict: false } },
});
