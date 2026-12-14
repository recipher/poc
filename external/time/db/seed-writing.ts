import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { PublishError, type Publisher } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";

/**
 * Runs one part of Time's seed in one transaction, the migrator's seed's
 * own when `db` already is one, sending nothing: `write` gets a database
 * whose data functions write in that transaction and a publisher that
 * drops their Events, and what they leave in the outbox is deleted before
 * it commits. `wanted` decides, in the transaction, whether to write at all.
 */
export async function seedingInOne(
  db: Kysely<DB>,
  wanted: (trx: Transaction<DB>) => Promise<boolean>,
  write: (db: Kysely<DB>, publisher: Publisher<TimeEvent>) => Promise<void>,
): Promise<void> {
  const run = async (trx: Transaction<DB>) => {
    if (!(await wanted(trx))) return;
    const before = new Set(
      (await trx.selectFrom("outbox").select("id").execute()).map(
        ({ id }) => id,
      ),
    );
    await write(flattened(trx), sendingNothing(before));

    // What a drain left behind, should one have given up: never the seed's
    // to send.
    const left = await trx.selectFrom("outbox").select("id").execute();
    const seeded = left.map(({ id }) => id).filter((id) => !before.has(id));
    if (seeded.length > 0) {
      await trx.deleteFrom("outbox").where("id", "in", seeded).execute();
    }
  };
  if (db.isTransaction) {
    await run(db as Transaction<DB>);
  } else {
    await db.transaction().execute(run);
  }
}

/**
 * `trx` as a database whose `transaction()` runs its work in `trx`, so the
 * data functions, each of which opens its own, write in the seed's one.
 */
function flattened(trx: Transaction<DB>): Kysely<DB> {
  return new Proxy(trx, {
    get(target, property) {
      if (property === "transaction") {
        return () => ({
          execute: <T>(work: (trx: Transaction<DB>) => Promise<T>) =>
            work(target),
        });
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * A publisher that sends nothing: it takes the seed's own Events, so each
 * write's drain drops them, and refuses any already in the outbox, which
 * stay for the real drain.
 */
function sendingNothing(before: ReadonlySet<string>): Publisher<TimeEvent> {
  return {
    async publish(events) {
      const refused = events
        .map(({ detail }) => detail.id)
        .filter((id) => before.has(id));
      if (refused.length > 0) {
        throw new PublishError(
          refused,
          refused.map(() => "Time's seed sends nothing"),
        );
      }
    },
  };
}

/** The value of a write the seed counts on, or throws. */
export function valueOf<T>(result: Result<T, string>, what: string): T {
  if (!result.ok) {
    throw new Error(`Time's seed couldn't ${what}: ${result.failure}`);
  }
  return result.value;
}

/** A seeded User as the Author of what they'd have done. */
export function seededUser(name: string, email: string): Author {
  return { id: `seed|${email}`, name, email };
}

/** A seeded Worker, by name, and themself as an Author. */
export function seededWorker(name: string) {
  const worker = seededWorkers.find((worker) => worker.name === name);
  if (!worker) throw new Error(`Time's seed has no Worker ${name}`);
  return { id: worker.id, author: seededUser(worker.name, worker.email) };
}

/** Says what a stage's Copies kept the seed from writing. */
export function skipped(what: string, failure: string) {
  console.warn(`Time's seed left out ${what}: ${failure}`);
}
