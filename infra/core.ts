import { account } from "./account";
import { home } from "./home";
import { router } from "./router";
import { worker } from "./worker";

export const core = new sst.aws.React("Core", {
  path: "packages/core",
  link: [home, worker, account],
  router: { instance: router },
  // Matches the fixed port in packages/core/vite.config.ts.
  dev: { url: "http://localhost:5173" },
});
