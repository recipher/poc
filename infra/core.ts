import { account } from "./account";
import { domain } from "./domain";
import { home } from "./home";
import { worker } from "./worker";

export const core = new sst.aws.React("Core", {
  path: "packages/core",
  link: [home, worker, account],
  domain: domain("platform"),
  // Matches the fixed port in packages/core/vite.config.ts.
  dev: { url: "http://localhost:5173" },
});
