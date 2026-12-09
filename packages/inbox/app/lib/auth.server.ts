import { appAuth, impersonationOptions } from "@poc/auth/next.server";
import { administratorCheck, fgaReader, fgaReaderLink } from "@poc/fga";
import { isolated } from "@poc/frame/isolation.server";
import { nextRuntime } from "@poc/frame/next.server";
import { Resource } from "sst";

const runtime = nextRuntime();

/** The `Fga` link, absent on a stage without FGA. */
const fga = fgaReaderLink(Resource);

/**
 * The Inbox's sign-in, as its own Auth0 client (ADR 0004), set up as
 * Access's is: deployed stages without a domain have no links and no
 * `APP_URL`, so every page says sign-in isn't configured, and Impersonation
 * (ADR 0015) is on only on a dev server with `POC_IMPERSONATE` set.
 */
export const auth = appAuth("inbox", {
  // In Isolation, it signs in and out as an Isolated App (ADR 0006).
  isolated: isolated(runtime),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "InboxAuth" in Resource ? Resource.InboxAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  ...impersonationOptions(runtime, Resource),
  // Who may start an Impersonation: an Administrator, as FGA says (ADR 0036).
  isAdministrator: fga && administratorCheck(fgaReader(fga)),
});
