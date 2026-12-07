import { impersonationEnvironment } from "@poc/auth/infra";

import { authLinks } from "./auth";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = packageUrl("service");

export const service = new sst.aws.React("Service", {
  path: "packages/service",
  link: [...authLinks("service")],
  domain: domain("service"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: {
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
  },
  dev: { url: devUrl("service") },
});
