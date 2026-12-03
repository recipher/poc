import { account } from "./account";
import { domain } from "./domain";
import { home } from "./home";
import { worker } from "./worker";

export const shell = new sst.aws.React("Shell", {
  path: "packages/shell",
  link: [home, worker, account],
  domain: domain("platform"),
  // Matches the fixed port in packages/shell/vite.config.ts.
  dev: { url: "http://localhost:5173" },
});
