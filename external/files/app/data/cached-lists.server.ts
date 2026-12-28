// Whose cached ListObjects answers (`list_cache`, ADR 0035) an Event makes
// stale, by email.
import { toEmailKey } from "@poc/events";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The emails in `values`, as keys, once each: an email, a member with one,
 * or a list of either. Anything else is dropped, since an Event's `before`
 * is untyped and may hold neither.
 */
export function emailKeysOf(...values: readonly unknown[]): string[] {
  const keys = values.flatMap((value): string[] => {
    if (Array.isArray(value)) return emailKeysOf(...value);
    if (typeof value === "string") {
      return value.trim() === "" ? [] : [toEmailKey(value)];
    }
    return typeof value === "object" && value !== null && "email" in value
      ? emailKeysOf(value.email)
      : [];
  });
  return [...new Set(keys)];
}

/** Clears every cached list of each of `emails`: their next asks FGA again. */
export async function clearCachedLists(
  db: Kysely<DB>,
  emails: readonly string[],
): Promise<void> {
  await listCache<DB>(db).clear(emailKeysOf(emails));
}
