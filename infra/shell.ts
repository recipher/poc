import { account } from "./account";
import { authLinks } from "./auth";
import { domain, shellUrl } from "./domain";
import { home } from "./home";
import { worker } from "./worker";

const url = shellUrl();

export const shell = new sst.aws.React("Shell", {
  path: "packages/shell",
  link: [home, worker, account, ...authLinks("shell")],
  domain: domain("platform"),
  // The Shell's own URL, for signing in. Unset on deployed stages without a
  // domain, which have no sign-in.
  environment: url ? { SHELL_URL: url } : {},
  // Matches the fixed port in packages/shell/vite.config.ts.
  dev: { url: "http://localhost:5173" },
});
