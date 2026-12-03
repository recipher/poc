import { router } from "./router";

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  router: { instance: router, path: "/_apps/account" },
  // Matches the fixed port and base path in packages/account/vite.config.ts.
  dev: { url: "http://localhost:5176/_apps/account" },
});
