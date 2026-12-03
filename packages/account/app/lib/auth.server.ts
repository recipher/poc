import { createAuth } from "@poc/auth/server";
import { Resource } from "sst";

/**
 * This App's sign-in, as its own Auth0 client (ADR 0004). It may return to
 * the Shell's origin, which frames it. Deployed stages without a domain have
 * no links and no `APP_URL`, so every page says sign-in isn't configured.
 */
export const auth = createAuth({
  name: "account",
  url: process.env.APP_URL,
  returnToOrigins: process.env.SHELL_URL ? [process.env.SHELL_URL] : [],
  // Where Auth0 returns from a sign-out this App finishes (ADR 0005).
  role: { kind: "app", shellUrl: process.env.SHELL_URL },
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "AccountAuth" in Resource ? Resource.AccountAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
});
