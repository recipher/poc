import {
  credentialOptions,
  impersonationOptions,
  shellAuth,
} from "@poc/auth/react-router.server";
import { announceSessionEnded } from "@poc/events/server";
import { administratorCheck, fgaReader, fgaReaderLink } from "@poc/fga";
import { currentRuntime } from "@poc/frame/isolation.server";
import { Resource } from "sst";

import { appUrls } from "./apps.server";
import { shellPublisher } from "./publisher.server";

/** The `Fga` link, absent on a stage without FGA. */
const fga = fgaReaderLink(Resource);

/**
 * The Shell's sign-in, as its own Auth0 client (ADR 0004). Deployed stages
 * without a domain have no links and no `SHELL_URL`, so every page says
 * sign-in isn't configured. Impersonation (ADR 0015) is on only on a dev
 * server with `POC_IMPERSONATE` set and both its links, which `qa` lacks.
 * A sign-out puts `Session ended` on the Bus, best-effort (ADR 0037).
 * With its `CredentialSigner` link it signs the credential that proves the
 * User to an App (ADR 0091).
 */
export const auth = shellAuth({
  appUrls: Object.values(appUrls()),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "ShellAuth" in Resource ? Resource.ShellAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  ...impersonationOptions(currentRuntime(), Resource),
  ...credentialOptions(Resource),
  // Who may start an Impersonation: an Administrator, as FGA says (ADR 0036).
  isAdministrator: fga && administratorCheck(fgaReader(fga)),
  onSessionEnded: announceSessionEnded(shellPublisher),
});
