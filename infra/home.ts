import { domain, platformUrl } from "./domain";

const shell = platformUrl();

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  domain: domain("home"),
  environment: shell ? { PLATFORM_URL: shell } : {},
  // Matches the fixed port in packages/home/vite.config.ts.
  dev: { url: "http://localhost:5174" },
});
