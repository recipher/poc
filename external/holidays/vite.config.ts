import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // Fixed to match Holidays' port in the platform's infra/domain.ts.
  server: { port: 5180, strictPort: true },
  resolve: {
    tsconfigPaths: true,
  },
});
