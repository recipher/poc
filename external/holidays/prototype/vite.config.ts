// PROTOTYPE, throwaway: the layout of Holidays' master-detail page (#256).
// Runs without AWS or sign-in: `npm run prototype`.
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [tailwindcss()],
  server: { port: 5181 },
  // The vendored @poc/* source imports React's CJS runtime: pre-bundle it.
  optimizeDeps: {
    include: [
      "react",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "react-dom",
      "react-dom/client",
    ],
  },
});
