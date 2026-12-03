import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // Fixed to match `dev.url` in infra/home.ts.
  server: { port: 5174, strictPort: true },
  resolve: {
    tsconfigPaths: true,
  },
});
