// Makes the suite's database afresh, migrated and seeded, with two Pay runs
// received as Entities would announce them: `seededPayRun`, whose Legal
// Entity Track doesn't hold, so only an Administrator sees it, and
// `announced`, of Acme Construction, with its Account, Legal Entity and
// Pay group, which its Payroll manager paula sees too. Run by the global
// setup, under `tsx`, since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { createDb, SYSTEM } from "@poc/db";
import { appConnection, recreateDatabase, up } from "@poc/db/local";
import {
  accountSource,
  entitiesSource,
  scheduleDetailTypes,
} from "@poc/events";

import { receive } from "../app/data/receive.server.ts";
import { track } from "../db/local.ts";
import type { DB } from "../db/types.ts";
import {
  announced,
  e2eConnection,
  e2eDatabase,
  payrollManagerOf,
  seededPayRun,
  users,
} from "./config.ts";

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

  // Acme Construction's Pay run, which its Payroll manager sees.
  const by = { id: "alice", name: users.alice.name, email: users.alice.email };
  const audited = {
    archived: false,
    version: 1,
    updatedAt: "2026-12-05T10:00:00.000Z",
    updatedBy: by,
  };
  await receive(db, {
    source: accountSource,
    detailType: "Account announced",
    detail: {
      id: "01KH2DJ200SHCYE5YWRWCENE01",
      by,
      account: {
        id: payrollManagerOf.id,
        name: payrollManagerOf.name,
        ownerEmail: "owner@example.com",
        members: [{ email: users.paula.email, roles: ["payroll_manager"] }],
        country: "GB",
        plan: "Team",
        status: "Active",
        customerSince: "2021-03-14",
        seats: 3,
        ...audited,
      },
    },
  });
  await receive(db, {
    source: entitiesSource,
    detailType: "Legal Entity announced",
    detail: {
      id: "01KH2DJ200SHCYE5YWRWCENE02",
      by,
      legalEntity: {
        id: announced.legalEntity.id,
        legalName: announced.legalEntity.name,
        country: "GB",
        region: "GB-ENG",
        registrationNumber: "01234567",
        accountId: payrollManagerOf.id,
        ...audited,
      },
    },
  });
  await receive(db, {
    source: entitiesSource,
    detailType: "Pay group announced",
    detail: {
      id: "01KH2DJ200SHCYE5YWRWCENE03",
      by,
      payGroup: {
        id: announced.payGroup.id,
        legalEntityId: announced.legalEntity.id,
        name: announced.payGroup.name,
        payrollProviderId: null,
        frequency: "monthly",
        ...audited,
      },
    },
  });
  const [inputs, approved, payDate] = announced.milestones;
  await receive(db, {
    source: entitiesSource,
    detailType: scheduleDetailTypes.announced,
    detail: {
      id: "01KH2DJ200SHCYE5YWRWCENE04",
      by,
      schedule: {
        id: announced.schedule.id,
        payGroupId: announced.payGroup.id,
        supplementaryCycleId: null,
        offCycleId: null,
        periodFirstDay: "2099-01-01",
        periodLastDay: "2099-01-31",
        payDate: "2099-01-29",
        number: 1,
        supersededScheduleId: null,
        milestoneSetVersionId: "01KH2DJ200SHCYE5YWRWCEN6MS",
        approvedAt: "2026-12-20T09:00:00.000Z",
        approvedBy: by,
        milestones: [
          {
            position: 0,
            name: inputs,
            side: "before",
            plannedDate: "2099-01-18",
            role: "inputs",
            parties: ["account"],
          },
          {
            position: 1,
            name: approved,
            side: "before",
            plannedDate: "2099-01-25",
            role: null,
            parties: ["account", "payrollProvider"],
          },
          {
            position: 2,
            name: payDate,
            side: "pay-date",
            plannedDate: "2099-01-29",
            role: null,
            parties: ["legalEntity"],
          },
        ],
      },
    },
  });
} finally {
  await db.destroy();
}
