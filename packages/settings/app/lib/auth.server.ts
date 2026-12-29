import { appAuth, impersonationOptions } from "@poc/auth/react-router.server";
import { administratorCheck, fgaReader, fgaReaderLink } from "@poc/fga";
import { currentRuntime, isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

const fga = fgaReaderLink(Resource);

/**
 * Settings' Auth0 client (ADR 0004) and Impersonation config (ADR 0015).
 * Does not emit `Session ended` on Isolation sign-out; only `confirm-email.tsx`
 * emits it after an Email change (ADR 0037).
 */
export const auth = appAuth("settings", {
  // In Isolation, it signs in and out as an Isolated App (ADR 0006).
  isolated: isolated(),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "SettingsAuth" in Resource ? Resource.SettingsAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  ...impersonationOptions(currentRuntime(), Resource),
  // Who may start an Impersonation: an Administrator, as FGA says (ADR 0036).
  isAdministrator: fga && administratorCheck(fgaReader(fga)),
});
