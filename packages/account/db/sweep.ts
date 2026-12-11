// `AccountOutboxSweep`'s Lambda handler, as `account_app`: publishes
// whatever Events Account's writes left in its outbox to the stage's Bus,
// and writes whatever its tuple outbox holds to FGA (ADR 0034).
import { writerPaused } from "@poc/auth/maintenance";
import { sweepHandler, unlessPaused } from "@poc/events/server";
import { tupleSweepHandler } from "@poc/fga/server";
import { Resource } from "sst";

import { accountTuples } from "../app/data/account-tuples.server.ts";
import { accountWriter } from "../app/lib/fga-writer.server.ts";
import { accountPublisher } from "../app/lib/publisher.server.ts";

const connection = () => Resource.AccountDatabase;

const events = sweepHandler({ connection, publisher: accountPublisher });
const tuples = tupleSweepHandler({
  connection,
  writer: accountWriter,
  source: accountTuples,
});

/**
 * Sweeps both outboxes, each whether or not the other fails, then throws
 * the first failure, so the run shows as failed. While Account, or the suite,
 * is under Maintenance (ADR 0048), it skips its run, and both outboxes keep
 * their rows until Account reopens.
 */
export const handler = unlessPaused(writerPaused("account"), async () => {
  const [published, written] = await Promise.allSettled([events(), tuples()]);
  for (const outcome of [published, written]) {
    if (outcome.status === "rejected") throw outcome.reason;
  }
});
