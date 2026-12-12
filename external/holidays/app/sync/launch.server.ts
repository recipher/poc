import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

import type { LaunchSync } from "../data/syncs.server.ts";
import { holidaysDb } from "../lib/db.server.ts";
import { fakeSource } from "./fake-source.ts";
import type { Source } from "./source.ts";
import { runSync } from "./sync.server.ts";

/** How long the fake takes over each call in Isolation, to watch it work. */
const isolatedDelay = 1500;

let lambda: LambdaClient | undefined;

/**
 * Launches a started Sync without waiting for it to run. In Isolation
 * (`POC_ISOLATED`) it runs Sync's core in the server process, on the fake
 * source (a handful of Countries, the rest empty, a short delay per call),
 * and announces nothing. Otherwise it invokes Sync's Lambda,
 * `HolidaysSync`, asynchronously with the run's `id`: it runs on HolidayAPI
 * and announces on the platform's Bus.
 *
 * A Lambda that can't be invoked fails the run at once ("something went
 * wrong"), rather than leave it running until it's stuck.
 */
export const launchSync: LaunchSync = async (id) => {
  if (isolated()) {
    void run(id, fakeSource({ delay: isolatedDelay }));
    return;
  }

  try {
    lambda ??= new LambdaClient();
    await lambda.send(
      new InvokeCommand({
        FunctionName: Resource.HolidaysSync.name,
        InvocationType: "Event",
        Payload: JSON.stringify({ id }),
      }),
    );
  } catch (error) {
    console.error(`Sync ${id}'s Lambda couldn't be invoked`, error);
    await run(id, unreachable);
  }
};

/**
 * Runs Sync's core on `source`, leaving its Events in the outbox, which in
 * Isolation are never published (`publisher`), and otherwise wait for the
 * next drain or the sweep.
 */
function run(id: string, source: Source) {
  return runSync(holidaysDb(), id, { source }).then(
    () => {},
    (error: unknown) => console.error(`Sync ${id} failed`, error),
  );
}

/** A source that can't be reached, which fails a run at once. */
const unreachable: Source = {
  async countries() {
    throw new Error("Sync's Lambda couldn't be invoked");
  },
  async holidays() {
    throw new Error("Sync's Lambda couldn't be invoked");
  },
};
