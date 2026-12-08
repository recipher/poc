// Makes the suite's database afresh, then Syncs 2026 into it: run by the
// global setup, under `tsx`, since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { createDb } from "@poc/db";
import { appConnection, recreateDatabase, up } from "@poc/db/local";

import { fakeSource } from "../app/sync/fake-source.ts";
import { sync } from "../app/sync/sync.server.ts";
import { holidays } from "../db/local.ts";
import type { DB } from "../db/types.ts";
import { e2eConnection, e2eDatabase, users } from "./config.ts";

const connection = { ...appConnection(holidays.app, e2eDatabase), ssl: false };
if (!isDeepStrictEqual(connection, e2eConnection)) {
  throw new Error(
    "e2e/config.ts's e2eConnection differs from @poc/db's appConnection",
  );
}

// Brings the local container up, then drops `holidays_e2e` (closing a
// reused server's connections), creates, migrates and seeds it.
await up();
await recreateDatabase(holidays, e2eDatabase);

// Syncs 2026 on the fake source, with no delay, as alice, so every run
// starts with the same Synced Holidays.
const db = createDb<DB>(connection);
try {
  const { outcome } = await sync(db, {
    year: 2026,
    by: { id: "alice", name: users.alice.name, email: users.alice.email },
    source: fakeSource(),
    announce: async () => {},
  });
  if (outcome !== "finished") throw new Error(`2026's Sync ${outcome}`);
} finally {
  await db.destroy();
}
