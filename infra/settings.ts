// Settings: where a User changes what is theirs alone (ADRs 0031 and 0032).
// For now its component, its sign-in client and its `SettingsManagement`
// client (declared in `auth.ts`). Its database, its sweep and its links to
// `Bus` and `Novu` join it here as the Settings App grows.

import { impersonationEnvironment } from "@poc/auth/infra";

import { authLinks, settingsManagementLinks } from "./auth";
import { devUrl, domain, hostUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = hostUrl("settings");

export const settings = new sst.aws.React("Settings", {
  path: "packages/settings",
  link: [...authLinks("settings"), ...settingsManagementLinks()],
  domain: domain("settings"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: {
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
  },
  dev: { url: devUrl("settings") },
});
