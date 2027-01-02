// Makes the suite's database afresh, migrated and seeded: run by the global
// setup, under `tsx`, since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { appConnection, recreateDatabase, up } from "@poc/db/local";

import { expenses } from "../db/local.ts";
import { e2eConnection, e2eDatabase } from "./config.ts";

const connection = { ...appConnection(expenses.app, e2eDatabase), ssl: false };
if (!isDeepStrictEqual(connection, e2eConnection)) {
  throw new Error(
    "e2e/config.ts's e2eConnection differs from @poc/db's appConnection",
  );
}

// Brings the local container up, then drops `expenses_e2e` (closing a reused
// server's connections), creates, migrates and seeds it.
await up();
await recreateDatabase(expenses, e2eDatabase);
