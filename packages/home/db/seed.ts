import { accounts } from "@poc/account/seed";
import type { Seed } from "@poc/db";
import { seedCopy } from "@poc/events/server";
import { workers } from "@poc/worker/seed";
import type { Insertable } from "kysely";

import type { DB, Stats, Week } from "./types.ts";

/**
 * Today's seeded key figures, in order: the only copy. Active workers and
 * Open accounts, once positions 1 and 2, are counted from the Copies.
 */
export const stats = [
  {
    position: 3,
    label: "Jobs this week",
    value: "317",
    change: "+12% on last week",
  },
  {
    position: 4,
    label: "Revenue",
    value: "£48,250",
    change: "+8% on last week",
  },
] satisfies Insertable<Stats>[];

/** Today's jobs each day, by ISO weekday: 1 is Monday. */
export const week = [
  { day: 1, jobs: 58 },
  { day: 2, jobs: 64 },
  { day: 3, jobs: 71 },
  { day: 4, jobs: 49 },
  { day: 5, jobs: 53 },
  { day: 6, jobs: 17 },
  { day: 7, jobs: 5 },
] satisfies Insertable<Week>[];

/**
 * Today's dashboard and Home's Copies. Upserts the dashboard, so it puts a
 * changed row back and leaves other rows alone. It no longer seeds activity:
 * the `activity` table stays, unread, until a later contract migration.
 */
export const seed: Seed<DB> = async (db) => {
  await db
    .insertInto("stats")
    .values(stats)
    .onConflict((oc) =>
      oc.column("position").doUpdateSet((eb) => ({
        label: eb.ref("excluded.label"),
        value: eb.ref("excluded.value"),
        change: eb.ref("excluded.change"),
      })),
    )
    .execute();

  await db
    .insertInto("week")
    .values(week)
    .onConflict((oc) =>
      oc.column("day").doUpdateSet((eb) => ({ jobs: eb.ref("excluded.jobs") })),
    )
    .execute();

  // Home's Copies of the Workers Worker seeds and the Accounts Account seeds.
  await seedCopy(
    db,
    "workerCopies",
    workers.map(({ id, status }) => ({ id, status })),
  );
  await seedCopy(
    db,
    "accountCopies",
    accounts.map(({ id, status }) => ({ id, status })),
  );
};
