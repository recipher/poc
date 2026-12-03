import { domain, platformUrl } from "./domain";

const platform = platformUrl();

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  domain: domain("account"),
  environment: platform ? { PLATFORM_URL: platform } : {},
  // Matches the fixed port in packages/account/vite.config.ts.
  dev: { url: "http://localhost:5176" },
});
