import { appAuth, impersonationOptions } from "@poc/auth/react-router.server";
import { administratorCheck, fgaReader, fgaReaderLink } from "@poc/fga";
import { currentRuntime, isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

/** The `Fga` link, absent on a stage without FGA. */
const fga = fgaReaderLink(Resource);

/**
 * This App's sign-in, as its own Auth0 client (ADR 0004). Deployed stages
 * without a domain have no links and no `APP_URL`, so every page says sign-in
 * isn't configured. Impersonation (ADR 0015) is on only on a dev server with
 * `POC_IMPERSONATE` set and both its links, which `qa` lacks: in Shell mode
 * the App honours the one the Shell started, and in Isolation it starts and
 * ends them itself. It doesn't put `Session ended` on the Bus itself, so
 * signing out in Isolation sends none: only ending the Session after an
 * Email change does, from `confirm-email.tsx` (ADR 0037).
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
