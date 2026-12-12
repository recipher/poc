// Sync's Lambda, `HolidaysSync`: the only thing that calls HolidayAPI with
// our licence key (ADR 0028).

import { rdsCertificates, type HolidaysNetwork } from "./database";

/**
 * `HolidaysSync`, invoked asynchronously by the site's Sync action with a
 * started run's id, with retries off: a retry would find the run already
 * finished. It runs for at most 15 minutes, Lambda's limit, which is when
 * the next attempt marks a run still going failed ("stopped responding").
 *
 * It links `HolidaysDatabase`, `HolidayApiKey` (an `sst.Secret` linked to it
 * alone: `--stage qa` for `qa`, `--fallback` for every personal stage) and
 * `bus`, the platform's, with `events:PutEvents` on it alone, to publish
 * the outbox once a run is done (ADR 0044). On deployed
 * stages it's in Holidays' network, reaching HolidayAPI and the Bus through
 * the platform's NAT, with the RDS certificates. Under `sst dev` (no
 * `network`), it runs on your machine.
 */
export function declareSync({
  database,
  bus,
  migration,
  network,
}: {
  database: sst.Linkable<Record<string, unknown>>;
  bus: sst.Linkable<object>;
  /** The latest migration's name, so it updates after the migrator. */
  migration?: $util.Output<string>;
  network?: HolidaysNetwork;
}) {
  return new sst.aws.Function("HolidaysSync", {
    handler: "app/sync/lambda.handler",
    timeout: "15 minutes",
    retries: 0,
    vpc: network,
    link: [database, new sst.Secret("HolidayApiKey"), bus],
    environment: {
      ...(network ? rdsCertificates : {}),
      // Waits for the migrator, as the site does.
      ...(migration ? { HOLIDAYS_DATABASE_MIGRATION: migration } : {}),
    },
  });
}
