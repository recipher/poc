import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // Lets Vite find the routes' dependencies (including @poc/ui's) before the
  // first page load, instead of optimising them then and reloading the page.
  future: { unstable_optimizeDeps: true },
} satisfies Config;
