import { impersonationEnvironment } from "@poc/auth/infra";
import {
  accountSource,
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

/**
 * `InboxSubscriber` (ADRs 0019 to 0021): tells each Worker's and Account's
 * Owners about Changes to it, as Notifications in Novu, from Worker's and
 * Account's Events, and the Administrator who started a Holidays Sync that
 * it finished, from Holidays' `Sync finished` (ADR 0028), the one Holidays
 * Event its rule takes, so a Sync's burst of Country-year snapshots, which
 * are Entities' to copy, never reaches it (ADR 0055); and, from
 * Settings' `Email changed` (ADR 0031), moves a User's Novu subscriber to
 * their new email and tells the old one, and from Settings' `Email change
 * refused`, tells whoever asked for it why (ADR 0042); and, from Time's
 * `Time off added` and `Time off changed`, tells the Approvers of a request
 * and the Worker of what others did to their Time off, finding them by
 * FGA's ListUsers through its own reader, `InboxFga` (ADR 0072), and,
 * from Time's `Carry-over expiring`, tells the Worker alone that carried
 * days are about to Lapse (ADR 0074), and from Time's `Requirement not
 * yet booked`, tells the Worker and their Approvers that a Requirement's
 * Block, or some of its total, is still to book, and from Time's `Timesheet day
 * changed`, tells the Worker of a day someone else saved for them, and
 * from Time's `Timesheet missing`, tells the Worker alone of their days
 * newly Missing (ADR 0079), and from Time's `Working pattern added`,
 * `changed` and `removed`, tells the Worker alone of a change someone
 * else made to their Working pattern, so its
 * rule never takes Time off announced or a Type's Events; and, from Files'
 * Events, tells those on either side of a Transfer or File request, and
 * Administrators, found by ListUsers too, and, from Entities'
 * `Operations team changed` and `Payroll provider changed`, whoever was
 * added to one, and from its two reminders, Administrators (ADR 0116). Failures are kept in
 * `InboxFailedEvents` after its queue's retries (`infra/subscriber.ts`). Only on stages with the `Novu` link. One at a time,
 * so every stage sharing a Novu environment stays far below its 600
 * triggers a second, even when a reseed announces dozens of Changes.
 */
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
      [holidaysSource]: [holidaysDetailTypes.syncFinished],
      [timeSource]: [
        ...Object.values(timeOffDetailTypes),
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
      ],
    },
    handler: "packages/inbox/subscriber/handler.handler",
    link: [...novu, ...inboxFgaLinks()],
    // Each email links to the record's Shell URL there. A stage with Novu
    // always has a Shell URL (infra/novu.ts).
    environment: shell ? { SHELL_URL: shell } : {},
    timeout: "30 seconds",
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
  dev: { url: devUrl("inbox") },
  // Pinned as Access's is: see infra/access.ts.
  openNextVersion: "4.2.2",
});
