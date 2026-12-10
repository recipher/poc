import type { Author } from "@poc/db";
import { sql } from "kysely";

/**
 * What every update of one of Entities' records sets beside its fields:
 * now, by `author`, a version on.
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
 * `legal_entities_registration_number_key`, on the Country and the
 * registration number, `pay_groups_name_key`, on the Legal Entity and a
 * Pay group's lowercased name, or `payroll_providers_name_key`, on the
 * Country and a Payroll provider's lowercased name.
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
