// Makes the suite's database afresh, migrated and seeded with Time's Copies
// of the platform's seeded Workers and Accounts and its own records, then
// Archives one seeded Worker's Copy and adds alice's own, lucia's and
// diego's in Spain, rhys's and lea's on Cobalt Facilities, freja's in Denmark,
// aino's in Finland, nora's in Norway, giulia's in Italy, kadri's in
// Estonia and bruna's in Brazil, through `receive`, and gives Kenji Watanabe
// a Timesheet with a day recorded, Denmark a Policy and Fairway Lettings one
// in the United States: run by the global setup, under `tsx`, since it imports
// the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { createDb } from "@poc/db";
import { appConnection, recreateDatabase, up } from "@poc/db/local";
import { workerDetailTypes, workerSource } from "@poc/events";

import {
  announcesNothing,
  makeCarryOvers,
} from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { receive } from "../app/data/receive.server.ts";
import { createTimesheetData } from "../app/data/timesheet.server.ts";
import { addDays } from "../app/lib/days.ts";
import { noCarryOver } from "../app/lib/policies.ts";
import { time } from "../db/local.ts";
import { localSeedOn } from "../db/seed.ts";
import { seededAccount } from "../db/seeded-accounts.ts";
import { seededWorker, seedingInOne, valueOf } from "../db/seed-writing.ts";
import type { DB } from "../db/types.ts";
import {
  administratorsWorker,
  askingWorker,
  archivedWorker,
  bereavedWorker,
  calendarDaysWorker,
  correctingWorker,
  coveredWorker,
  coveringWorker,
  e2eConnection,
  expectingWorker,
  e2eDatabase,
  kenjisRecordedDay,
  ownLeaveYearWorker,
  recordingWorker,
  rollingWorker,
  schedulingWorker,
  steppedWorker,
  templateWorker,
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
// seed's Spanish Policy makes Required, for `my-timesheet.spec.ts`; and
// rhys's, on Cobalt Facilities in the United Kingdom, whose Policy there
// offers Paternity leave, for `parental-leave.spec.ts`; and freja's, in
// Denmark, for `scheduling-rules.spec.ts`; and lea's, on Cobalt Facilities
// in France, whose Policy offers Family-event leave, for
// `occasion-leave.spec.ts`; and aino's, in Finland, for
// `rolling-leave.spec.ts`; and nora's, in Norway, with a Service date, for
// `steps.spec.ts`; and giulia's, in Italy, for `leave-years.spec.ts`; and
// kadri's, in Estonia, for `country-templates.spec.ts`; and bruna's, in
// Brazil, for `calendar-days.spec.ts`; and femke's and helen's, in the
// Netherlands, for `hr-team-member.spec.ts`.
// Time's Events go no further here: they wait in the outbox until a write's drain publishes
// them to the stub.
const by = { id: "alice", name: users.alice.name, email: users.alice.email };
const worker = (fields: {
  id: string;
  name: string;
  role: string;
  location: string;
  email: string;
  startDate: string;
  serviceDate?: string;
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
      detailType: workerDetailTypes.added,
      detail: {
        id: "01KH00000000000000001232E1",
        by,
        worker: worker({
          id: ownLeaveYearWorker.id,
          name: ownLeaveYearWorker.name,
          role: "Surveyor",
          location: "Rome",
          country: "IT",
          region: "IT-62",
          email: users.giulia.email,
          startDate: "2024-09-02",
          accountId: null,
          archived: false,
          version: 1,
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
        id: "01KH00000000000000001402E1",
        by,
        worker: worker({
          id: templateWorker.id,
          name: templateWorker.name,
          role: "Surveyor",
          location: "Tallinn",
          country: "EE",
          region: "EE-37",
          email: users.kadri.email,
          startDate: "2024-01-08",
          accountId: null,
          archived: false,
          version: 1,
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
        id: "01KH00000000000000001388E1",
        by,
        worker: worker({
          id: calendarDaysWorker.id,
          name: calendarDaysWorker.name,
          role: "Electrician",
          location: "São Paulo",
          country: "BR",
          region: "BR-SP",
          email: users.bruna.email,
          startDate: "2024-01-08",
          accountId: null,
          archived: false,
          version: 1,
        }),
      },
    },
    today,
  );
  // Closes giulia's, kadri's and bruna's 2025, before any other is added: the
  // seed has closed the rest of its own as of yesterday. So giulia's Leave
  // year is cut down when `leave-years.spec.ts` moves it, and nothing carries
  // over for kadri or bruna by the Policies `country-templates.spec.ts` and
  // `calendar-days.spec.ts` add, whenever `carry-over.spec.ts` runs the job,
  // and it leaves the job nothing more to make.
  await makeCarryOvers(db, addDays(today, -1));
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
  await receive(
    db,
    {
      source: workerSource,
      detailType: workerDetailTypes.added,
      detail: {
        id: "01KH000000000000000000DKE1",
        by,
        worker: worker({
          id: schedulingWorker.id,
          name: schedulingWorker.name,
          role: "Electrician",
          location: "Copenhagen",
          country: "DK",
          region: "DK-84",
          email: users.freja.email,
          startDate: "2024-01-08",
          accountId: null,
          archived: false,
          version: 1,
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
        id: "01KH00000000000000001193E1",
        by,
        worker: worker({
          id: rollingWorker.id,
          name: rollingWorker.name,
          role: "Surveyor",
          location: "Tampere",
          country: "FI",
          region: "FI-11",
          email: users.aino.email,
          startDate: "2024-01-08",
          accountId: null,
          archived: false,
          version: 1,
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
        id: "01KH00000000000000001221E1",
        by,
        worker: worker({
          id: steppedWorker.id,
          name: steppedWorker.name,
          role: "Electrician",
          location: "Bergen",
          country: "NO",
          region: "NO-46",
          email: users.nora.email,
          startDate: "2024-01-08",
          serviceDate: "2022-04-01",
          accountId: null,
          archived: false,
          version: 1,
        }),
      },
    },
    today,
  );
  for (const [i, { id, name, email }] of [
    { ...coveredWorker, email: users.femke.email },
    { ...coveringWorker, email: users.helen.email },
  ].entries()) {
    await receive(
      db,
      {
        source: workerSource,
        detailType: workerDetailTypes.added,
        detail: {
          id: `01KH00000000000000001482E${i + 1}`,
          by,
          worker: worker({
            id,
            name,
            role: "Surveyor",
            location: "Utrecht",
            country: "NL",
            region: "NL-UT",
            email,
            startDate: "2026-01-05",
            accountId: null,
            archived: false,
            version: 1,
          }),
        },
      },
      today,
    );
  }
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
  await receive(
    db,
    {
      source: workerSource,
      detailType: workerDetailTypes.added,
      detail: {
        id: "01KH00000000000000000828E1",
        by,
        worker: worker({
          id: expectingWorker.id,
          name: expectingWorker.name,
          role: "Electrician",
          location: "Cardiff",
          region: "GB-WLS",
          email: users.rhys.email,
          startDate: "2023-02-06",
          accountId: seededAccount("Cobalt Facilities"),
          archived: false,
          version: 1,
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
        id: "01KH00000000000000001187E1",
        by,
        worker: worker({
          id: bereavedWorker.id,
          name: bereavedWorker.name,
          role: "Surveyor",
          location: "Nantes",
          country: "FR",
          region: "FR-PDL",
          email: users.lea.email,
          startDate: "2024-01-08",
          accountId: seededAccount("Cobalt Facilities"),
          archived: false,
          version: 1,
        }),
      },
    },
    today,
  );

  // Kenji's Timesheet, for tom's Correction from Team's Timesheet tab:
  // Brightside Homes' Policy in Japan makes it Required from 1 June,
  // whatever Japan's own comes to (`policies.spec.ts` changes that), and
  // he recorded a day that evening; and Denmark's Policy, setting
  // nothing. Written as the seed writes, sending nothing.
  await seedingInOne(
    db,
    async () => true,
    async (db) => {
      const policies = createPoliciesData(db, by, announcesNothing);
      // Denmark's, setting nothing yet, for `scheduling-rules.spec.ts`.
      valueOf(
        await policies.addPolicy({
          country: "DK",
          region: null,
          accountId: null,
        }),
        "add Denmark's Policy",
      );
      const policy = valueOf(
        await policies.addPolicy({
          country: "JP",
          region: null,
          accountId: seededAccount("Brightside Homes"),
        }),
        "add Brightside Homes' Policy in Japan",
      );
      valueOf(
        await policies.setTimesheet(policy.id, {
          state: "required",
          from: "2026-06-01",
        }),
        "make Kenji's Timesheet Required",
      );
      const kenji = seededWorker(askingWorker.name);
      valueOf(
        await createTimesheetData(db, kenji.author, announcesNothing).saveDay(
          {
            workerId: kenji.id,
            date: kenjisRecordedDay.date,
            stretches: [kenjisRecordedDay.stretch],
            notWorked: false,
            version: 0,
          },
          new Date(`${kenjisRecordedDay.date}T18:00:00Z`),
        ),
        "record Kenji's day",
      );
    },
  );

  // Fairway Lettings' Policy for the whole of the United States, which
  // hides what California's says of Sickness, for `region-policies.spec.ts`.
  await seedingInOne(
    db,
    async () => true,
    async (db) => {
      const policies = createPoliciesData(db, by, announcesNothing);
      const { id } = valueOf(
        await policies.addPolicy({
          country: "US",
          region: null,
          accountId: seededAccount("Fairway Lettings"),
        }),
        "add Fairway Lettings' Policy in the United States",
      );
      const sickness = (await policies.listTypes()).find(
        ({ name }) => name === "Sickness",
      )!;
      const set = await policies.setPolicyType(
        id,
        sickness.id,
        {
          approval: false,
          backdating: "unlimited",
          counting: {
            per: "leaveYear",
            unit: "days",
            allowance: 3,
            carryOver: noCarryOver,
          },
        },
        today,
      );
      if (!set.ok) {
        throw new Error(`Couldn't give Fairway 3 days: ${set.failure}`);
      }
    },
  );
} finally {
  await db.destroy();
}
