// Makes the suite's database afresh, migrated and seeded, with one Pay run
// received as Entities would announce it (`seededPayRun`): run by the
// global setup, under `tsx`, since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { createDb, SYSTEM } from "@poc/db";
import { appConnection, recreateDatabase, up } from "@poc/db/local";

import { receive } from "../app/data/receive.server.ts";
import { track } from "../db/local.ts";
import type { DB } from "../db/types.ts";
import { e2eConnection, e2eDatabase, seededPayRun } from "./config.ts";

const connection = { ...appConnection(track.app, e2eDatabase), ssl: false };
if (!isDeepStrictEqual(connection, e2eConnection)) {
  throw new Error(
    "e2e/config.ts's e2eConnection differs from @poc/db's appConnection",
  );
}

// Brings the local container up, then drops `track_e2e` (closing a reused
// server's connections), creates, migrates and seeds it.
await up();
await recreateDatabase(track, e2eDatabase);

// Its Pay run, from a Pay group and a Live Schedule of it.
const db = createDb<DB>(e2eConnection);
const payGroupId = "01KH0000000000000000E2EPG1";
const at = "2026-12-20T09:00:00.000Z";
try {
  await receive(db, {
    source: "poc.entities",
    detailType: "Pay group added",
    detail: {
      id: "01KH0000000000000000E2EEV1",
      by: SYSTEM,
      payGroup: {
        id: payGroupId,
        legalEntityId: "01KH0000000000000000E2EEN1",
        name: seededPayRun.payGroupName,
        payrollProviderId: null,
        frequency: "monthly",
        archived: false,
        version: 1,
        updatedAt: at,
        updatedBy: SYSTEM,
      },
    },
  });
  await receive(db, {
    source: "poc.entities",
    detailType: "Schedule approved",
    detail: {
      id: "01KH0000000000000000E2EEV2",
      by: SYSTEM,
      schedule: {
        id: "01KH0000000000000000E2ESC1",
        payGroupId,
        supplementaryCycleId: null,
        offCycleId: null,
        periodFirstDay: "2027-01-01",
        periodLastDay: "2027-01-31",
        payDate: "2027-01-29",
        number: 1,
        supersededScheduleId: null,
        milestoneSetVersionId: "01KH0000000000000000E2EMS1",
        approvedAt: at,
        approvedBy: SYSTEM,
        milestones: seededPayRun.milestones.map((name, position) => ({
          position,
          name,
          side: position === 2 ? "pay-date" : "before",
          plannedDate: ["2027-01-18", "2027-01-25", "2027-01-29"][position]!,
          role: null,
          parties: position === 2 ? ["legalEntity"] : ["client"],
        })),
      },
    },
  });
} finally {
  await db.destroy();
}
