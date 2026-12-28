// Makes the suite's database afresh, migrated and seeded. Run by the global
// setup, under `tsx`, since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { appConnection, recreateDatabase, up } from "@poc/db/local";
import { roleConnection } from "@poc/db/local/constants";

import { erasureRole } from "../db/erasure-role.ts";
import { files } from "../db/local.ts";
import { e2eConnection, e2eDatabase, e2eErasureConnection } from "./config.ts";

const connection = { ...appConnection(files.app, e2eDatabase), ssl: false };
if (!isDeepStrictEqual(connection, e2eConnection)) {
  throw new Error(
    "e2e/config.ts's e2eConnection differs from @poc/db's appConnection",
  );
}

const erasure = {
  ...roleConnection(erasureRole.role, e2eDatabase),
  ssl: false,
};
if (!isDeepStrictEqual(erasure, e2eErasureConnection)) {
  throw new Error(
    "e2e/config.ts's e2eErasureConnection differs from @poc/db's roleConnection",
  );
}

// Brings the local container up, then drops `files_e2e` (closing a reused
// server's connections), creates, migrates and seeds it.
await up();
await recreateDatabase(files, e2eDatabase);
