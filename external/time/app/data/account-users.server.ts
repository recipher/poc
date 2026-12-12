import { toEmailKey } from "@poc/events";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The Owners and Account members of the Accounts `ids`, as keys, from
 * Time's Copy of Accounts: those who may view the Accounts' Workers, and so
 * whose cached Worker lists a change to them moves. An Account the Copy
 * doesn't hold yet adds none.
 */
export async function accountUsers(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .selectFrom("accountCopies")
    .select(["ownerEmail", "memberEmails"])
    .where("id", "in", ids)
    .execute();
  return [
    ...new Set(
      rows.flatMap(({ ownerEmail, memberEmails }) =>
        [ownerEmail, ...memberEmails]
          .filter((email) => email !== null)
          .map(toEmailKey),
      ),
    ),
  ];
}
