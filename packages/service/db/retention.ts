// Deleting Page views (ADR 0037), as `service_retention`, the only role that
// may: `deleteExpiredPageViews` for the daily `ServiceRetention` job, whose
// Lambda handler this is, and `erasePageViews` for the erasure script.
import { createDb } from "@poc/db";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import { day } from "../app/data/day.ts";
import type { DB } from "./types.ts";

/** How long a Page view is kept after the Shell's server received it. */
export const retentionDays = 90;

/**
 * Deletes every Page view received more than `retentionDays` before `now`,
 * and returns how many.
 */
export async function deleteExpiredPageViews(
  db: Kysely<DB>,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - retentionDays * day);
  const { numDeletedRows } = await db
    .deleteFrom("pageViews")
    .where("received", "<", cutoff)
    .executeTakeFirst();
  return Number(numDeletedRows);
}

/**
 * Deletes every Page view by the User `sub`, or made while `sub`
 * impersonated someone, and returns how many. Refuses a blank `sub`.
 */
export async function erasePageViews(
  db: Kysely<DB>,
  sub: string,
): Promise<number> {
  if (sub.trim() === "") throw new Error("Give the User's sub to erase.");
  const { numDeletedRows } = await db
    .deleteFrom("pageViews")
    .where((eb) =>
      eb.or([eb("userSub", "=", sub), eb("impersonatorSub", "=", sub)]),
    )
    .executeTakeFirst();
  return Number(numDeletedRows);
}

/**
 * `ServiceRetention`'s daily run, as `service_retention`. A paused cluster
 * takes about 15 s to resume, inside its 30 s timeout. A failure throws, and
 * the next day's run deletes what this one left.
 */
export async function handler(): Promise<{ deleted: number }> {
  const db = createDb<DB>(Resource.ServiceRetentionDatabase, {
    max: 1,
    connectionTimeoutMillis: 25_000,
  });
  try {
    const deleted = await deleteExpiredPageViews(db);
    console.log(`Deleted ${deleted} Page views past ${retentionDays} days.`);
    return { deleted };
  } finally {
    await db.destroy();
  }
}
