// Makes the suite's database afresh, migrated and seeded with Time's Copies
// of the platform's seeded Workers and Accounts and its own records, then
// Archives one seeded Worker's Copy and adds alice's own, and lucia's and
// diego's in Spain, through `receive`:
// run by the global setup, under `tsx`, since it imports the vendored
// `@poc/db`.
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
  administratorsWorker,
  archivedWorker,
  correctingWorker,
  e2eConnection,
  e2eDatabase,
  recordingWorker,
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

// Passes hand-made Worker Events through `receive`, as Worker's would
// arrive: Callum Reid's Copy Archived, so every run starts with one
// Archived Worker; alice's own Worker added, so the Administrator has
// My time off too; and lucia's and diego's, in Spain, whose Timesheets the
// seed's Spanish Policy makes Required, for `my-timesheet.spec.ts`. Time's Events go no further here: they wait in the outbox
// until a write's drain publishes them to the stub.
const by = { id: "alice", name: users.alice.name, email: users.alice.email };
const worker = (fields: {
  id: string;
  name: string;
  role: string;
  location: string;
  email: string;
  startDate: string;
  accountId: string | null;
  archived: boolean;
  version: number;
  country?: string;
  region?: string;
}) => ({
  status: "Active",
  country: "GB",
  region: "GB-SCT",
  payGroupId: null,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
  ...fields,
});
const db = createDb<DB>(connection);
try {
  await receive(
    db,
    {
      source: workerSource,
      detailType: workerDetailTypes.archived,
      detail: {
        id: "01KH0000000000000000000EE1",
        by,
        worker: worker({
          id: archivedWorker.id,
          name: archivedWorker.name,
          role: "Plumber",
          location: "Glasgow",
          email: "callumreid@recipher.co.uk",
          startDate: "2023-10-16",
          accountId: seededAccount("Brightside Homes"),
          archived: true,
          version: 2,
        }),
      },
    },
    today,
  );
  await receive(
    db,
    {
      source: workerSource,
      detailType: workerDetailTypes.added,
      detail: {
        id: "01KH0000000000000000000EE2",
        by,
        worker: worker({
          id: administratorsWorker.id,
          name: administratorsWorker.name,
          role: "Administrator",
          location: "Edinburgh",
          email: users.alice.email,
          startDate: "2024-01-08",
          accountId: null,
          archived: false,
          version: 1,
        }),
      },
    },
    today,
  );
  for (const [i, { id, name, email }] of [
    { ...recordingWorker, email: users.lucia.email },
    { ...correctingWorker, email: users.diego.email },
  ].entries()) {
    await receive(
      db,
      {
        source: workerSource,
        detailType: workerDetailTypes.added,
        detail: {
          id: `01KH00000000000000000775E${i + 1}`,
          by,
          worker: worker({
            id,
            name,
            role: "Electrician",
            location: "Madrid",
            country: "ES",
            region: "ES-MD",
            email,
            startDate: "2024-03-04",
            accountId: null,
            archived: false,
            version: 1,
          }),
        },
      },
      today,
    );
  }
} finally {
  await db.destroy();
}
