import { appAuth, impersonatable } from "@poc/auth/next.server";
import { isolated } from "@poc/frame/isolation.server";
import { nextRuntime } from "@poc/frame/next.server";
import { Resource } from "sst";

const runtime = nextRuntime();

/**
 * Access's sign-in, as its own Auth0 client (ADR 0004). Deployed stages
 * without a domain have no links and no `APP_URL`, so every page says
 * sign-in isn't configured. It honours an Impersonation the Shell started
 * (ADR 0015) only on a dev server with `POC_IMPERSONATE` set and both its
 * links, which `qa` lacks.
 */
export const auth = appAuth("access", {
  // In Isolation, it signs in and out as an Isolated App (ADR 0006).
  isolated: isolated(runtime),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "AccessAuth" in Resource ? Resource.AccessAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  impersonate: impersonatable(runtime),
  impersonationRecord:
    "ImpersonationRecord" in Resource
      ? Resource.ImpersonationRecord
      : undefined,
  impersonationLookup:
    "ImpersonationLookup" in Resource
      ? Resource.ImpersonationLookup
      : undefined,
});
