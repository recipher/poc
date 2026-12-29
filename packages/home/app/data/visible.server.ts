// What of Home's Copies a list may hold for a User: everything, for an
// Administrator (`"all"`), or else what comes with the Accounts on which
// they wear the hat it's for (`ManagedAccounts`' `hats`).
import type { Viewable } from "@poc/fga";
import { type RawBuilder, sql } from "kysely";

export const mostListed = 5;

export function ofAccounts(
  accounts: Viewable,
  column: string,
): RawBuilder<boolean> {
  if (accounts === "all") return sql<boolean>`true`;
  return sql<boolean>`coalesce(${sql.ref(column)} = any(${accounts}::text[]), false)`;
}

/** The outer query's `workerCopies` rows of `accounts`' Workers. */
export const workersOf = (accounts: Viewable) =>
  ofAccounts(accounts, "workerCopies.accountId");

/** The outer query's `workerCopies` rows with one of `ids`. */
export const workersWithIds = (ids: string[]) =>
  sql<boolean>`${sql.ref("workerCopies.id")} = any(${ids}::text[])`;

/**
 * Whether the outer query's `payGroupCopies` row, and so its Pay runs, is
 * one a Payroll manager of `accounts` sees, by Track's own rule (ADR 0064,
 * `listedFor` in its `pay-run-visibility.server.ts`): its Legal Entity, the
 * query's `legalEntityCopies` row, belongs to one of them, or is Internal
 * and pays one of their Workers, not Archived, in this Pay group, as their
 * Employer of record. One whose Legal Entity Home's Copies don't hold is an
 * Administrator's alone. Change one rule, change the other.
 */
export const payGroupVisible = (accounts: Viewable) =>
  accounts === "all"
    ? sql<boolean>`true`
    : sql<boolean>`(${ofAccounts(accounts, "legalEntityCopies.accountId")} or (
        ${sql.ref("legalEntityCopies.id")} is not null
        and ${sql.ref("legalEntityCopies.accountId")} is null
        and exists (
          select 1 from worker_copies as paid
          where paid.pay_group_id = ${sql.ref("payGroupCopies.id")}
            and not paid.archived
            and ${ofAccounts(accounts, "paid.accountId")}
        )
      ))`;

/**
 * Whether the outer query's `legalEntityCopies` row is one a Payroll manager
 * of `accounts` sees, by Entities' own rule (ADR 0064, `legalEntityViewable`
 * in its `workers.server.ts`): it belongs to one of them, or is Internal and
 * pays one of their Workers, not Archived, as their Employer of record.
 * Change one rule, change the other.
 */
export const legalEntityVisible = (accounts: Viewable) =>
  accounts === "all"
    ? sql<boolean>`true`
    : sql<boolean>`(${ofAccounts(accounts, "legalEntityCopies.accountId")} or (
        ${sql.ref("legalEntityCopies.accountId")} is null
        and exists (
          select 1 from worker_copies as paid
          join pay_group_copies as paying on paying.id = paid.pay_group_id
          where paying.legal_entity_id = ${sql.ref("legalEntityCopies.id")}
            and not paid.archived
            and ${ofAccounts(accounts, "paid.accountId")}
        )
      ))`;

export type BelongsTo =
  | { kind: "account"; name: string }
  | { kind: "internal" }
  | { kind: "employerOfRecord" };

export function belongsTo(
  accounts: Viewable,
  {
    accountId,
    accountName,
  }: { accountId: string | null; accountName: string | null },
): BelongsTo {
  if (accountId !== null) {
    return { kind: "account", name: accountName ?? accountId };
  }
  return { kind: accounts === "all" ? "internal" : "employerOfRecord" };
}
