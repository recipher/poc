import { router } from "./router";

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  router: { instance: router, path: "/_apps/home" },
  // Matches the fixed port and base path in packages/home/vite.config.ts.
  dev: { url: "http://localhost:5174/_apps/home" },
});
