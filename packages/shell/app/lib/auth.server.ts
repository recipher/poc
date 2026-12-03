import { createAuth } from "@poc/auth/server";
import { Resource } from "sst";

import { appUrls } from "./apps.server";

/**
 * The Shell's sign-in, as its own Auth0 client (ADR 0004). It may return to
 * each App's origin, for a Bridged Shell's own sign-in on an Own URL. Deployed
 * stages without a domain have no links and no `SHELL_URL`, so every page
 * says sign-in isn't configured.
 */
export const auth = createAuth({
  name: "shell",
  role: "shell",
  url: process.env.SHELL_URL,
  returnToOrigins: Object.values(appUrls()),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "ShellAuth" in Resource ? Resource.ShellAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  // Only the Shell signs out (ADR 0005).
  ownsSignOut: true,
});
