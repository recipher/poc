import { authLinks } from "./auth";
import { domain, packageUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = packageUrl("account");

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  link: authLinks("account"),
  domain: domain("account"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: shell && url ? { SHELL_URL: shell, APP_URL: url } : {},
  // Matches the fixed port in packages/account/vite.config.ts.
  dev: { url: "http://localhost:5176" },
});
