import { account } from "./account";
import { access } from "./access";
import { authLinks, impersonationLinks } from "./auth";
import { devUrl, domain, shellUrl } from "./domain";
import { home } from "./home";
import { service } from "./service";
import { worker } from "./worker";

const url = shellUrl();

// The Users an Administrator may impersonate under `sst dev` (ADR 0015),
// from the developer's own environment. The Shell honours it only on a dev
// server.
const impersonate =
  $cli.command === "dev" ? process.env.POC_IMPERSONATE : undefined;

export const shell = new sst.aws.React("Shell", {
  path: "packages/shell",
  link: [
    home,
    worker,
    account,
    access,
    service,
    ...authLinks("shell"),
    ...impersonationLinks(),
  ],
  domain: domain("platform"),
  // The Shell's own URL, for signing in. Unset on deployed stages without a
  // domain, which have no sign-in.
  environment: {
    ...(url && { SHELL_URL: url }),
    ...(impersonate && { POC_IMPERSONATE: impersonate }),
  },
  dev: { url: devUrl("shell") },
});
