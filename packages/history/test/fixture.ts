import type { Migrations, Seed } from "@poc/db";

import {
  historyMigration,
  historyReasonMigration,
  historyRemovedKindMigration,
  type HistoryTable,
} from "../src/index.ts";

export interface FixtureDatabase {
  history: HistoryTable;
}

export const migrations: Migrations = {
  "2026120900_create_history": historyMigration,
  "2026121000_add_history_reason": historyReasonMigration,
  "2026122336_add_history_removed_kind": historyRemovedKindMigration,
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "history", migrations, seed };
