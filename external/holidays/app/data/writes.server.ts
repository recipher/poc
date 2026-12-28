import type { Author } from "@poc/db";
import { sql } from "kysely";

/**
 * What every update a User makes sets beside its fields: now, by `author`,
 * a version on.
 */
export function updatedBy(author: Author) {
  return {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };
}

/**
 * Whether `error` is a clash on the unique index `index`: such as
 * `working_weeks_country_key`, on the Country, or `syncs_one_running_key`,
 * which lets one Sync run at a time.
 */
export function isUniqueClash(error: unknown, index: string) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === index
  );
}
