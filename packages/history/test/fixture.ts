/**
 * A stand-in App for `@poc/history`'s own tests: only a History, created by
 * the package's own migration, as an App's migrations list holds it.
 */
import type { Migrations, Seed } from "@poc/db";

import { historyMigration, type HistoryTable } from "../src/index.ts";

export interface FixtureDatabase {
  history: HistoryTable;
}

export const migrations: Migrations = {
  "2026120900_create_history": historyMigration,
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "history", migrations, seed };
