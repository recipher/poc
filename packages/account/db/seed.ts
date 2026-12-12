import type { Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";
import { workers } from "@poc/worker/seed";
import type { Insertable } from "kysely";

import { accounts, members, seededOwner } from "./seeded-accounts.ts";
import { legalEntities } from "./seeded-legal-entities.ts";
import type { DB, Notes } from "./types.ts";

const seededAt = new Date("2026-01-01T00:00:00Z");

/** What the seeded Notes say, a few to each Account, in turn. */
const noteTexts = [
  "Kick-off call done. They want the seats live before the end of the month.",
  "Asked about invoicing by purchase order.\nFinance to confirm by Friday.",
  "Renewal looks likely. Follow up in the new year about more seats.",
  "Prefers email to calls for anything about billing.",
  "Asked for a training session for their new site managers.",
  "Moving offices in the spring: check the address before the next invoice.",
];

/**
 * Three Notes about each seeded Account, each written by its Owner, a day
 * apart from the seed's date. Their ids are fixed, from the Account's, so a
 * reseed adds none twice.
 */
const notes = accounts.flatMap(({ id, ownerEmail }, index) => {
  const author = seededOwner(ownerEmail);
  return [0, 1, 2].map((n) => ({
    id: `${id.slice(0, 24)}N${n + 1}`,
    accountId: id,
    text: noteTexts[(index + n) % noteTexts.length],
    author,
    at: new Date(seededAt.getTime() + (n + 1) * 24 * 60 * 60 * 1000),
  }));
}) satisfies Insertable<Notes>[];

/**
 * Today's Accounts, ULIDs included, authored by System. A reseed is a write
 * by System: it inserts a missing Account, puts back one that differs from
 * the seed or is Archived, bumping its `version` and announcing it, and
 * leaves the others exactly as they are. Then the seeded Notes missing,
 * which, as every Note, are never changed, and the seeded Account members
 * missing, announcing nothing, whose tuples the trigger enqueues: a member
 * changed or removed since is left as they are. Then Account's Copy of Worker's
 * seeded Workers, and of Entities' seeded Legal Entities that belong to
 * Accounts.
 */
export const seed: Seed<DB> = async (db) => {
  await reseed(db, { table: "accounts", rows: accounts, seededAt });
  await db
    .insertInto("notes")
    .values(notes)
    .onConflict((oc) => oc.column("id").doNothing())
    .execute();
  await db
    .insertInto("accountMembers")
    .values(members)
    .onConflict((oc) => oc.columns(["accountId", "email"]).doNothing())
    .execute();
  // Account's Copy of the Workers Worker seeds.
  await seedCopy(
    db,
    "workerCopies",
    workers.map(({ id, name, role, status, country, accountId }) => ({
      id,
      name,
      role,
      status,
      country,
      accountId,
    })),
  );
  // Account's Copy of the Legal Entities Entities seeds for Accounts.
  await seedCopy(db, "legalEntityCopies", legalEntities);
};
