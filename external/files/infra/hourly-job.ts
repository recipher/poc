// `FilesHourlyJob`: ends what's had its time, Transfers, files, addresses and
// records (ADR 0113), in Files' own SST app. Hourly, not daily, so that a
// file goes within hours of its last day, and as it sends Files' reminders too,
// some of which count hours (ADR 0116). Its row in the platform's
// `infra/writers.ts` names it, so `npm run maintenance` knows it's Files' (ADR
// 0048).

import type { platformMaintenance } from "@poc/auth/platform-links";

import { type FilesNetwork, rdsCertificates } from "./database";
import type { FilesStorage } from "./storage";

/** Five past every hour, so just after midnight in the UK all year round. */
const schedule = "cron(5 * * * ? *)";

/**
 * `FilesHourlyJob`: a `CronV2` that runs `db/hourly-job.handler` as
 * `files_retention`, the one role that may delete a record, through
 * `retentionDatabase`, which nothing else but the migrator is linked to. In
 * Files' network, out to S3 through the platform's gateway endpoint. It skips its runs
 * while Files, or the suite, is under Maintenance (ADR 0048). It takes
 * `migration` as `FILES_DATABASE_MIGRATION`, so it updates only after the
 * migrator has granted `files_retention` its role. It has `database` to
 * announce the reminders that are due (ADR 0116), as `files_app`, `fga` to ask
 * who is still there to be reminded, and `bus` to publish the outbox (ADR
 * 0117).
 *
 * It lists and deletes the bucket's files, and may not read one.
 *
 * Deployed stages only: under `sst dev` (no `network`) there's none, and
 * `npm run hourly-job` runs it when asked.
 */
export function declareHourlyJob({
  retentionDatabase,
  database,
  fga,
  bus,
  storage,
  network,
  migration,
  maintenance,
}: {
  /** `FilesRetentionDatabase`: none under `sst dev`. */
  retentionDatabase?: sst.Linkable<object>;
  database: sst.Linkable<object>;
  /** `FilesFga`, asked through the platform's NAT, as the server does. */
  fga: sst.Linkable<object>;
  /** The platform's, with only `events:PutEvents`: `platformBus()`'s. */
  bus: sst.Linkable<object>;
  /** `FilesStorage`, from `declareStorage()`. */
  storage: FilesStorage;
  network?: FilesNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  if (!network || !retentionDatabase || !storage.deployed) return undefined;
  return new sst.aws.CronV2("FilesHourlyJob", {
    schedule,
    function: {
      handler: "db/hourly-job.handler",
      vpc: network,
      link: [retentionDatabase, database, fga, bus, storage.link],
      // Each record in its own transaction, after a paused cluster's 15 s to
      // resume. What a run leaves, the next does.
      timeout: "5 minutes",
      // Reads the Maintenance switch, to skip its runs while Files is under
      // Maintenance (ADR 0048).
      permissions: $output(storage.deployed.access).apply(({ hourlyJob }) => [
        ...maintenance.permissions,
        ...hourlyJob,
      ]),
      environment: {
        ...rdsCertificates,
        ...maintenance.environment,
        ...(migration ? { FILES_DATABASE_MIGRATION: migration } : {}),
      },
    },
  });
}
