import { impersonationEnvironment } from "@poc/auth/infra";
import {
  accountSource,
  entitiesSource,
  operationsTeamDetailTypes,
  payrollProviderDetailTypes,
  settingsSource,
  workerSource,
} from "@poc/events";

import {
  accessManagementLinks,
  accessSignInClientId,
  authLinks,
  connectionsLinks,
  sharesDevTenant,
} from "./auth";
import { bus } from "./bus";
import { devUrl, domain, hostUrl, shellUrl } from "./domain";
import { fgaLinks } from "./fga";
import { maintenanceServer } from "./maintenance";
import { declareBusSubscriber } from "./subscriber";

const shell = shellUrl();
const url = hostUrl("access");

const management = accessManagementLinks();

/**
 * `AccessSubscriber` (ADR 0017): makes each Worker's and Account's Owner a
 * User, and each member of an Account, Operations team or Payroll provider
 * (ADRs 0062, 0109, 0110), from their Events, and moves an Administrator's
 * `platform:poc#administrator` tuple on Settings' `Email changed` (ADR
 * 0034), with failures kept in `AccessFailedEvents`. Only on
 * stages with Auth0. One at a time, since the Management API's rate limits
 * are low and a reseed announces dozens of changes at once.
 *
 * `OWNER_TENANT` tells it which tenant it's on. On the dev tenant, new
 * Owners get the `OwnerDefaultPassword` secret, set with `--fallback` for
 * every personal stage, which must meet the database connection's password
 * policy. On `qa` they get Auth0's Change Password email, requested as
 * Access's sign-in client, whose id alone it gets, as `OWNER_EMAIL_CLIENT_ID`.
 */
if (management.length > 0) {
  const devTenant = sharesDevTenant();
  declareBusSubscriber("Access", {
    bus,
    sources: [workerSource, accountSource, settingsSource, entitiesSource],
    // Of Entities', only those that may name a new member: with one Event at
    // a time, its many Schedule and Pay group Events would hold up the rest.
    detailTypesOf: {
      [entitiesSource]: [
        operationsTeamDetailTypes.added,
        operationsTeamDetailTypes.changed,
        payrollProviderDetailTypes.added,
        payrollProviderDetailTypes.changed,
      ],
    },
    handler: "packages/access/subscriber.handler",
    link: [
      ...management,
      // `FgaWriter`, to move an Administrator on `Email changed`.
      ...fgaLinks("access"),
      ...(devTenant ? [new sst.Secret("OwnerDefaultPassword")] : []),
    ],
    environment: devTenant
      ? { OWNER_TENANT: "dev" }
      : { OWNER_TENANT: "qa", OWNER_EMAIL_CLIENT_ID: accessSignInClientId()! },
    timeout: "30 seconds",
    concurrency: { reserved: 1 },
  });
}

/**
 * Access, the Next.js App (ADR 0008), built with OpenNext. SST names the
 * component's IAM roles after it, and the AWS accounts deny creating any role
 * whose name contains `admin` or `Admin`, so no SST name here may contain it.
 */
export const access = new sst.aws.Nextjs("Access", {
  path: "packages/access",
  // Sign-in, Impersonation, the Management API, which only Access may
  // call, the gateway's address, to end a Blocked User's Connections (ADR
  // 0102), and FGA, which decides who may use Access (ADR 0036).
  link: [
    ...authLinks("access"),
    ...management,
    ...connectionsLinks(),
    ...fgaLinks("access"),
  ],
  domain: domain("access"),
  // Reads the Maintenance switch (ADR 0048).
  permissions: maintenanceServer.permissions,
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: {
    ...maintenanceServer.environment,
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
  },
  dev: { url: devUrl("access") },
  // SST's default (3.9.14) predates Next 16.5, and forwards request headers
  // the proxy deleted (fixed in 4.1.10), which sign-in's User header relies
  // on. 4.2.x needs Next 16.4.5 or later.
  openNextVersion: "4.2.2",
});
