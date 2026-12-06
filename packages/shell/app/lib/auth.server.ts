import { impersonatable, shellAuth } from "@poc/auth/react-router.server";
import { currentRuntime } from "@poc/frame/isolation.server";
import { Resource } from "sst";

import { appUrls } from "./apps.server";

/**
 * The Shell's sign-in, as its own Auth0 client (ADR 0004). Deployed stages
 * without a domain have no links and no `SHELL_URL`, so every page says
 * sign-in isn't configured. Impersonation (ADR 0015) is on only on a dev
 * server with `POC_IMPERSONATE` set and both its links, which `qa` lacks.
 */
export const auth = shellAuth({
  appUrls: Object.values(appUrls()),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "ShellAuth" in Resource ? Resource.ShellAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  impersonate: impersonatable(currentRuntime()),
  impersonationRecord:
    "ImpersonationRecord" in Resource
      ? Resource.ImpersonationRecord
      : undefined,
  impersonationLookup:
    "ImpersonationLookup" in Resource
      ? Resource.ImpersonationLookup
      : undefined,
});
