import {
  appAuth,
  credentialOptions,
  impersonationOptions,
} from "@poc/auth/react-router.server";
import { currentRuntime, isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

import { holidaysAdministratorCheck } from "./fga.server";

/**
 * Holidays' sign-in, as its own Auth0 client, `HolidaysAuth`, declared in its
 * own SST app (ADRs 0004 and 0025). `Auth0`, `SignOutRecord` and the
 * Impersonation links are the platform's, rebuilt by `platformLinks()`, so
 * this reads them as a Platform App does. Impersonation (ADR 0015) is on only
 * on a dev server with `POC_IMPERSONATE` set and both its links, which `qa`
 * lacks: in Shell mode Holidays honours the one the Shell started, and in
 * Isolation it starts and ends them itself. With the platform's `Credential`
 * link it checks the credential the Shell proves the User with (ADR 0091),
 * and with `GatewayCredential` the MCP gateway's (ADR 0101).
 */
export const auth = appAuth("holidays", {
  // In Isolation, it signs in and out as an Isolated App (ADR 0006).
  isolated: isolated(),
  auth0: "Auth0" in Resource ? Resource.Auth0 : undefined,
  client: "HolidaysAuth" in Resource ? Resource.HolidaysAuth : undefined,
  signOutRecord:
    "SignOutRecord" in Resource ? Resource.SignOutRecord : undefined,
  ...impersonationOptions(currentRuntime(), Resource),
  ...credentialOptions(Resource),
  // Who may start an Impersonation: an Administrator, as FGA says (ADR 0036).
  isAdministrator: holidaysAdministratorCheck(),
});
