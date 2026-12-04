import { appAuth } from "@poc/auth/react-router.server";
import { isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

/**
 * This App's sign-in, as its own Auth0 client (ADR 0004). Deployed stages
 * without a domain have no links and no `APP_URL`, so every page says sign-in
 * isn't configured.
 */
export const auth = appAuth("account", {
  // In Isolation, it signs in and out as an Isolated App (ADR 0006).
  isolated: isolated(),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "AccountAuth" in Resource ? Resource.AccountAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
});
