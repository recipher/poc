import { domain } from "./domain";

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  domain: domain("home"),
  // Matches the fixed port in packages/home/vite.config.ts.
  dev: { url: "http://localhost:5174" },
});
