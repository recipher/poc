import type { Migrations, Seed } from "@poc/db";
import type { Kysely } from "kysely";

import { toolKeysMigration, type ToolKeysTable } from "../src/keys.ts";

export interface FixtureDatabase {
  toolKeys: ToolKeysTable;
  loans: { id: string; book: string };
}

export const migrations: Migrations = {
  "2026121800_create_tool_keys": toolKeysMigration,
  "2026121801_create_loans": {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async up(db: Kysely<any>): Promise<void> {
      await db.schema
        .createTable("loans")
        .addColumn("id", "text", (col) => col.primaryKey())
        .addColumn("book", "text", (col) => col.notNull())
        .execute();
    },
  },
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "tools", migrations, seed };
