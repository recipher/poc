import { router } from "./router";

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  router: { instance: router, path: "/_apps/worker" },
  // Matches the fixed port and base path in packages/worker/vite.config.ts.
  dev: { url: "http://localhost:5175/_apps/worker" },
});
