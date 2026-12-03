import { domain, platformUrl } from "./domain";

const platform = platformUrl();

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  domain: domain("home"),
  environment: platform ? { PLATFORM_URL: platform } : {},
  // Matches the fixed port in packages/home/vite.config.ts.
  dev: { url: "http://localhost:5174" },
});
