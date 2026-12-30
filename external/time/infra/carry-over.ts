// `TimeCarryOverJob`: the System's daily run that makes the missing
// Carry-overs (ADR 0073) and sends the reminders due (ADR 0074, ADR 0126),
// in Time's own SST app. Separate from `TimeOutboxSweep`, which is the platform's vendored handler. Its row in
// the platform's `infra/writers.ts` names it, so `npm run maintenance`
// knows it's Time's (ADR 0048).

import type { platformMaintenance } from "@poc/auth/platform-links";

import { type TimeNetwork, rdsCertificates } from "./database";

/** Five past midnight UTC, every day: just after each Leave year ends. */
const schedule = "cron(5 0 * * ? *)";

/**
 * `TimeCarryOverJob`: a `CronV2` at five past midnight UTC every day that
 * makes the missing Carry-overs, sends the Carry-overs', Requirements' and
 * waiting requests' reminders due, then drains the outbox, as `time_app`
 * (`db/carry-over-job.handler`), linked to `database` and to `bus` with
 * only `events:PutEvents` (ADR 0044), as `TimeOutboxSweep` is. In Time's
 * network, out to the Bus through the platform's NAT. It skips its runs
 * while Time, or the suite, is under Maintenance (ADR 0048). It takes
 * `migration` as `TIME_DATABASE_MIGRATION`, so it updates only after
 * Time's migrations have run.
 *
 * Deployed stages only: under `sst dev` (no `network`) there's none, as
 * the dev server never makes Carry-overs itself; `npm run carry-over` makes
 * them when asked.
 */
export function declareCarryOverJob({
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
  return new sst.aws.CronV2("TimeCarryOverJob", {
    schedule,
    function: {
      handler: "db/carry-over-job.handler",
      vpc: network,
      link: [database, bus],
      // Every Worker, each in their own transaction, after a paused
      // cluster's 15 s to resume.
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
