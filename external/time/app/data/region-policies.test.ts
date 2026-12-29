// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { type Kysely, sql } from "kysely";
import { describe, expect, it } from "vitest";

import { localSeedOn } from "../../db/seed.ts";
import { seededOn } from "../../db/seeded-on.ts";
import type { DB } from "../../db/types.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { countExpiringCarryOvers } from "./carry-over-reminders.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCountingSince } from "./counting-since.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { countUnbookedRequirementsAmong } from "./requirement-reminders.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";
import { createTimeData, workingCalendarInputs } from "./workers.server.ts";
import { workersWithPolicies } from "./workers-in-use.server.ts";

// A Policy for a Region, and an Account's in one, between and below its
// Country's and its Account's (ADR 0121): each read of Policies takes all five
// layers alike. The first tests read over all the seed's Policies and Workers,
// on 15 June 2026, before and after its Policies are made their Regions'.

const today = "2026-06-15";
const now = new Date(`${today}T12:00:00Z`);
const { owner } = await seededOn(today, (db) => localSeedOn(today)(db));
const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const timesheet = createTimesheetData(db, alice, memoryPublisher());
const time = createTimeData(db);

/** What `run` gives in a transaction that's then undone. */
async function undone<T>(run: (trx: Kysely<DB>) => Promise<T>): Promise<T> {
  const trx = await owner.startTransaction().execute();
  try {
    return await run(trx);
  } finally {
    await trx.rollback().execute();
  }
}

/** Runs `run`, then puts the Regions of Workers and Policies back. */
async function undoneAfter(run: () => Promise<void>) {
  await sql`create table regions_were as select id, region from worker_copies`.execute(
    owner,
  );
  try {
    await run();
  } finally {
    await sql`update policies set region = null, removed = false`.execute(
      owner,
    );
    await sql`
      update worker_copies set region = were.region
      from regions_were were where were.id = worker_copies.id
    `.execute(owner);
    await sql`drop table regions_were`.execute(owner);
  }
}

/** Each read of Policies, over every layer and Worker there is. */
async function everyRead() {
  const [workers, types, inListOrder] = await Promise.all([
    db.selectFrom("workerCopies").selectAll().orderBy("id").execute(),
    policies.listTypes(),
    policies.listPolicies(),
  ]);
  // By id, as the list has a Region's in another place than its Country's.
  const listed = inListOrder.sort((a, b) => a.id.localeCompare(b.id));
  const ids = workers.map(({ id }) => id);
  const layers = listed.map(({ country, region, accountId }) => ({
    country,
    region,
    accountId,
  }));
  const annual = types.find(({ name }) => name === "Annual leave")!;

  const pages: Record<string, unknown> = {};
  const timesheets: Record<string, unknown> = {};
  const counted: Record<string, unknown> = {};
  for (const { id } of workers) {
    pages[id] = await workerYearOf(
      contextOf(time, { policies, timeOff, today }),
      new Request("http://time.test/my-time-off"),
      { workerId: id, year: undefined, path: "/my-time-off" },
    );
    timesheets[id] = [
      await timesheet.access(id),
      await timesheet.days(id, "2026-06-01", today),
      await timesheet.missingDays(id, now),
    ];
    counted[id] = await countExpiringCarryOvers(db, id, today);
  }
  const countingSinceOf = await readCountingSince(db);

  return {
    listed,
    default: await policies.defaultPolicy(),
    inUse: (await policies.policiesInUse()).sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
    at: await Promise.all(
      layers.map(
        ({ country, region, accountId }) =>
          country && policies.policyAt({ country, region, accountId }),
      ),
    ),
    under: await Promise.all(
      layers.map((layer) => policies.workersUnder(layer)),
    ),
    effects: await Promise.all(
      layers.map((layer) =>
        policies.countingEffects(
          layer,
          { typeId: annual.id, per: "occasion", unit: "days", runs: undefined },
          today,
        ),
      ),
    ),
    moving: await Promise.all(
      layers.map((layer) =>
        policies.leaveYearsMoving(
          layer,
          { from: "date", day: 1, month: 4 },
          today,
        ),
      ),
    ),
    since: workers.flatMap((worker) =>
      types.flatMap(({ id }) =>
        layers.map((from) =>
          countingSinceOf({ ...worker, accountArchived: false }, id, from),
        ),
      ),
    ),
    effective: await workersWithPolicies(db, today),
    calendars: await workingCalendarInputs(db, ids, [2026]),
    entitlements: await entitlements.leaveYearFigures(ids, { today }),
    standing: await entitlements.standingDaysOf(
      ids,
      "2026-01-01",
      "2026-12-31",
      today,
    ),
    missing: await timesheet.missingCounts("all", {
      since: "2026-01-01",
      now,
    }),
    unbooked: await countUnbookedRequirementsAmong(db, ids, today),
    counted,
    pages,
    timesheets,
    carryOvers: await undone(async (trx) => {
      await makeCarryOvers(trx, "2027-01-10");
      return trx
        .selectFrom("carryOvers")
        .selectAll()
        .orderBy("workerId")
        .orderBy("typeId")
        .orderBy("yearFirstDay")
        .execute()
        .then((rows) =>
          rows.map((row) => ({ ...row, id: null, madeAt: null })),
        );
    }),
  };
}

/** `read` as it is but for the Region of each Policy and address in it. */
const butForRegions = (read: unknown): unknown =>
  JSON.parse(
    JSON.stringify(read, (key, value: unknown) =>
      key === "region" ? undefined : value,
    ),
  );

describe(
  "the seed's Policies, made their Regions'",
  { timeout: 120_000 },
  () => {
    it("reach the Workers there, by every read, as their Countries' did", async () => {
      await undoneAfter(async () => {
        await sql`update worker_copies set region = country || '-ZZ'`.execute(
          owner,
        );
        const before = await everyRead();
        expect(before.listed.length).toBeGreaterThan(10);
        expect(before.carryOvers.length).toBeGreaterThan(10);

        await sql`
        update policies set region = country || '-ZZ' where country is not null
      `.execute(owner);

        const after = await everyRead();
        expect(after.listed.filter(({ region }) => region)).toHaveLength(
          before.listed.length - 1,
        );
        expect(butForRegions(after)).toEqual(butForRegions(before));
      });
    });

    it("reach nobody with no Region, or in another", async () => {
      await undoneAfter(async () => {
        const ofWorkers = async () => {
          const {
            effective,
            calendars,
            entitlements,
            missing,
            unbooked,
            counted,
            pages,
            timesheets,
            carryOvers,
          } = await everyRead();
          return {
            effective,
            calendars,
            entitlements,
            missing,
            unbooked,
            counted,
            pages,
            timesheets,
            carryOvers,
          };
        };
        await sql`
        update worker_copies set region = case when id < '01KN' then country || '-YY' end
      `.execute(owner);
        await sql`
        update policies set region = country || '-ZZ' where country is not null
      `.execute(owner);
        const elsewhere = await ofWorkers();

        await sql`update policies set removed = true where country is not null`.execute(
          owner,
        );

        expect(elsewhere).toEqual(await ofWorkers());
      });
    });
  },
);
