import { domain } from "./domain";

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  domain: domain("account"),
  // Matches the fixed port in packages/account/vite.config.ts.
  dev: { url: "http://localhost:5176" },
});
