import type { Kysely } from "kysely";

// Service's first migration, which creates nothing yet: the Page view table
// comes in one of its own (ADR 0037). It gives every deploy a latest
// migration for `ServiceMigrator` to return and Service's server and
// subscriber to wait for, as every App's has.

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
export async function up(db: Kysely<any>): Promise<void> {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
export async function down(db: Kysely<any>): Promise<void> {}
