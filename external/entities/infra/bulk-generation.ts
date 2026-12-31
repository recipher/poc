// `EntitiesBulkGeneration`: runs a Bulk generation in the background, since
// one may outlast a request to the site.

import { type EntitiesNetwork, rdsCertificates } from "./database";

/**
 * `EntitiesBulkGeneration`, invoked asynchronously by the site with a
 * started Bulk generation's id and launch (`db/bulk-generation.handler`), as
 * `entities_app`, with retries off: what it doesn't reach is the User's to
 * ask for again. It stops itself shortly before 15 minutes, Lambda's limit
 * (`outOfTimeAfter`), after which the site counts it as stopped
 * (`cutOffAfter`).
 *
 * It links `database`, and `bus` with only `events:PutEvents` (ADR 0044). In
 * Entities' network on deployed stages, with `migration` as
 * `ENTITIES_DATABASE_MIGRATION`, so it updates only after Entities'
 * migrations have run; under `sst dev` (no `network`) it runs on the laptop.
 * It doesn't read the Maintenance switch (ADR 0048): one already running
 * finishes, and the maintenance page stops new ones.
 */
export function declareBulkGeneration({
  database,
  bus,
  network,
  migration,
}: {
  database: sst.Linkable<object>;
  bus: sst.Linkable<object>;
  network?: EntitiesNetwork;
  migration?: $util.Input<string>;
}) {
  return new sst.aws.Function("EntitiesBulkGeneration", {
    handler: "db/bulk-generation.handler",
    timeout: "15 minutes",
    retries: 0,
    vpc: network,
    link: [database, bus],
    environment: {
      ...(network ? rdsCertificates : {}),
      ...(migration ? { ENTITIES_DATABASE_MIGRATION: migration } : {}),
    },
  });
}
