import { appAuth } from "@poc/auth/next.server";
import { isolated } from "@poc/frame/isolation.server";
import { nextRuntime } from "@poc/frame/next.server";
import { Resource } from "sst";

/**
 * Admin's sign-in, as its own Auth0 client (ADR 0004). Deployed stages
 * without a domain have no links and no `APP_URL`, so every page says
 * sign-in isn't configured.
 */
export const auth = appAuth("admin", {
  // In Isolation, it signs in and out as an Isolated App (ADR 0006).
  isolated: isolated(nextRuntime()),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "AdminAuth" in Resource ? Resource.AdminAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
});
