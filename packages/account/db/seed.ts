import type { Seed } from "@poc/db";
import { reseed } from "@poc/events/server";
import { workers } from "@poc/worker/seed";
import type { Kysely } from "kysely";

import { accounts } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

export { accounts };

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Today's Accounts, ULIDs included, authored by System. A reseed is a write
 * by System: it inserts a missing Account, puts back one that differs from
 * the seed or is Archived, bumping its `version` and announcing it, and
 * leaves the others exactly as they are. Then Account's Copy of Worker's
 * seeded Workers.
 */
export const seed: Seed<DB> = async (db) => {
  await reseed(db, { table: "accounts", rows: accounts, seededAt });
  await seedWorkerCopies(db);
};

/**
 * Account's Copy of the Workers Worker seeds, built from Worker's own seed
 * list so the two agree. It adds missing rows at `version 1`, and updates a
 * row only when the seed's `version` is higher, so it never rolls back a
 * Copy that Events have moved on.
 */
async function seedWorkerCopies(db: Kysely<DB>) {
  await db
    .insertInto("workerCopies")
    .values(
      workers.map(({ id, name, role, status, country, accountId }) => ({
        id,
        name,
        role,
        status,
        country,
        accountId,
        archived: false,
        version: 1,
      })),
    )
    .onConflict((oc) =>
      oc
        .column("id")
        .doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          role: eb.ref("excluded.role"),
          status: eb.ref("excluded.status"),
          country: eb.ref("excluded.country"),
          accountId: eb.ref("excluded.accountId"),
          archived: eb.ref("excluded.archived"),
          version: eb.ref("excluded.version"),
        }))
        .where("workerCopies.version", "<", (eb) => eb.ref("excluded.version")),
    )
    .execute();
}
