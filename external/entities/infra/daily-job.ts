// `EntitiesDailyJob`: the System's daily run over Payroll provider
// memberships (ADR 0110) and Overseas bases (ADR 0118), in Entities' own SST
// app. Separate from `EntitiesOutboxSweep`, which runs every minute once the
// cluster can't pause. Its row in the platform's `infra/writers.ts` names
// it, so `npm run maintenance` knows it's Entities' (ADR 0048).

import type { platformMaintenance } from "@poc/auth/platform-links";

import { type EntitiesNetwork, rdsCertificates } from "./database";

/** Ten past midnight UTC, every day: just after midnight in the UK, or an hour later in summer. */
const schedule = "cron(10 0 * * ? *)";

/**
 * `EntitiesDailyJob`: a `CronV2` that ends the memberships whose day has
 * come, and announces those about to end and the Overseas bases due for
 * review, as `entities_app` (`db/daily-job.handler`), linked to `database`, to `bus` with only
 * `events:PutEvents` (ADR 0044), and to `writer`, to take their tuples away.
 * In Entities' network, out to the Bus and FGA through the platform's NAT.
 * It skips its runs while Entities, or the suite, is under Maintenance (ADR
 * 0048). It takes `migration` as `ENTITIES_DATABASE_MIGRATION`, so it
 * updates only after Entities' migrations have run.
 *
 * Deployed stages only: under `sst dev` (no `network`) there's none, and
 * `npm run daily-job` runs it when asked.
 */
export function declareDailyJob({
  database,
  bus,
  writer,
  network,
  migration,
  maintenance,
}: {
  database: sst.Linkable<object>;
  bus: sst.Linkable<object>;
  /** `EntitiesFgaWriter`, from `entitiesFgaWriter()`. */
  writer: sst.Linkable<object>;
  network?: EntitiesNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  if (!network) return undefined;
  return new sst.aws.CronV2("EntitiesDailyJob", {
    schedule,
    function: {
      handler: "db/daily-job.handler",
      vpc: network,
      link: [database, bus, writer],
      // Each Payroll provider in its own transaction, after a paused
      // cluster's 15 s to resume.
      timeout: "5 minutes",
      // Reads the Maintenance switch, to skip its runs while Entities is
      // under Maintenance (ADR 0048).
      permissions: maintenance.permissions,
      environment: {
        ...rdsCertificates,
        ...maintenance.environment,
        ...(migration ? { ENTITIES_DATABASE_MIGRATION: migration } : {}),
      },
    },
  });
}
