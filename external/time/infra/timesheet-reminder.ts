// `TimeTimesheetReminderJob`: the System's daily run that reminds Workers
// of their days newly Missing (ADR 0079), in Time's own SST app, built as
// `TimeCarryOverJob` is. Separate from `TimeOutboxSweep`, which is the
// platform's vendored handler. Its row in the platform's `infra/writers.ts`
// names it, so `npm run maintenance` knows it's Time's (ADR 0048).

import type { platformMaintenance } from "@poc/auth/platform-links";

import { type TimeNetwork, rdsCertificates } from "./database";

/**
 * Five past noon UTC, every day: just after the day before turns Missing,
 * once it's over everywhere (ADR 0077).
 */
const schedule = "cron(5 12 * * ? *)";

/**
 * `TimeTimesheetReminderJob`: a `CronV2` at five past noon UTC every day
 * that sends the Timesheet reminders due, then drains the outbox, as
 * `time_app` (`db/timesheet-reminder-job.handler`), linked to `database`
 * and to `bus` with only `events:PutEvents` (ADR 0044), as
 * `TimeCarryOverJob` is. In Time's network, out to the Bus through the
 * platform's NAT. It skips its runs while Time, or the suite, is under
 * Maintenance (ADR 0048). It takes `migration` as
 * `TIME_DATABASE_MIGRATION`, so it updates only after Time's migrations
 * have run.
 *
 * Deployed stages only: under `sst dev` (no `network`) there's none, as
 * the dev server never sends reminders itself; `npm run
 * timesheet-reminders` sends them when asked.
 */
export function declareTimesheetReminderJob({
  database,
  bus,
  network,
  migration,
  maintenance,
}: {
  database: sst.Linkable<object>;
  bus: sst.Linkable<object>;
  network?: TimeNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  if (!network) return undefined;
  return new sst.aws.CronV2("TimeTimesheetReminderJob", {
    schedule,
    function: {
      handler: "db/timesheet-reminder-job.handler",
      vpc: network,
      link: [database, bus],
      // Every Required Worker, each in their own transaction, after a
      // paused cluster's 15 s to resume.
      timeout: "5 minutes",
      // Reads the Maintenance switch, to skip its runs while Time is under
      // Maintenance (ADR 0048).
      permissions: maintenance.permissions,
      environment: {
        ...rdsCertificates,
        ...maintenance.environment,
        ...(migration ? { TIME_DATABASE_MIGRATION: migration } : {}),
      },
    },
  });
}
