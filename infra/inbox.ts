import { impersonationEnvironment } from "@poc/auth/infra";
import {
  accountSource,
  bulkGenerationEndedDetailType,
  carryOverExpiringDetailType,
  entitiesSource,
  fileRequestDetailTypes,
  filesReminderDetailTypes,
  filesSource,
  holidaysDetailTypes,
  holidaysSource,
  operationsTeamDetailTypes,
  overseasBasisReviewDueDetailType,
  payrollProviderDetailTypes,
  payrollProviderMembershipsEndingDetailType,
  requirementNotYetBookedDetailType,
  settingsSource,
  approvalWorkflowChangedDetailType,
  timeOffAwaitingApprovalDetailType,
  timeOffDetailTypes,
  timesheetDayChangedDetailType,
  timesheetMissingDetailType,
  timeSource,
  transferDetailTypes,
  workerSource,
  workingPatternDetailTypes,
} from "@poc/events";

import { authLinks } from "./auth";
import { bus } from "./bus";
import { devUrl, domain, hostUrl, shellUrl } from "./domain";
import { fgaLinks, inboxFgaLinks } from "./fga";
import { maintenanceServer } from "./maintenance";
import { novuLinks } from "./novu";
import { declareBusSubscriber } from "./subscriber";

const novu = novuLinks();
const shell = shellUrl();

if (novu.length > 0) {
  declareBusSubscriber("Inbox", {
    bus,
    sources: [
      workerSource,
      accountSource,
      holidaysSource,
      settingsSource,
      timeSource,
      filesSource,
      entitiesSource,
    ],
    detailTypesOf: {
      // So a Sync's burst of Country-year snapshots never reaches the Inbox (ADR 0055).
      [holidaysSource]: [holidaysDetailTypes.syncFinished],
      [timeSource]: [
        ...Object.values(timeOffDetailTypes),
        timeOffAwaitingApprovalDetailType,
        approvalWorkflowChangedDetailType,
        carryOverExpiringDetailType,
        requirementNotYetBookedDetailType,
        ...Object.values(workingPatternDetailTypes),
        timesheetDayChangedDetailType,
        timesheetMissingDetailType,
      ],
      // All but the two that only Files' own pages hear.
      [filesSource]: [
        ...Object.values(transferDetailTypes),
        ...Object.values(fileRequestDetailTypes),
        ...Object.values(filesReminderDetailTypes),
      ].filter(
        (each) =>
          each !== transferDetailTypes.updated &&
          each !== fileRequestDetailTypes.updated,
      ),
      // Members change only by a `changed`, and a record announced again
      // tells nobody.
      [entitiesSource]: [
        operationsTeamDetailTypes.changed,
        payrollProviderDetailTypes.changed,
        payrollProviderMembershipsEndingDetailType,
        overseasBasisReviewDueDetailType,
        bulkGenerationEndedDetailType,
      ],
    },
    handler: "packages/inbox/subscriber/handler.handler",
    link: [...novu, ...inboxFgaLinks()],
    // Each email links to the record's Shell URL there. A stage with Novu
    // always has a Shell URL (infra/novu.ts).
    environment: shell ? { SHELL_URL: shell } : {},
    timeout: "30 seconds",
    // One at a time, so every stage sharing a Novu environment stays far below
    // its 600 triggers a second, even when a reseed announces dozens of Changes.
    concurrency: { reserved: 1 },
  });
}

const url = hostUrl("inbox");

/**
 * The Inbox, a Next.js App set up as Access is (ADR 0008), on every stage
 * with a Shell, Novu or not: without the `Novu` link its pages are inert.
 * Its server reads Novu's link only to hash the effective User's email and
 * hand the browser Novu's public settings; it has no database and no
 * `/api/*`.
 */
export const inbox = new sst.aws.Nextjs("Inbox", {
  path: "packages/inbox",
  link: [...authLinks("inbox"), ...fgaLinks("inbox"), ...novu],
  domain: domain("inbox"),
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
  },
  dev: { url: devUrl("inbox") },
  // Pinned as Access's is: see infra/access.ts.
  openNextVersion: "4.2.2",
});
