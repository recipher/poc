import type { Migrations } from "@poc/db";

/**
 * Holidays' migrations, by their timestamp-prefixed names, run in order on
 * every deploy (ADR 0012). Each stays backwards-compatible with the code one
 * deploy behind: expand now, contract in a later deploy. Never edit one
 * that's applied: add another, then `npm run db:types`.
 */
export const migrations: Migrations = {};
