// Makes the suite's database afresh, migrated and seeded with Time's Copies
// of the platform's seeded Workers and Accounts and its own records, then Archives one seeded
// Worker's Copy through `receive`: run by the global setup, under `tsx`,
// since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { createDb } from "@poc/db";
import { appConnection, recreateDatabase, up } from "@poc/db/local";
import { workerDetailTypes, workerSource } from "@poc/events";

import { receive } from "../app/data/receive.server.ts";
import { time } from "../db/local.ts";
import { localSeedOn } from "../db/seed.ts";
import { seededAccount } from "../db/seeded-accounts.ts";
import type { DB } from "../db/types.ts";
import {
  archivedWorker,
  e2eConnection,
  e2eDatabase,
  today,
  users,
} from "./config.ts";

const connection = { ...appConnection(time.app, e2eDatabase), ssl: false };
if (!isDeepStrictEqual(connection, e2eConnection)) {
  throw new Error(
    "e2e/config.ts's e2eConnection differs from @poc/db's appConnection",
  );
}

// Brings the local container up, then drops `time_e2e` (closing a reused
// server's connections), creates, migrates and seeds it, Time's own
// records dated from the suite's fixed today, as its server reads it.
await up();
await recreateDatabase({ ...time, seed: localSeedOn(today) }, e2eDatabase);

// Archives Callum Reid's Copy as Worker's Event would, by passing a
// hand-made `Worker archived` through `receive`, so every run starts with
// one Archived Worker. Nothing about Events goes further in this suite.
const db = createDb<DB>(connection);
try {
  const by = { id: "alice", name: users.alice.name, email: users.alice.email };
  await receive(
    db,
    {
      source: workerSource,
      detailType: workerDetailTypes.archived,
      detail: {
        id: "01KH0000000000000000000EE1",
        by,
        worker: {
          id: archivedWorker.id,
          name: archivedWorker.name,
          role: "Plumber",
          location: "Glasgow",
          status: "Active",
          email: "callumreid@recipher.co.uk",
          country: "GB",
          region: "GB-SCT",
          startDate: "2023-10-16",
          accountId: seededAccount("Brightside Homes"),
          payGroupId: null,
          archived: true,
          version: 2,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    },
    today,
  );
} finally {
  await db.destroy();
}
