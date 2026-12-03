import { domain, shellUrl } from "./domain";

const shell = shellUrl();

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  domain: domain("account"),
  environment: shell ? { SHELL_URL: shell } : {},
  // Matches the fixed port in packages/account/vite.config.ts.
  dev: { url: "http://localhost:5176" },
});
