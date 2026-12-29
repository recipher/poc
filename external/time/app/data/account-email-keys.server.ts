import { toEmailKey } from "@poc/events";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The emails among `emails`, as keys, skipping any that isn't a string: a
 * Worker's or an Account Owner's email after an Event and in its untyped
 * `before`, which may not hold one.
 */
export function emailKeys(...emails: readonly unknown[]): string[] {
  return emails.flatMap((email) =>
    typeof email === "string" ? [toEmailKey(email)] : [],
  );
}

export async function accountEmailKeys(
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
        emailKeys(ownerEmail, ...memberEmails),
      ),
    ),
  ];
}
