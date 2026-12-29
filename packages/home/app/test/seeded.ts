import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";

import { localSeedOn } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";

const copies = [
  "workerCopies",
  "accountCopies",
  "legalEntityCopies",
  "payGroupCopies",
  "payRunCopies",
] as const;

/**
 * The test file's database with its Copies put back as seeded locally on
 * `today`, whatever an earlier test changed, and no lists cached. As the owner, since Home's own
 * role can't delete.
 */
export async function seededOn(today: string) {
  const owner = await testDb<DB>({ owner: true });
  for (const copy of copies) await owner.deleteFrom(copy).execute();
  await owner.deleteFrom("listCache").execute();
  await localSeedOn(today)(owner);
  return testDb<DB>();
}

/**
 * The ids of `count` Accounts that aren't Archived: the 8 seeded, then ones
 * Home's Copy hasn't heard of yet.
 */
export const activeAccounts = (count: number): string[] =>
  Array.from(
    { length: count },
    (_, i) => accounts[i]?.id ?? `01M9H0ME0000000000000NEW0${i}`,
  );
