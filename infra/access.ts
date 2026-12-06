import {
  accessManagementLinks,
  authLinks,
  impersonationEnvironment,
  impersonationLinks,
} from "./auth";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = packageUrl("access");

/**
 * Access, the Next.js App (ADR 0008), built with OpenNext. SST names the
 * component's IAM roles after it, and the AWS accounts deny creating any role
 * whose name contains `admin` or `Admin`, so no SST name here may contain it.
 */
export const access = new sst.aws.Nextjs("Access", {
  path: "packages/access",
  // Sign-in, Impersonation, and the Management API, which only Access may
  // call.
  link: [
    ...authLinks("access"),
    ...impersonationLinks(),
    ...accessManagementLinks(),
  ],
  domain: domain("access"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: {
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment(),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
  },
  dev: { url: devUrl("access") },
  // SST's default (3.9.14) predates Next 16.5, and forwards request headers
  // the proxy deleted (fixed in 4.1.10), which sign-in's User header relies
  // on. 4.2.x needs Next 16.4.5 or later.
  openNextVersion: "4.2.2",
});
