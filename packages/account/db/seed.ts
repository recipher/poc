import type { Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";
import { workers } from "@poc/worker/seed";

import { accounts } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

const seededAt = new Date("2026-01-01T00:00:00Z");

/** Each seeded Owner's name, by email, for the Notes they wrote. */
const ownerNames: Record<string, string> = {
  "priyashah@recipher.co.uk": "Priya Shah",
  "tomhughes@recipher.co.uk": "Tom Hughes",
  "saranilsson@recipher.co.uk": "Sara Nilsson",
  "owenprice@recipher.co.uk": "Owen Price",
  "meitanaka@recipher.co.uk": "Mei Tanaka",
  "ravikumar@recipher.co.uk": "Ravi Kumar",
  "robertfugui@recipher.co.uk": "Robert Fugui",
};

/** What each seeded Account's Owner wrote about it, oldest first. */
const noteTexts = [
  "Kick-off call done. They want the seats live before the end of the month.",
  "Asked about invoicing by purchase order.\nFinance to confirm by Friday.",
  "Renewal looks likely. Follow up in the new year about more seats.",
];

/**
 * A few Notes on each seeded Account, by its Owner, a week apart from the
 * seed's day. Each has a fixed id, so a reseed adds none twice and leaves
 * any Note added since alone; Notes are never changed, so none is put back.
 */
const notes = accounts.flatMap(({ id, ownerEmail }) => {
  const author = {
    id: `seed|${ownerEmail.split("@")[0]}`,
    name: ownerNames[ownerEmail] ?? ownerEmail,
    email: ownerEmail,
  };
  return noteTexts.map((text, n) => ({
    // The Account's ULID, its last two characters the Note's.
    id: `${id.slice(0, 24)}N${n}`,
    accountId: id,
    text,
    author,
    at: new Date(seededAt.getTime() + (n + 1) * 7 * 24 * 60 * 60 * 1000),
  }));
});

/**
 * Today's Accounts, ULIDs included, authored by System. A reseed is a write
 * by System: it inserts a missing Account, puts back one that differs from
 * the seed or is Archived, bumping its `version` and announcing it, and
 * leaves the others exactly as they are. Then a few Notes on each, and
 * Account's Copy of Worker's seeded Workers.
 */
export const seed: Seed<DB> = async (db) => {
  await reseed(db, { table: "accounts", rows: accounts, seededAt });
  await db
    .insertInto("notes")
    .values(notes)
    .onConflict((oc) => oc.column("id").doNothing())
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
};
