import { domain, platformUrl } from "./domain";

const shell = platformUrl();

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  domain: domain("account"),
  environment: shell ? { PLATFORM_URL: shell } : {},
  // Matches the fixed port in packages/account/vite.config.ts.
  dev: { url: "http://localhost:5176" },
});
