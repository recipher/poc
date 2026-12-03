import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // Fixed to match this package's port in infra/domain.ts.
  server: { port: 5175, strictPort: true },
  resolve: {
    tsconfigPaths: true,
  },
});
