import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // Fixed to match Expenses' port in the platform's infra/domain.ts.
  server: { port: 5188, strictPort: true },
  resolve: {
    tsconfigPaths: true,
  },
  // In development Vite bundles its `.ts` entries but not its `.tsx` ones, which
  // gives the page two copies of what both use, such as the toasts: one sent
  // from `@poc/ui/react-router` never reached the `Toaster`.
  optimizeDeps: { exclude: ["@poc/ui"] },
});
