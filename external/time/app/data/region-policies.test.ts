// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { type Kysely, sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import { localSeedOn } from "../../db/seed.ts";
import { seededOn } from "../../db/seeded-on.ts";
import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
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

// A Policy for a Region, put straight into the database as nothing in Time
// writes one: every read a Worker's stack or a Policy's page is made of leaves
// it out, so none is taken for its Country's or its Account's (ADR 0121). Read over all the seed's Policies
// and Workers, on 15 June 2026.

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

const acme = seededAccount("Acme Construction");

let made = 0;
/**
 * Stores a Policy for `region`, or for an Account in it, that sets
 * everything unlike any other: its own Leave year, Standard day, Full-time
 * week, a Required Timesheet and Floating Holidays, with every Type
 * withdrawn but `floats`, in 99 calendar days, and each counting since
 * yesterday.
 */
async function regionPolicy(
  region: string,
  accountId: string | null = null,
): Promise<string> {
  const id = `01KH0000000000000000RG${String(++made).padStart(4, "0")}`;
  const by = JSON.stringify(SYSTEM);
  const {
    rows: [floats],
  } = await sql<{ id: string }>`
    select id from types where name = 'Annual leave'
  `.execute(owner);
  await sql`
    insert into policies (id, country, region, account_id, leave_year_month, leave_year_day,
      standard_day_minutes, full_time_week_days, full_time_week_minutes, timesheet, timesheet_from,
      holidays, holidays_type_id, created_by, updated_by)
    values (${id}, left(${region}, 2), ${region}, ${accountId}, 9, 9,
      123, 3, 1000, 'required', '2026-01-05', 'floating', ${floats!.id}, ${by}, ${by})
  `.execute(owner);
  await sql`
    insert into policy_types (policy_id, type_id, withdrawn)
    select ${id}, id, true from types where id <> ${floats!.id}
  `.execute(owner);
  await sql`
    insert into policy_types (policy_id, type_id, approval, backdating, counts, unit, allowance)
    values (${id}, ${floats!.id}, false, 'none', true, 'calendarDays', 99)
  `.execute(owner);
  await sql`
    insert into policy_type_counting_since (policy_id, type_id, since)
    select ${id}, id, '2026-06-14' from types
  `.execute(owner);
  return id;
}

afterEach(async () => {
  for (const table of ["policy_type_counting_since", "policy_types"]) {
    await sql`delete from ${sql.table(table)} where policy_id like '01KH0000000000000000RG%'`.execute(
      owner,
    );
  }
  await sql`delete from policies where region is not null`.execute(owner);
});

/** What `run` gives in a transaction that's then undone. */
async function undone<T>(run: (trx: Kysely<DB>) => Promise<T>): Promise<T> {
  const trx = await owner.startTransaction().execute();
  try {
    return await run(trx);
  } finally {
    await trx.rollback().execute();
  }
}

/** Each read of Policies, over every layer and Worker there is. */
async function everyRead() {
  const [workers, types, listed] = await Promise.all([
    db.selectFrom("workerCopies").selectAll().orderBy("id").execute(),
    policies.listTypes(),
    policies.listPolicies(),
  ]);
  const ids = workers.map(({ id }) => id);
  const layers = listed.map(({ country, accountId }) => ({
    country,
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
        ({ country, accountId }) =>
          country && policies.policyAt(country, accountId),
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

const annualLeave: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};

describe("a Policy stored for a Region", () => {
  it(
    "changes nothing that's read, for any layer or Worker",
    { timeout: 120_000 },
    async () => {
      const before = await everyRead();
      expect(before.listed.length).toBeGreaterThan(10);
      expect(before.carryOvers.length).toBeGreaterThan(10);

      // One where each Worker is and for their Account there, and one in each
      // Country with a Policy.
      const { rows: regions } = await sql<{
        region: string;
        accountId: string | null;
      }>`
        with placed as (
          select coalesce(region, country || '-ZZ') as region, account_id
          from worker_copies
          union
          select country || '-ZZ', account_id
          from policies where country is not null
        )
        select region, account_id from placed
        union
        select region, null from placed
      `.execute(owner);
      for (const { region, accountId } of regions) {
        await regionPolicy(region, accountId);
      }

      expect(await everyRead()).toEqual(before);
    },
  );

  it("isn't its Country's, nor its Account's, where those have none", async () => {
    const region = await regionPolicy("UY-MO");
    const account = await regionPolicy("UY-MO", acme);

    expect(await policies.policyAt("UY", null)).toBeUndefined();
    expect(await policies.policyAt("UY", acme)).toBeUndefined();

    const added = await policies.addPolicy("UY", acme);
    if (!added.ok) throw new Error(added.failure);
    const country = await policies.policyAt("UY", null);
    for (const policy of [added.value, country]) {
      expect(policy).toMatchObject({ entries: {}, standardDay: null });
      expect([region, account]).not.toContain(policy!.id);
    }
  });

  it("doesn't keep its Country's from being set up in one go, or removed", async () => {
    await regionPolicy("PY-1");
    await regionPolicy("PY-1", acme);

    const added = await policies.addPolicyWith(
      "PY",
      null,
      {
        leaveYear: null,
        holidays: null,
        timesheet: null,
        entries: {},
        inheritedUnits: {},
      },
      today,
    );
    if (!added.ok) throw new Error(added.failure);

    expect(await policies.removePolicy(added.value.id)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("can't be written to by its id", async () => {
    const id = await regionPolicy("UY-CA");
    const annual = (await policies.listTypes()).find(
      ({ name }) => name === "Annual leave",
    )!;
    const notFound = { ok: false, failure: "notFound" };

    expect(await policies.setPolicyType(id, annual.id, annualLeave)).toEqual(
      notFound,
    );
    expect(await policies.clearPolicyType(id, annual.id)).toEqual(notFound);
    expect(await policies.withdrawPolicyType(id, annual.id)).toEqual(notFound);
    expect(await policies.setLeaveYear(id, null)).toEqual(notFound);
    expect(await policies.setHolidays(id, null, today)).toEqual(notFound);
    expect(await policies.setTimesheet(id, null)).toEqual(notFound);
    expect(await policies.setStandardDay(id, null, today)).toEqual(notFound);
    expect(await policies.setFullTimeWeek(id, null)).toEqual(notFound);
    expect(await policies.removePolicy(id)).toEqual(notFound);
  });
});
