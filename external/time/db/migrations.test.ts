// @vitest-environment node
import { readdir } from "node:fs/promises";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { TierNumber } from "../app/lib/policies.ts";
import { migrations } from "./migrations/index.ts";
import type { DB, Numeric, Timestamp } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
/** `owner`, as the database was before the contract: minutes nullable. */
const before = owner as unknown as Kysely<
  Omit<DB, "timeOffDays"> & {
    timeOffDays: Omit<DB["timeOffDays"], "minutes"> & {
      minutes: number | null;
    };
  }
>;
const app = await testDb<DB>();

/** The database as it was before Carry-over Tiers' contract dropped the old columns. */
type BeforeTiersContract = Omit<
  DB,
  "carryOvers" | "carryOverProtectedDays" | "policyTypes"
> & {
  carryOvers: DB["carryOvers"] & {
    cap: Numeric | null;
    capMinutes: number | null;
    expiryMonths: number | null;
    days: Numeric | null;
    minutes: number | null;
    remindedAt: Timestamp | null;
  };
  carryOverProtectedDays: Omit<DB["carryOverProtectedDays"], "carriedFrom"> & {
    carriedFrom: string | null;
  };
  policyTypes: DB["policyTypes"] & {
    carryOverCap: Numeric | null;
    carryOverCapMinutes: number | null;
    carryOverExpiryMonths: number | null;
  };
};
/** `owner`, as the database was before Carry-over Tiers' contract. */
const ownerBeforeTiers = owner as unknown as Kysely<BeforeTiersContract>;
/** `app`, as the database was before Carry-over Tiers' contract. */
const appBeforeTiers = app as unknown as Kysely<BeforeTiersContract>;

/**
 * The contract of Carry-over Tiers, latest first, each with whether it's
 * run: undone before a test of the expand that came before it, which
 * tests the old columns and the triggers that kept them, and run again
 * after, as a deploy would.
 */
const tiersContract = [
  {
    name: "2026123211_drop_old_carry_over_columns",
    migration: migrations["2026123211_drop_old_carry_over_columns"]!,
    run: sql<{ run: boolean }>`select not exists (
      select from information_schema.columns
      where table_name = 'carry_overs' and column_name = 'days') as run`,
  },
  {
    name: "2026123210_stop_writing_old_carry_over_columns",
    migration: migrations["2026123210_stop_writing_old_carry_over_columns"]!,
    run: sql<{ run: boolean }>`select not exists (
      select from pg_constraint
      where conname = 'carry_overs_carry_sum_check') as run`,
  },
];

/**
 * Undoes the contract of Carry-over Tiers where it's run, latest first,
 * down to and including the migration named `through`, else all of it.
 */
async function undoTiersContract(through?: string) {
  for (const { name, migration, run } of tiersContract) {
    if ((await run.execute(owner)).rows[0]!.run) await migration.down!(owner);
    if (name === through) return;
  }
}

/** Runs the contract of Carry-over Tiers again, where it isn't. */
async function redoTiersContract() {
  for (const { migration, run } of [...tiersContract].reverse()) {
    if (!(await run.execute(owner)).rows[0]!.run) await migration.up(owner);
  }
}

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("the counted days' minutes", () => {
  const backfill = migrations["2026123131_backfill_time_off_days_minutes"]!;
  const required = migrations["2026123190_require_time_off_days_minutes"]!;
  const timeOffId = "01KH00000000000000000000M1";

  // As before the contract, when the server a deploy behind wrote no
  // minutes; the contract runs again after each test, as a deploy would.
  beforeEach(async () => {
    await required.down!(owner);
    await sql`truncate time_off_days, time_off cascade`.execute(owner);
    await owner
      .insertInto("types")
      .values({
        id: "01KH00000000000000000000T1",
        name: "Annual leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .insertInto("timeOff")
      .values({
        id: timeOffId,
        workerId: "a-worker",
        typeId: "01KH00000000000000000000T1",
        state: "approved",
        firstDay: "2026-06-15",
        lastDay: "2026-06-17",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
  });

  afterEach(async () => {
    await required.up(owner);
  });

  const counted = () =>
    owner
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .orderBy("date")
      .execute();

  it("gives each counted day the old server wrote its amount × 480 minutes", async () => {
    // As the server a deploy behind writes them: with no minutes.
    await before
      .insertInto("timeOffDays")
      .values([
        { timeOffId, date: "2026-06-15", amount: "1" },
        { timeOffId, date: "2026-06-16", amount: "0.5" },
      ])
      .execute();

    await backfill.up(owner);

    expect(await counted()).toEqual([
      { date: "2026-06-15", amount: "1.0", minutes: 480 },
      { date: "2026-06-16", amount: "0.5", minutes: 240 },
    ]);
  });

  it("leaves a counted day that already has its minutes alone", async () => {
    await before
      .insertInto("timeOffDays")
      .values({ timeOffId, date: "2026-06-17", amount: "0.5", minutes: 211 })
      .execute();

    await backfill.up(owner);

    expect(await counted()).toEqual([
      { date: "2026-06-17", amount: "0.5", minutes: 211 },
    ]);
  });

  /** A Worker, with an Account, and a Time off of theirs with `days`. */
  const workerWith = async (
    workerId: string,
    country: "MT" | "CY",
    accountId: string | null,
    days: { date: string; amount: string }[],
  ) => {
    await owner
      .insertInto("workerCopies")
      .values({
        id: workerId,
        name: workerId,
        email: `${workerId}@example.com`,
        country,
        location: "Office",
        role: "Engineer",
        status: "active",
        startDate: "2020-01-01",
        accountId,
        payGroupId: null,
        archived: false,
        version: 1,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    const id = `01KH0000000000000000000${workerId.slice(-3)}`;
    await owner
      .insertInto("timeOff")
      .values({
        id,
        workerId,
        typeId: "01KH00000000000000000000T1",
        state: "approved",
        firstDay: days[0]!.date,
        lastDay: days.at(-1)!.date,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await before
      .insertInto("timeOffDays")
      .values(days.map((day) => ({ timeOffId: id, ...day })))
      .execute();
    return () =>
      owner
        .selectFrom("timeOffDays")
        .select(["date", "minutes"])
        .where("timeOffId", "=", id)
        .orderBy("date")
        .execute();
  };

  it("gives each counted day the old server wrote its amount × the Standard day in force, then requires minutes", async () => {
    await owner
      .insertInto("accountCopies")
      .values(
        ["01KH0000000000000000000AC1", "01KH0000000000000000000AC2"].map(
          (id, n) => ({
            id,
            name: id,
            country: "MT",
            ownerEmail: null,
            region: null,
            archived: n === 1,
            version: 1,
          }),
        ),
      )
      .execute();
    await owner
      .insertInto("policies")
      .values(
        (
          [
            // The Country's Standard day, and an Account's below it; another
            // Country's, and a removed Policy's, play no part.
            {
              id: "01KH0000000000000000000PM1",
              country: "MT",
              standardDayMinutes: 450,
            },
            {
              id: "01KH0000000000000000000PM2",
              country: "MT",
              accountId: "01KH0000000000000000000AC1",
              standardDayMinutes: 420,
            },
            {
              id: "01KH0000000000000000000PM3",
              country: "MT",
              accountId: "01KH0000000000000000000AC2",
              standardDayMinutes: 300,
            },
            {
              id: "01KH0000000000000000000PC1",
              country: "CY",
              removed: true,
              standardDayMinutes: 360,
            },
          ] as const
        ).map((policy) => ({
          ...policy,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .execute();
    const inCountry = await workerWith("w-001", "MT", null, [
      { date: "2026-06-15", amount: "1" },
      { date: "2026-06-16", amount: "0.5" },
    ]);
    const inAccount = await workerWith(
      "w-002",
      "MT",
      "01KH0000000000000000000AC1",
      [{ date: "2026-06-15", amount: "1" }],
    );
    const inArchived = await workerWith(
      "w-003",
      "MT",
      "01KH0000000000000000000AC2",
      [{ date: "2026-06-15", amount: "1" }],
    );
    const byDefault = await workerWith("w-004", "CY", null, [
      { date: "2026-06-15", amount: "1" },
    ]);

    await required.up(owner);

    expect(await inCountry()).toEqual([
      { date: "2026-06-15", minutes: 450 },
      { date: "2026-06-16", minutes: 225 },
    ]);
    expect(await inAccount()).toEqual([{ date: "2026-06-15", minutes: 420 }]);
    expect(await inArchived()).toEqual([{ date: "2026-06-15", minutes: 450 }]);
    expect(await byDefault()).toEqual([{ date: "2026-06-15", minutes: 480 }]);
    await expect(
      sql`insert into time_off_days (time_off_id, date, amount) values (${timeOffId}, '2026-06-18', 1)`.execute(
        owner,
      ),
    ).rejects.toThrow(/minutes/);
  });
});

describe("a Type's unit in a Policy", () => {
  const dropArrivalUnit =
    migrations["2026123191_drop_policy_types_arrival_unit"]!;
  const policyId = "01KH00000000000000000000P1";
  const leaveId = "01KH00000000000000000000T2";
  const arrivalId = "01KH00000000000000000000T3";

  // Its contract's checks name the old carry-over columns, as they were.
  beforeEach(async () => {
    await undoTiersContract();
    await sql`delete from policy_types where policy_id = ${policyId}`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values([
        {
          id: leaveId,
          name: "Unit leave",
          family: "leave",
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        },
        {
          id: arrivalId,
          name: "Unit parental leave",
          family: "leave",
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        },
      ])
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .insertInto("policies")
      .values({
        id: policyId,
        country: "ZW",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  afterEach(redoTiersContract);

  /** A Type counting per Leave year in days, and one per Arrival in weeks. */
  const rows = () =>
    owner
      .insertInto("policyTypes")
      .values([
        {
          policyId,
          typeId: leaveId,
          approval: true,
          backdating: "none",
          counts: true,
          allowance: "25",
        },
        {
          policyId,
          typeId: arrivalId,
          approval: true,
          backdating: "unlimited",
          counts: false,
          unit: "weeks",
          arrivalAllowance: "52",
          windowOpensWeeks: 11,
          windowCloses: 1,
          windowClosesUnit: "years",
        },
      ])
      .execute();

  const units = () =>
    owner
      .selectFrom("policyTypes")
      .select(["typeId", "unit"])
      .where("policyId", "=", policyId)
      .orderBy("typeId")
      .execute();

  it("drops the old Arrival unit, each Type counted per Arrival keeping its unit", async () => {
    await dropArrivalUnit.down!(owner);
    try {
      // As the expand's servers write them: the old column beside the
      // unit, days for a Type counted per Arrival in hours.
      await sql`
        insert into policy_types (policy_id, type_id, approval, backdating,
          counts, unit, arrival_unit, arrival_allowance_minutes,
          window_opens_weeks, window_closes, window_closes_unit)
        values
          (${policyId}, ${leaveId}, true, 'unlimited', false, 'weeks', 'weeks',
            null, 11, 1, 'years'),
          (${policyId}, ${arrivalId}, true, 'unlimited', false, 'hours', 'days',
            6000, 11, 1, 'years')
      `.execute(owner);
    } finally {
      await dropArrivalUnit.up(owner);
    }

    expect(await units()).toEqual([
      { typeId: leaveId, unit: "weeks" },
      { typeId: arrivalId, unit: "hours" },
    ]);
    expect(
      await sql`
        select column_name from information_schema.columns
        where table_name = 'policy_types' and column_name = 'arrival_unit'
      `.execute(owner),
    ).toMatchObject({ rows: [] });
  });

  it("asks a unit of a Type counted per Arrival", async () => {
    await rows();

    await expect(
      sql`update policy_types set unit = null where type_id = ${arrivalId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_arrival_check/);
  });

  it("keeps whole weeks for a Type counted per Arrival in weeks", async () => {
    await rows();

    await expect(
      sql`update policy_types set arrival_allowance = 2.5 where type_id = ${arrivalId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_arrival_check/);
    await sql`update policy_types set unit = 'days', arrival_allowance = 2.5 where type_id = ${arrivalId} and policy_id = ${policyId}`.execute(
      owner,
    );
  });

  it("keeps the amounts of a row in hours in minutes, and only there", async () => {
    await rows();

    await expect(
      sql`update policy_types set unit = 'hours' where type_id = ${leaveId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_unit_amounts_check/);
    await sql`
      update policy_types set unit = 'hours', allowance = null,
        allowance_minutes = 11250
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);
    await expect(
      sql`update policy_types set unit = 'days' where type_id = ${leaveId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_unit_amounts_check/);
  });

  it("lets a row that inherits its unit hold its amounts in minutes, one unit's columns only", async () => {
    await rows();

    await sql`
      update policy_types set allowance = null, allowance_minutes = 11250
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);
    await sql`delete from policy_types where type_id = ${arrivalId} and policy_id = ${policyId}`.execute(
      owner,
    );
    await expect(
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating,
          counts, allowance, allowance_minutes)
        values (${policyId}, ${arrivalId}, true, 'none', true, 25, 11250)
      `.execute(owner),
    ).rejects.toThrow(/policy_types_unit_amounts_check/);
  });

  it("takes weeks only for a Type counted per Arrival", async () => {
    await rows();

    await expect(
      sql`update policy_types set unit = 'weeks' where type_id = ${leaveId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_unit_amounts_check/);
  });
});

describe("the Working patterns table", () => {
  const author = JSON.stringify(SYSTEM);
  let ids = 0;
  const id = () => `01KH0000000000000000000WP${(ids += 1) % 10}`;

  beforeEach(async () => {
    await sql`truncate working_patterns`.execute(owner);
  });

  /** Inserts a pattern as the App's role does, from `from` with `minutes`. */
  const insert = async (
    weeks: number,
    minutes: number[],
    from = "2026-06-15",
    workerId = "a-worker",
  ) =>
    sql`insert into working_patterns (id, worker_id, from_date, weeks, minutes, created_by, updated_by)
        values (${id()}, ${workerId}, ${from}, ${weeks}, ${minutes}, ${author}, ${author})`.execute(
      app,
    );

  const fortnight = [...Array(14)].map((_, day) => (day % 7 < 4 ? 450 : 0));

  it("holds a cycle of one to four weeks, a length a day, Monday first, which the App's role may change and remove", async () => {
    await insert(2, fortnight);
    await sql`update working_patterns set weeks = 1, minutes = ${[480, 480, 480, 480, 480, 0, 0]}`.execute(
      app,
    );
    await sql`delete from working_patterns`.execute(app);

    expect(
      await owner.selectFrom("workingPatterns").selectAll().execute(),
    ).toEqual([]);
  });

  it("refuses a cycle of no weeks or more than four, or with too few or too many days", async () => {
    await expect(insert(0, [])).rejects.toThrow(/check/);
    await expect(insert(5, Array(35).fill(60))).rejects.toThrow(/check/);
    await expect(insert(1, Array(6).fill(60))).rejects.toThrow(/check/);
    await expect(insert(1, Array(14).fill(60))).rejects.toThrow(/check/);
  });

  it("refuses a length below nothing or above a day, and a pattern with no day worked", async () => {
    await expect(insert(1, [-1, 0, 0, 0, 0, 0, 480])).rejects.toThrow(/check/);
    await expect(insert(1, [1441, 0, 0, 0, 0, 0, 0])).rejects.toThrow(/check/);
    await expect(insert(1, Array(7).fill(0))).rejects.toThrow(/check/);
    await insert(1, [1440, 0, 0, 0, 0, 0, 0]);
  });

  it("refuses a second pattern of the Worker's from the same date", async () => {
    await insert(1, [480, 0, 0, 0, 0, 0, 0]);
    await insert(1, [480, 0, 0, 0, 0, 0, 0], "2026-06-15", "another-worker");

    await expect(insert(1, [240, 0, 0, 0, 0, 0, 0])).rejects.toThrow(
      /working_patterns_worker_id_from_date_key/,
    );
  });
});

describe("amounts that keep their unit", () => {
  const author = JSON.stringify(SYSTEM);
  const typeId = "01KH00000000000000000000T1";
  const carryOverId = "01KH00000000000000000000C1";

  beforeEach(async () => {
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Annual leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  /** Inserts an Adjustment as the App's role does. */
  const adjustment = (
    id: string,
    values: { unit?: string; days?: number; minutes?: number },
  ) =>
    sql`insert into adjustments (id, worker_id, type_id, unit, days, minutes, reason, leave_year_start, made_by)
        values (${id}, 'a-worker', ${typeId}, ${values.unit ?? "days"}, ${values.days ?? null}, ${values.minutes ?? null}, 'Why', '2026-01-01', ${author})`.execute(
      app,
    );

  it("holds an Adjustment in days or in hours, by the column of its unit alone", async () => {
    await adjustment("01KH0000000000000000000AD1", { days: 1.5 });
    await adjustment("01KH0000000000000000000AD2", {
      unit: "hours",
      minutes: -90,
    });

    await expect(
      adjustment("01KH0000000000000000000AD3", { unit: "hours", days: 1 }),
    ).rejects.toThrow(/adjustments_unit_amount_check/);
    await expect(
      adjustment("01KH0000000000000000000AD4", { minutes: 60 }),
    ).rejects.toThrow(/adjustments_unit_amount_check/);
    await expect(
      adjustment("01KH0000000000000000000AD5", { unit: "weeks", days: 1 }),
    ).rejects.toThrow(/check/);
    await expect(
      adjustment("01KH0000000000000000000AD6", { unit: "hours", minutes: 0 }),
    ).rejects.toThrow(/check/);
  });

  /** Inserts a Carry-over in hours as the App's role does. */
  const inHours = (values: Record<string, number | null>) =>
    app
      .insertInto("carryOvers")
      .values({
        id: carryOverId,
        workerId: "a-worker",
        typeId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        deficitCarries: false,
        unit: "hours",
        allowance: null,
        leftOver: null,
        deficit: null,
        protectedDays: null,
        allowanceMinutes: 11250,
        leftOverMinutes: 600,
        deficitMinutes: 0,
        protectedMinutes: 0,
        ...values,
      })
      .execute();

  it("holds a Carry-over in hours in its minutes columns", async () => {
    await inHours({});

    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["unit", "leftOverMinutes", "deficitMinutes", "deficit"])
        .execute(),
    ).toEqual([
      { unit: "hours", leftOverMinutes: 600, deficitMinutes: 0, deficit: null },
    ]);
  });

  // Minutes carried are checked against the cap in its Tier parts (ADR
  // 0088), no longer in the old columns.
  it("refuses a Carry-over in hours with an amount in days", async () => {
    await expect(inHours({ leftOver: 1 })).rejects.toThrow(
      /carry_overs_unit_amounts_check/,
    );
    await expect(inHours({ leftOverMinutes: null })).rejects.toThrow(
      /carry_overs_unit_amounts_check/,
    );
  });

  it("holds a Carry-over's Protected day part in hours in its minutes columns alone", async () => {
    await inHours({ leftOverMinutes: 900, protectedMinutes: 600 });
    const part = (values: Record<string, number | null>) =>
      app
        .insertInto("carryOverProtectedDays")
        .values({
          id: "01KH0000000000000000000PD1",
          carryOverId,
          protectorTypeId: typeId,
          passing: false,
          carriedFrom: "2026-01-01",
          unit: "hours",
          days: null,
          coveredMinutes: 2400,
          coveredInWeeksMinutes: 0,
          minutes: 600,
          ...values,
        })
        .execute();

    await expect(part({ covered: 5 })).rejects.toThrow(
      /carry_over_protected_days_unit_amounts_check/,
    );
    await expect(part({ coveredMinutes: null })).rejects.toThrow(
      /carry_over_protected_days_part_check/,
    );
    await part({});
  });

  it("holds an Adjustment to an Arrival in hours in minutes alone", async () => {
    const amount = (
      unit: string,
      amount: number | null,
      minutes: number | null,
    ) =>
      sql`insert into arrival_adjustments (id, arrival_id, type_id, unit, amount, amount_minutes, reason, made_by)
          values ('01KH0000000000000000000AA1', 'an-arrival', ${typeId}, ${unit}, ${amount}, ${minutes}, 'Why', ${author})`.execute(
        owner,
      );
    // Without its Arrival, the foreign key refuses it last: the unit check first.
    await expect(amount("hours", 1, null)).rejects.toThrow(
      /arrival_adjustments_unit_amount_check/,
    );
    await expect(amount("days", null, 60)).rejects.toThrow(
      /arrival_adjustments_unit_amount_check/,
    );
    await expect(amount("hours", null, 60)).rejects.toThrow(/fkey/);
  });
});

describe("a Policy's Full-time week and Pro-rate setting", () => {
  /** Sets the Default's Full-time week as the App's role does. */
  const setDefault = (days: number | null, minutes: number | null) =>
    sql`update policies set full_time_week_days = ${days}, full_time_week_minutes = ${minutes} where country is null`.execute(
      app,
    );

  it("takes days a week and hours a week together, or neither", async () => {
    await setDefault(5, 2250);
    await setDefault(7, 7 * 1440);
    await setDefault(null, null);

    await expect(setDefault(5, null)).rejects.toThrow(
      /policies_full_time_week_check/,
    );
    await expect(setDefault(null, 2250)).rejects.toThrow(
      /policies_full_time_week_check/,
    );
  });

  it("refuses days outside 1 to 7, or more minutes than its days hold", async () => {
    await expect(setDefault(0, 60)).rejects.toThrow(/check/);
    await expect(setDefault(8, 60)).rejects.toThrow(/check/);
    await expect(setDefault(2, 2 * 1440 + 1)).rejects.toThrow(
      /policies_full_time_week_check/,
    );
    await expect(setDefault(5, 0)).rejects.toThrow(
      /policies_full_time_week_check/,
    );
  });

  it("sets Pro-rate on the Default's Types that count, leaving the rest to inherit", async () => {
    const types = await owner
      .selectFrom("policyTypes")
      .innerJoin("policies", "policies.id", "policyTypes.policyId")
      .select(["policies.country", "policyTypes.counts", "policyTypes.proRate"])
      .execute();

    expect(types.length).toBeGreaterThan(0);
    for (const { country, counts, proRate } of types) {
      expect(proRate).toBe(country === null && counts ? true : null);
    }
  });
});

describe("a carry-over rule's Tiers", () => {
  const tiers = migrations["2026123200_add_carry_over_tiers"]!;
  const policyId = "01KH00000000000000000000P2";
  const daysId = "01KH00000000000000000000T4";
  const hoursId = "01KH00000000000000000000T5";
  const noneId = "01KH00000000000000000000T6";
  const notCountingId = "01KH00000000000000000000T7";
  const workerId = "a-tiered-worker";

  /** The Policy's Tiers, as they're stored. */
  const policyTiers = async () =>
    (
      await sql<Record<string, unknown>>`
        select type_id, tier, cap, cap_minutes, expiry_months
        from policy_type_tiers where policy_id = ${policyId}
        order by type_id, tier
      `.execute(owner)
    ).rows;

  /** The Worker's Carry-overs' Tier parts, as they're stored. */
  const tierParts = async () =>
    (
      await sql<Record<string, unknown>>`
        select carry_over_id, tier, cap, cap_minutes, expiry_months,
          to_char(use_by, 'YYYY-MM-DD') as use_by, unit, days, minutes,
          reminded_at is not null as reminded
        from carry_over_tier_parts
        order by carry_over_id, tier
      `.execute(owner)
    ).rows;

  /** A Carry-over as the server a deploy behind writes it, changed by `row`. */
  const carryOver = (id: string, row: Record<string, unknown>) =>
    ownerBeforeTiers
      .insertInto("carryOvers")
      .values({
        id,
        workerId,
        typeId: daysId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        cap: 5,
        expiryMonths: 3,
        deficitCarries: false,
        allowance: 25,
        leftOver: 7,
        days: 5,
        ...row,
      })
      .execute();

  // As before the expand, when the server a deploy behind wrote the rule
  // and the days carried in their old columns alone; the expand runs again
  // after each test, as a deploy would.
  beforeEach(async () => {
    await undoTiersContract();
    await tiers.down!(owner);
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await sql`delete from policy_types where policy_id = ${policyId}`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values(
        [daysId, hoursId, noneId, notCountingId].map((id, index) => ({
          id,
          name: `Tiered leave ${index}`,
          family: "leave" as const,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .insertInto("policies")
      .values({
        id: policyId,
        country: "ZM",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await sql`
      insert into policy_types (policy_id, type_id, approval, backdating,
        counts, unit, allowance, allowance_minutes, carry_over_cap,
        carry_over_cap_minutes, carry_over_expiry_months, carry_over_deficit)
      values
        (${policyId}, ${daysId}, true, 'none', true, null, 25, null, 5.5, null,
          3, true),
        (${policyId}, ${hoursId}, true, 'none', true, 'hours', null, 11250,
          null, 300, null, false),
        (${policyId}, ${noneId}, true, 'none', true, null, 25, null, null, null,
          null, false),
        (${policyId}, ${notCountingId}, true, 'none', false, null, null, null,
          null, null, null, false)
    `.execute(owner);
  });

  afterEach(async () => {
    const { rows } = await sql<{
      expanded: boolean;
    }>`select to_regclass('policy_type_tiers') is not null as expanded`.execute(
      owner,
    );
    if (!rows[0]!.expanded) await tiers.up(owner);
    // And the migrations after it, which the expand run again undid.
    const noLimit = await sql`
      select from information_schema.columns
      where table_name = 'policy_type_tiers' and column_name = 'no_limit'
    `.execute(owner);
    if (noLimit.rows.length === 0) {
      await migrations[
        "2026123201_let_carry_over_tiers_carry_without_limit"
      ]!.up(owner);
    }
    // Its carry sum, which the expand run again redefined.
    await migrations["2026123205_let_a_second_tier_carry_beside_the_first"]!.up(
      owner,
    );
    await redoTiersContract();
  });

  it("backfills every Type's rule as one Tier, its cap and expiry as they were", async () => {
    await tiers.up(owner);

    expect(await policyTiers()).toEqual([
      {
        typeId: daysId,
        tier: 1,
        cap: "5.5",
        capMinutes: null,
        expiryMonths: 3,
      },
      {
        typeId: hoursId,
        tier: 1,
        cap: null,
        capMinutes: 300,
        expiryMonths: null,
      },
      {
        typeId: noneId,
        tier: 1,
        cap: null,
        capMinutes: null,
        expiryMonths: null,
      },
    ]);
  });

  it("backfills every Carry-over's days carried as one Tier part, with its use-by date and reminded mark", async () => {
    await carryOver("01KH00000000000000000000C2", {
      remindedAt: sql`now()`,
      expiryMonths: 1,
      anchor: "2027-01-31",
      yearFirstDay: "2026-01-31",
      yearLastDay: "2027-01-30",
    });
    await carryOver("01KH00000000000000000000C3", {
      deficitCarries: true,
      leftOver: -2,
      days: -2,
    });
    await carryOver("01KH00000000000000000000C4", {
      typeId: hoursId,
      unit: "hours",
      cap: null,
      expiryMonths: null,
      allowance: null,
      leftOver: null,
      days: null,
      protectedDays: null,
      capMinutes: 300,
      allowanceMinutes: 11250,
      leftOverMinutes: 600,
      minutes: 300,
      protectedMinutes: 0,
    });

    await tiers.up(owner);

    expect(await tierParts()).toEqual([
      {
        carryOverId: "01KH00000000000000000000C2",
        tier: 1,
        cap: "5.0",
        capMinutes: null,
        expiryMonths: 1,
        // 31 January and a month, clamped to February's last day, less a day.
        useBy: "2027-02-27",
        unit: "days",
        days: "5.0",
        minutes: null,
        reminded: true,
      },
      {
        carryOverId: "01KH00000000000000000000C3",
        tier: 1,
        cap: "5.0",
        capMinutes: null,
        expiryMonths: 3,
        useBy: "2027-03-31",
        unit: "days",
        // A deficit fills no part.
        days: "0.0",
        minutes: null,
        reminded: false,
      },
      {
        carryOverId: "01KH00000000000000000000C4",
        tier: 1,
        cap: null,
        capMinutes: 300,
        expiryMonths: null,
        useBy: null,
        unit: "hours",
        days: null,
        minutes: 300,
        reminded: false,
      },
    ]);
  });

  it("keeps one Tier in step with the old columns the server a deploy behind writes", async () => {
    await tiers.up(owner);
    await sql`
      update policy_types set carry_over_cap = 8, carry_over_expiry_months = 6
      where policy_id = ${policyId} and type_id = ${noneId}
    `.execute(app);
    await sql`
      update policy_types set counts = false, allowance = null,
        carry_over_cap = null, carry_over_expiry_months = null,
        carry_over_deficit = false
      where policy_id = ${policyId} and type_id = ${daysId}
    `.execute(app);
    await carryOver("01KH00000000000000000000C5", {});
    await sql`
      update carry_overs set left_over = 4, days = 4, reminded_at = now()
      where id = '01KH00000000000000000000C5'
    `.execute(app);

    expect(await policyTiers()).toEqual([
      {
        typeId: hoursId,
        tier: 1,
        cap: null,
        capMinutes: 300,
        expiryMonths: null,
      },
      {
        typeId: noneId,
        tier: 1,
        cap: "8.0",
        capMinutes: null,
        expiryMonths: 6,
      },
    ]);
    expect(await tierParts()).toMatchObject([
      {
        carryOverId: "01KH00000000000000000000C5",
        tier: 1,
        days: "4.0",
        useBy: "2027-03-31",
        reminded: true,
      },
    ]);
  });

  it("refuses a Tier part over its cap, or Tier parts that aren't the days carried", async () => {
    await tiers.up(owner);
    await carryOver("01KH00000000000000000000C6", {});

    await expect(
      sql`update carry_over_tier_parts set days = 5.5 where carry_over_id = '01KH00000000000000000000C6'`.execute(
        app,
      ),
    ).rejects.toThrow(/carry_over_tier_parts_within_cap_check/);
    await expect(
      sql`update carry_over_tier_parts set days = 4 where carry_over_id = '01KH00000000000000000000C6'`.execute(
        app,
      ),
    ).rejects.toThrow(/carry_over_tier_parts_carry_sum_check/);
  });

  it("holds a Tier part's days within its cap as pro-rated, where it was worked out", async () => {
    await tiers.up(owner);
    await carryOver("01KH00000000000000000000C7", {});

    await expect(
      sql`update carry_over_tier_parts set pro_rated_cap = 4.5 where carry_over_id = '01KH00000000000000000000C7'`.execute(
        app,
      ),
    ).rejects.toThrow(/carry_over_tier_parts_within_cap_check/);
    await sql`update carry_over_tier_parts set pro_rated_cap = 5 where carry_over_id = '01KH00000000000000000000C7'`.execute(
      app,
    );
  });
});

describe("a Tier with no limit, lasting up to 60 months", () => {
  const policyId = "01KH00000000000000000000P3";
  const daysId = "01KH00000000000000000000T8";
  const hoursId = "01KH00000000000000000000T9";

  /** The Policy's Tiers, as they're stored. */
  const policyTiers = async () =>
    (
      await sql<Record<string, unknown>>`
        select type_id, cap, cap_minutes, no_limit, expiry_months
        from policy_type_tiers where policy_id = ${policyId}
        order by type_id
      `.execute(owner)
    ).rows;

  beforeEach(async () => {
    await undoTiersContract();
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await sql`delete from policy_types where policy_id = ${policyId}`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values(
        [daysId, hoursId].map((id, index) => ({
          id,
          name: `Boundless leave ${index}`,
          family: "leave" as const,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .insertInto("policies")
      .values({
        id: policyId,
        country: "NA",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  afterEach(redoTiersContract);

  it("is read from the most the old cap columns hold, which carries everything, for up to 60 months", async () => {
    // As the server a deploy behind writes it: the old columns alone.
    await sql`
      insert into policy_types (policy_id, type_id, approval, backdating,
        counts, unit, allowance, allowance_minutes, carry_over_cap,
        carry_over_cap_minutes, carry_over_expiry_months, carry_over_deficit)
      values
        (${policyId}, ${daysId}, true, 'none', true, null, 25, null, 999.5,
          null, 60, false),
        (${policyId}, ${hoursId}, true, 'none', true, 'hours', null, 11250,
          null, 2147483647, 18, false)
    `.execute(owner);

    expect(await policyTiers()).toEqual([
      {
        typeId: daysId,
        cap: null,
        capMinutes: null,
        noLimit: true,
        expiryMonths: 60,
      },
      {
        typeId: hoursId,
        cap: null,
        capMinutes: null,
        noLimit: true,
        expiryMonths: 18,
      },
    ]);
    await expect(
      sql`update policy_types set carry_over_expiry_months = 61
        where policy_id = ${policyId} and type_id = ${daysId}`.execute(owner),
    ).rejects.toThrow(/policy_types_carry_over_expiry_months_check/);
  });

  it("keeps a Carry-over's Tier part with no limit, holding everything carried until its use-by", async () => {
    await sql`
      insert into policy_types (policy_id, type_id, approval, backdating,
        counts, allowance, carry_over_cap, carry_over_expiry_months,
        carry_over_deficit)
      values (${policyId}, ${daysId}, true, 'none', true, 25, 999.5, 18, false)
    `.execute(owner);
    await ownerBeforeTiers
      .insertInto("carryOvers")
      .values({
        id: "01KH00000000000000000000C9",
        workerId: "a-boundless-worker",
        typeId: daysId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        cap: 999.5,
        expiryMonths: 18,
        deficitCarries: false,
        allowance: 25,
        leftOver: 15,
        days: 15,
      })
      .execute();

    expect(
      (
        await sql<Record<string, unknown>>`
          select cap, no_limit, expiry_months,
            to_char(use_by, 'YYYY-MM-DD') as use_by, days
          from carry_over_tier_parts
        `.execute(owner)
      ).rows,
    ).toEqual([
      {
        cap: null,
        noLimit: true,
        expiryMonths: 18,
        useBy: "2028-06-30",
        days: "15.0",
      },
    ]);
    await expect(
      sql`update carry_over_tier_parts set cap = 5
        where carry_over_id = '01KH00000000000000000000C9'`.execute(owner),
    ).rejects.toThrow(/carry_over_tier_parts_no_limit_check/);
  });
});

describe("days carried that pass through", () => {
  const passThrough = migrations["2026123203_let_carried_days_pass_through"]!;
  const annualId = "01KH00000000000000000000TA";
  const sicknessId = "01KH00000000000000000000TB";
  const workerId = "a-passing-worker";
  const into = (year: number) => `01KH000000000000000000C${year - 2020}PT`;

  /** The Worker's Carry-over into the Leave year starting in `year`. */
  const carryOverInto = (year: number) =>
    ownerBeforeTiers
      .insertInto("carryOvers")
      .values({
        id: into(year),
        workerId,
        typeId: annualId,
        yearFirstDay: `${year - 1}-01-01`,
        yearLastDay: `${year - 1}-12-31`,
        anchor: `${year}-01-01`,
        cap: 5,
        expiryMonths: 3,
        deficitCarries: false,
        allowance: 25,
        leftOver: 20,
        days: 0,
        protectedDays: 0,
      })
      .execute();

  /** A part as the server a deploy behind writes it: no year it came from. */
  const part = (
    id: string,
    year: number,
    { passing, useBy }: { passing: boolean; useBy: string },
  ) =>
    ownerBeforeTiers
      .insertInto("carryOverProtectedDays")
      .values({
        id,
        carryOverId: into(year),
        protectorTypeId: sicknessId,
        passing,
        expiryMonths: 18,
        useBy,
        ...(passing ? {} : { covered: "2", coveredInWeeks: "0" }),
        days: "2",
      })
      .execute();

  /** Each of the Worker's parts' year it came from, by id. */
  const carriedFrom = async () =>
    Object.fromEntries(
      (
        await sql<{ id: string; carriedFrom: string }>`
          select id, to_char(carried_from, 'YYYY-MM-DD') as carried_from
          from carry_over_protected_days order by id
        `.execute(owner)
      ).rows.map(({ id, carriedFrom }) => [id, carriedFrom]),
    );

  beforeEach(async () => {
    await undoTiersContract();
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values(
        [annualId, sicknessId].map((id, index) => ({
          id,
          name: `Passing leave ${index}`,
          family: "leave" as const,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .onConflict((oc) => oc.doNothing())
      .execute();
    for (const year of [2027, 2028, 2029]) await carryOverInto(year);
  });

  afterEach(async () => {
    const { rows } = await sql<{ expanded: boolean }>`
      select exists (
        select from information_schema.columns
        where table_name = 'carry_over_protected_days'
          and column_name = 'carried_from'
      ) as expanded
    `.execute(owner);
    if (!rows[0]!.expanded) await passThrough.up(owner);
    await redoTiersContract();
  });

  it("backfills the year each part's days came from: its own, or passing through, the year it was protected in", async () => {
    await passThrough.down!(owner);
    await part("01KH0000000000000000000PA1", 2027, {
      passing: false,
      useBy: "2028-06-30",
    });
    await part("01KH0000000000000000000PA2", 2028, {
      passing: true,
      useBy: "2028-06-30",
    });
    await part("01KH0000000000000000000PA3", 2028, {
      passing: false,
      useBy: "2029-06-30",
    });
    await passThrough.up(owner);

    expect(await carriedFrom()).toEqual({
      "01KH0000000000000000000PA1": "2026-01-01",
      "01KH0000000000000000000PA2": "2026-01-01",
      "01KH0000000000000000000PA3": "2027-01-01",
    });
  });

  it("fills the year of a part the server a deploy behind writes", async () => {
    await part("01KH0000000000000000000PA1", 2027, {
      passing: false,
      useBy: "2028-06-30",
    });
    await part("01KH0000000000000000000PA2", 2028, {
      passing: true,
      useBy: "2028-06-30",
    });
    await part("01KH0000000000000000000PA3", 2029, {
      passing: false,
      useBy: "2030-06-30",
    });

    expect(await carriedFrom()).toEqual({
      "01KH0000000000000000000PA1": "2026-01-01",
      "01KH0000000000000000000PA2": "2026-01-01",
      "01KH0000000000000000000PA3": "2028-01-01",
    });
  });

  it("holds days carried passing through with no protecting Type, one from each year, but nothing newly protected without one", async () => {
    const ordinary = (id: string, carriedFrom: string, passing = true) =>
      appBeforeTiers
        .insertInto("carryOverProtectedDays")
        .values({
          id,
          carryOverId: into(2029),
          protectorTypeId: null,
          passing,
          carriedFrom,
          expiryMonths: 24,
          useBy: "2029-12-31",
          days: "3",
        })
        .execute();

    await ordinary("01KH0000000000000000000PA4", "2026-01-01");
    await ordinary("01KH0000000000000000000PA5", "2027-01-01");
    await expect(
      ordinary("01KH0000000000000000000PA6", "2027-01-01"),
    ).rejects.toThrow(/carry_over_protected_days_part_key/);
    await expect(
      ordinary("01KH0000000000000000000PA7", "2028-01-01", false),
    ).rejects.toThrow(/carry_over_protected_days_(protector|part)_check/);
  });
});

describe("a second Tier's part beside the first's", () => {
  const secondTier =
    migrations["2026123205_let_a_second_tier_carry_beside_the_first"]!;
  const typeId = "01KH00000000000000000000T2";
  const id = "01KH00000000000000000000C2";

  /**
   * A Carry-over as this server writes one with two Tiers, in a
   * transaction, so its deferred carry sum is checked: its own columns
   * Tier 1's, 4 days of the 7 left, as the server a deploy behind reads
   * them, and a part for each Tier, the second's `second` days, up to 10.
   */
  const written = (first: number, second: number) =>
    appBeforeTiers.transaction().execute(async (trx) => {
      await trx
        .insertInto("carryOvers")
        .values({
          id,
          workerId: "a-two-tier-worker",
          typeId,
          yearFirstDay: "2026-01-01",
          yearLastDay: "2026-12-31",
          anchor: "2027-01-01",
          cap: 4,
          expiryMonths: 6,
          deficitCarries: false,
          allowance: 25,
          leftOver: 7,
          days: 4,
        })
        .execute();
      await trx
        .insertInto("carryOverTierParts")
        .values([
          {
            carryOverId: id,
            tier: 1,
            cap: "4",
            expiryMonths: 6,
            useBy: "2027-06-30",
            days: String(first),
          },
          {
            carryOverId: id,
            tier: 2,
            cap: "10",
            expiryMonths: 60,
            useBy: "2031-12-31",
            days: String(second),
          },
        ])
        .onConflict((oc) =>
          oc.columns(["carryOverId", "tier"]).doUpdateSet((eb) => ({
            days: eb.ref("excluded.days"),
          })),
        )
        .execute();
    });

  beforeEach(async () => {
    await undoTiersContract();
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Two-tier leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  afterEach(async () => {
    await secondTier.up(owner);
    await redoTiersContract();
  });

  it("checks the carry sum against the first Tier's part alone, the old columns holding Tier 1", async () => {
    await written(4, 2);

    const { rows } = await sql<{ tier: number; days: string }>`
      select tier, days from carry_over_tier_parts order by tier
    `.execute(owner);
    expect(rows).toEqual([
      { tier: 1, days: "4.0" },
      { tier: 2, days: "2.0" },
    ]);
  });

  it("refuses a first Tier's part that doesn't hold the Carry-over's days", async () => {
    await expect(written(3, 2)).rejects.toThrow(
      /carry_over_tier_parts_carry_sum_check/,
    );
  });

  it("refuses Tier parts that together hold more than was left", async () => {
    // 4 and 4 of the 7 left.
    await expect(written(4, 4)).rejects.toThrow(
      /carry_over_tier_parts_carry_sum_check/,
    );
  });

  it("checks every part again when it's undone", async () => {
    await secondTier.down!(owner);

    await expect(written(4, 2)).rejects.toThrow(
      /carry_over_tier_parts_carry_sum_check/,
    );
  });
});

describe("the Tier migrations run in one transaction", () => {
  it("backfills Carry-overs' Tier parts and goes on altering their table, as the migrator runs them", async () => {
    const tiers = migrations["2026123200_add_carry_over_tiers"]!;
    const noLimit =
      migrations["2026123201_let_carry_over_tiers_carry_without_limit"]!;
    const typeId = "01KH00000000000000000000TC";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Transacted leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await undoTiersContract();
    // Nothing the expiries and caps before them couldn't hold.
    await sql`delete from policy_types
      where carry_over_expiry_months > 11 or carry_over_cap = 999.5
        or carry_over_cap_minutes = 2147483647`.execute(owner);
    await sql`truncate policy_type_tiers`.execute(owner);
    await noLimit.down!(owner);
    await tiers.down!(owner);
    await ownerBeforeTiers
      .insertInto("carryOvers")
      .values({
        id: "01KH00000000000000000000CT",
        workerId: "a-transacted-worker",
        typeId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        cap: 5,
        expiryMonths: 3,
        deficitCarries: false,
        allowance: 25,
        leftOver: 7,
        days: 5,
      })
      .execute();

    await owner.transaction().execute(async (trx) => {
      await tiers.up(trx);
      await noLimit.up(trx);
      await migrations[
        "2026123205_let_a_second_tier_carry_beside_the_first"
      ]!.up(trx);
      for (const { migration } of [...tiersContract].reverse()) {
        await migration.up(trx);
      }
    });

    const { rows } = await sql<{ days: string }>`
      select days from carry_over_tier_parts
    `.execute(owner);
    expect(rows).toEqual([{ days: "5.0" }]);
  });
});

describe("an extension of a part of a Carry-over's use-by date", () => {
  const extensions = migrations["2026123206_create_carry_over_extensions"]!;
  const carryOverId = "01KH00000000000000000000EX";

  beforeEach(async () => {
    await extensions.down!(owner);
    await extensions.up(owner);
    const typeId = "01KH00000000000000000000TE";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Extended leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .deleteFrom("carryOvers")
      .where("id", "=", carryOverId)
      .execute();
    await owner
      .insertInto("carryOvers")
      .values({
        id: carryOverId,
        workerId: "an-extended-worker",
        typeId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        deficitCarries: false,
        allowance: 25,
        leftOver: 7,
        deficit: 0,
      })
      .execute();
  });

  /** An extension of the Carry-over, as `values` say. */
  const extension = (values: { tier?: TierNumber; partId?: string }) => ({
    id: "01KH0000000000000000000EX1",
    carryOverId,
    extensionDays: 56,
    reason: "Karenz",
    madeBy: SYSTEM,
    ...values,
  });

  it("is of a Tier's part or another part, never both or neither", async () => {
    await expect(
      owner.insertInto("carryOverExtensions").values(extension({})).execute(),
    ).rejects.toThrow(/carry_over_extensions_part_check/);
    await owner
      .insertInto("carryOverExtensions")
      .values(extension({ tier: 1 }))
      .execute();
  });

  it("only ever extends", async () => {
    await expect(
      owner
        .insertInto("carryOverExtensions")
        .values({ ...extension({ tier: 1 }), extensionDays: -7 })
        .execute(),
    ).rejects.toThrow(/carry_over_extensions_extension_days_check/);
  });

  it("is never changed, and goes with its Carry-over", async () => {
    await owner
      .insertInto("carryOverExtensions")
      .values(extension({ tier: 1 }))
      .execute();

    await expect(
      owner
        .updateTable("carryOverExtensions")
        .set({ extensionDays: 7 })
        .execute(),
    ).rejects.toThrow(/never changed/);
    await owner
      .deleteFrom("carryOvers")
      .where("id", "=", carryOverId)
      .execute();
    expect(
      await owner.selectFrom("carryOverExtensions").selectAll().execute(),
    ).toEqual([]);
  });
});

describe("a Carry-over's deficit, in its own column", () => {
  const deficit = migrations["2026123207_add_carry_overs_deficit"]!;
  const typeId = "01KH00000000000000000000TD";
  const workerId = "an-overdrawn-worker";
  const id = "01KH00000000000000000000CD";

  /** A Carry-over in days as the server a deploy behind writes it, changed by `row`. */
  const writtenBefore = (row: Record<string, unknown>) =>
    ownerBeforeTiers
      .insertInto("carryOvers")
      .values({
        id,
        workerId,
        typeId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        cap: 5,
        expiryMonths: 3,
        deficitCarries: true,
        allowance: 25,
        leftOver: 7,
        days: 5,
        ...row,
      })
      .execute();

  /** The Carry-over's days and deficit, as they're stored. */
  const stored = async () =>
    (
      await sql<Record<string, unknown>>`
        select days, minutes, deficit, deficit_minutes from carry_overs
        where id = ${id}
      `.execute(owner)
    ).rows[0];

  // As before the contract, which no longer follows the days; it runs
  // again after each test, as a deploy would.
  beforeEach(async () => {
    await undoTiersContract();
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Overdrawn leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  afterEach(redoTiersContract);

  it("backfills each Carry-over's deficit from its days carried, nothing unless one carried", async () => {
    await deficit.down!(owner);
    try {
      await writtenBefore({ leftOver: -2, days: -2 });
      await writtenBefore({ id: `${id.slice(0, -1)}E`, workerId: "another" });
      await writtenBefore({
        id: `${id.slice(0, -1)}F`,
        workerId: "a-third",
        unit: "hours",
        cap: null,
        allowance: null,
        leftOver: null,
        days: null,
        protectedDays: null,
        capMinutes: 300,
        allowanceMinutes: 11250,
        leftOverMinutes: -450,
        minutes: -450,
        protectedMinutes: 0,
      });
    } finally {
      await deficit.up(owner);
    }

    const { rows } = await sql<Record<string, unknown>>`
      select id, deficit, deficit_minutes from carry_overs order by id
    `.execute(owner);
    expect(rows).toEqual([
      { id, deficit: "-2.0", deficitMinutes: null },
      { id: `${id.slice(0, -1)}E`, deficit: "0.0", deficitMinutes: null },
      { id: `${id.slice(0, -1)}F`, deficit: null, deficitMinutes: -450 },
    ]);
  });

  it("keeps the deficit in step with the days the server a deploy behind writes", async () => {
    await writtenBefore({});
    expect(await stored()).toMatchObject({ days: "5.0", deficit: "0.0" });

    await sql`update carry_overs set left_over = -1.5, days = -1.5
      where id = ${id}`.execute(app);
    expect(await stored()).toMatchObject({ deficit: "-1.5" });

    await sql`update carry_overs set unit = 'hours', allowance = null,
        left_over = null, days = null, protected_days = null, cap = null,
        cap_minutes = 300, allowance_minutes = 11250, left_over_minutes = 60,
        minutes = 60, protected_minutes = 0
      where id = ${id}`.execute(app);
    expect(await stored()).toMatchObject({
      deficit: null,
      deficitMinutes: 0,
    });
  });

  it("refuses a deficit that isn't all that was left, or that doesn't carry", async () => {
    await expect(
      writtenBefore({ leftOver: -2, days: -2, deficit: -1 }),
    ).rejects.toThrow(/carry_overs_deficit_carries_check/);
    await expect(
      writtenBefore({ leftOver: 7, days: 5, deficit: -1 }),
    ).rejects.toThrow(/carry_overs_deficit_carries_check/);
    await expect(
      writtenBefore({
        deficitCarries: false,
        leftOver: -2,
        days: 0,
        deficit: -2,
      }),
    ).rejects.toThrow(/carry_overs_deficit_carries_check/);
    await expect(
      writtenBefore({
        leftOver: -2,
        days: -2,
        deficit: -2,
        deficitMinutes: -2,
      }),
    ).rejects.toThrow(/carry_overs_deficit_carries_check/);
    await writtenBefore({ leftOver: -2, days: -2, deficit: -2 });
  });
});

describe("the old carry-over columns, no longer written", () => {
  const stopWriting =
    migrations["2026123210_stop_writing_old_carry_over_columns"]!;
  const policyId = "01KH00000000000000000000P4";
  const typeId = "01KH00000000000000000000TF";
  const hoursId = "01KH00000000000000000000TG";
  const workerId = "a-contracted-worker";
  const id = "01KH00000000000000000000CS";

  /** A Carry-over in days as the server a deploy behind writes it, changed by `row`. */
  const writtenBefore = (row: Record<string, unknown>) =>
    ownerBeforeTiers
      .insertInto("carryOvers")
      .values({
        id,
        workerId,
        typeId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        cap: 5,
        expiryMonths: 3,
        deficitCarries: true,
        allowance: 25,
        leftOver: 7,
        days: 5,
        ...row,
      })
      .execute();

  /** A Carry-over in days as this server writes it: no old columns. */
  const written = (row: Record<string, unknown>) =>
    owner.transaction().execute(async (trx) => {
      await trx
        .insertInto("carryOvers")
        .values({
          id,
          workerId,
          typeId,
          yearFirstDay: "2026-01-01",
          yearLastDay: "2026-12-31",
          anchor: "2027-01-01",
          deficitCarries: true,
          allowance: 25,
          leftOver: 7,
          deficit: 0,
          ...row,
        })
        .execute();
      await trx
        .insertInto("carryOverTierParts")
        .values({
          carryOverId: id,
          tier: 1,
          cap: "5",
          expiryMonths: 3,
          useBy: "2027-03-31",
          days: "5",
        })
        .execute();
    });

  /** The Carry-over's deficit and old columns, as they're stored. */
  const stored = async () =>
    (
      await sql<Record<string, unknown>>`
        select cap, expiry_months, days, minutes, deficit, deficit_minutes,
          reminded_at is not null as reminded
        from carry_overs where id = ${id}
      `.execute(owner)
    ).rows[0];

  // As before the contract's last step dropped the old columns.
  beforeEach(async () => {
    await redoTiersContract();
    await undoTiersContract("2026123211_drop_old_carry_over_columns");
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await sql`delete from policy_types where policy_id = ${policyId}`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values(
        [typeId, hoursId].map((id, index) => ({
          id,
          name: `Contracted leave ${index}`,
          family: "leave" as const,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .insertInto("policies")
      .values({
        id: policyId,
        country: "BW",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  afterEach(redoTiersContract);

  it("leaves the days as they were, and the deficit as written, where it writes the deficit alone", async () => {
    await writtenBefore({ leftOver: -1.5, days: -1.5 });

    await sql`update carry_overs set left_over = -3, deficit = -3
      where id = ${id}`.execute(app);
    expect(await stored()).toMatchObject({ days: "-1.5", deficit: "-3.0" });
  });

  it("takes a Carry-over with its old columns empty, and fixed again with them left as they were", async () => {
    await written({});
    expect(await stored()).toEqual({
      cap: null,
      expiryMonths: null,
      days: null,
      minutes: null,
      deficit: "0.0",
      deficitMinutes: null,
      reminded: false,
    });
    // Its Tier part no longer follows the old columns, nor is checked
    // against them.
    await sql`update carry_overs set cap = 5, expiry_months = 3, days = 5
      where id = ${id}`.execute(owner);
    await owner.transaction().execute(async (trx) => {
      await sql`update carry_overs set left_over = 2 where id = ${id}`.execute(
        trx,
      );
      await sql`update carry_over_tier_parts set days = 2
        where carry_over_id = ${id}`.execute(trx);
    });

    const { rows } = await sql<{ days: string }>`
      select days from carry_over_tier_parts where carry_over_id = ${id}
    `.execute(owner);
    expect(rows).toEqual([{ days: "2.0" }]);
  });

  it("still refuses a second Tier's part that, with the first's, holds more than was left", async () => {
    await written({});
    const second = (days: string) =>
      app
        .insertInto("carryOverTierParts")
        .values({
          carryOverId: id,
          tier: 2,
          cap: "10",
          expiryMonths: 60,
          useBy: "2031-12-31",
          days,
        })
        .onConflict((oc) =>
          oc.columns(["carryOverId", "tier"]).doUpdateSet({ days }),
        )
        .execute();

    // 5 and 3 of the 7 left.
    await expect(second("3")).rejects.toThrow(
      /carry_over_tier_parts_carry_sum_check/,
    );
    await second("2");
  });

  it("takes a Type whose old carry-over columns are left as they were when it stops counting, or counts in hours", async () => {
    await sql`
      insert into policy_types (policy_id, type_id, approval, backdating,
        counts, allowance, carry_over_cap, carry_over_expiry_months,
        carry_over_deficit)
      values (${policyId}, ${typeId}, true, 'none', true, 25, 5, 3, false)
    `.execute(owner);

    await sql`update policy_types set unit = 'hours', allowance = null,
      allowance_minutes = 11250
      where policy_id = ${policyId} and type_id = ${typeId}`.execute(app);
    await sql`update policy_types set counts = false, unit = null,
      allowance_minutes = null
      where policy_id = ${policyId} and type_id = ${typeId}`.execute(app);
    await expect(
      sql`update policy_types set carry_over_deficit = true
        where policy_id = ${policyId} and type_id = ${typeId}`.execute(app),
    ).rejects.toThrow(/policy_types_carry_over_check/);
  });

  it("writes the old columns back from the Tiers when it's undone", async () => {
    await sql`
      insert into policy_types (policy_id, type_id, approval, backdating,
        counts, allowance, carry_over_deficit)
      values (${policyId}, ${typeId}, true, 'none', true, 25, false)
    `.execute(owner);
    await sql`
      update policy_type_tiers set no_limit = true, expiry_months = 18
      where policy_id = ${policyId} and type_id = ${typeId} and tier = 1
    `.execute(owner);
    await written({});
    await sql`update carry_over_tier_parts set reminded_at = now()
      where carry_over_id = ${id}`.execute(owner);

    await stopWriting.down!(owner);

    expect(
      (
        await sql<Record<string, unknown>>`
          select carry_over_cap, carry_over_expiry_months from policy_types
          where policy_id = ${policyId} and type_id = ${typeId}
        `.execute(owner)
      ).rows,
    ).toEqual([{ carryOverCap: "999.5", carryOverExpiryMonths: 18 }]);
    expect(
      (
        await sql<Record<string, unknown>>`
          select cap, expiry_months, days, reminded_at is not null as reminded
          from carry_overs where id = ${id}
        `.execute(owner)
      ).rows,
    ).toEqual([{ cap: "5.0", expiryMonths: 3, days: "5.0", reminded: true }]);
  });
});

describe("the old carry-over columns, dropped", () => {
  const drop = migrations["2026123211_drop_old_carry_over_columns"]!;
  const policyId = "01KH00000000000000000000P5";
  const typeId = "01KH00000000000000000000TH";
  const protectorId = "01KH00000000000000000000TJ";
  const id = "01KH00000000000000000000CD";

  /** The old columns still there, by table. */
  const oldColumns = async () =>
    (
      await sql<{ table: string; column: string }>`
        select table_name as table, column_name as column
        from information_schema.columns
        where (table_name = 'carry_overs' and column_name in ('cap',
            'cap_minutes', 'expiry_months', 'days', 'minutes', 'reminded_at'))
          or (table_name = 'policy_types' and column_name in
            ('carry_over_cap', 'carry_over_cap_minutes',
              'carry_over_expiry_months'))
        order by table_name, column_name
      `.execute(owner)
    ).rows;

  /** A Type's Tiers, as they're stored. */
  const tiers = async () =>
    (
      await sql<Record<string, unknown>>`
        select tier, cap, no_limit, expiry_months from policy_type_tiers
        where policy_id = ${policyId} and type_id = ${typeId} order by tier
      `.execute(owner)
    ).rows;

  /** A part as the server before Carry-over Tiers wrote one: no year. */
  const partWithoutYear = (partId: string) =>
    sql`
      insert into carry_over_protected_days (id, carry_over_id,
        protector_type_id, passing, expiry_months, use_by, covered,
        covered_in_weeks, days)
      values (${partId}, ${id}, ${protectorId}, false, 24, '2028-12-31', 2,
        0, 2)
    `.execute(owner);

  beforeEach(async () => {
    await undoTiersContract("2026123211_drop_old_carry_over_columns");
    await sql`truncate carry_over_protected_days, carry_overs cascade`.execute(
      owner,
    );
    await sql`delete from policy_types where policy_id = ${policyId}`.execute(
      owner,
    );
    await owner
      .insertInto("types")
      .values(
        [typeId, protectorId].map((id, index) => ({
          id,
          name: `Dropped leave ${index}`,
          family: "leave" as const,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner
      .insertInto("policies")
      .values({
        id: policyId,
        country: "LS",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    // A Type and a Carry-over as the step before writes them: Tiers and
    // Tier parts, a deficit, a part with its year, the old columns empty.
    await sql`
      insert into policy_types (policy_id, type_id, approval, backdating,
        counts, allowance, carry_over_deficit)
      values (${policyId}, ${typeId}, true, 'none', true, 25, true)
    `.execute(owner);
    await sql`
      update policy_type_tiers set cap = 5, expiry_months = 6
      where policy_id = ${policyId} and type_id = ${typeId}
    `.execute(owner);
    await sql`
      insert into policy_type_tiers (policy_id, type_id, tier, no_limit,
        expiry_months)
      values (${policyId}, ${typeId}, 2, true, 60)
    `.execute(owner);
    await owner.transaction().execute(async (trx) => {
      await trx
        .insertInto("carryOvers")
        .values({
          id,
          workerId: "a-dropped-worker",
          typeId,
          yearFirstDay: "2026-01-01",
          yearLastDay: "2026-12-31",
          anchor: "2027-01-01",
          deficitCarries: true,
          allowance: 25,
          leftOver: 9,
          deficit: 0,
          protectedDays: 2,
        })
        .execute();
      await trx
        .insertInto("carryOverTierParts")
        .values([
          {
            carryOverId: id,
            tier: 1,
            cap: "5",
            expiryMonths: 6,
            useBy: "2027-06-30",
            days: "5",
          },
          {
            carryOverId: id,
            tier: 2,
            noLimit: true,
            expiryMonths: 60,
            useBy: "2031-12-31",
            days: "2",
          },
        ])
        .execute();
      await trx
        .insertInto("carryOverProtectedDays")
        .values({
          id: "01KH0000000000000000000PD5",
          carryOverId: id,
          protectorTypeId: protectorId,
          passing: false,
          carriedFrom: "2026-01-01",
          expiryMonths: 12,
          useBy: "2027-12-31",
          covered: "2",
          coveredInWeeks: "0",
          days: "2",
        })
        .execute();
    });
  });

  afterEach(redoTiersContract);

  it("drops the old columns, keeping the rule in its Tiers and the days carried in their parts", async () => {
    await drop.up(owner);

    expect(await oldColumns()).toEqual([]);
    expect(await tiers()).toEqual([
      { tier: 1, cap: "5.0", noLimit: false, expiryMonths: 6 },
      { tier: 2, cap: null, noLimit: true, expiryMonths: 60 },
    ]);
    expect(
      (
        await sql<Record<string, unknown>>`
          select tier, days from carry_over_tier_parts
          where carry_over_id = ${id} order by tier
        `.execute(owner)
      ).rows,
    ).toEqual([
      { tier: 1, days: "5.0" },
      { tier: 2, days: "2.0" },
    ]);
    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["leftOver", "deficit", "protectedDays"])
        .execute(),
    ).toEqual([{ leftOver: "9.0", deficit: "0.0", protectedDays: "2.0" }]);
  });

  it("no longer follows the old columns: a Type's Tiers are written whole, and a deficit as itself", async () => {
    await drop.up(owner);

    await sql`
      update policy_types set approval = false
      where policy_id = ${policyId} and type_id = ${typeId}
    `.execute(app);
    expect(await tiers()).toHaveLength(2);
    await sql`
      update carry_overs set left_over = -1, deficit = -1 where id = ${id}
    `.execute(app);
    expect(
      await owner.selectFrom("carryOvers").select("deficit").execute(),
    ).toEqual([{ deficit: "-1.0" }]);
    await expect(
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating,
          counts, allowance, carry_over_cap)
        values (${policyId}, ${protectorId}, true, 'none', true, 25, 5)
      `.execute(owner),
    ).rejects.toThrow(/carry_over_cap/);
  });

  it("still holds a second Tier's part, with the first's and the Protected days, within what was left", async () => {
    await drop.up(owner);

    // 5, 3 and 2 of the 9 left.
    await expect(
      sql`update carry_over_tier_parts set days = 3
        where carry_over_id = ${id} and tier = 2`.execute(app),
    ).rejects.toThrow(/carry_over_tier_parts_carry_sum_check/);
    await sql`update carry_over_tier_parts set days = 1
      where carry_over_id = ${id} and tier = 2`.execute(app);
  });

  it("requires the year every part's days came from, no longer filling it", async () => {
    await partWithoutYear("01KH0000000000000000000PD6");
    await sql`delete from carry_over_protected_days
      where id = '01KH0000000000000000000PD6'`.execute(owner);

    await drop.up(owner);

    await expect(partWithoutYear("01KH0000000000000000000PD7")).rejects.toThrow(
      /carried_from/,
    );
  });

  it("puts the old columns back empty when it's undone, Tier 1 following them again", async () => {
    await drop.up(owner);

    await drop.down!(owner);

    expect(await oldColumns()).toHaveLength(9);
    expect(
      (
        await sql<Record<string, unknown>>`
          select cap, expiry_months, days, reminded_at from carry_overs
        `.execute(owner)
      ).rows,
    ).toEqual([
      { cap: null, expiryMonths: null, days: null, remindedAt: null },
    ]);
    await sql`
      update policy_types set carry_over_cap = 3, carry_over_expiry_months = 2
      where policy_id = ${policyId} and type_id = ${typeId}
    `.execute(owner);
    expect(await tiers()).toMatchObject([
      { tier: 1, cap: "3.0", expiryMonths: 2 },
      { tier: 2 },
    ]);
  });
});

describe("the day each day of Time off was given", () => {
  const given = migrations["2026123290_create_time_off_given"]!;
  const typeId = "01KH00000000000000000000T9";

  // As before it, when the server a deploy behind wrote Time off; it runs
  // again after each test, as a deploy would.
  beforeEach(async () => {
    await given.down!(owner);
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Annual leave, given",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  afterEach(async () => {
    await sql`drop table if exists time_off_given`.execute(owner);
    await given.up(owner);
  });

  it("gives every day of Time off from before it on the UTC date of its created_at, Open Absence's to come included", async () => {
    const piece = (id: string, createdAt: string, lastDay: string | null) =>
      owner
        .insertInto("timeOff")
        .values({
          id,
          workerId: `given-${id}`,
          typeId,
          state: "recorded",
          firstDay: "2026-06-15",
          lastDay,
          createdAt: new Date(createdAt),
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })
        .execute();
    // Late on 10 March in New York, 11 March in UTC.
    await piece(
      "01KH00000000000000000000G1",
      "2026-03-10T23:30:00-05:00",
      "2026-06-19",
    );
    await piece("01KH00000000000000000000G2", "2026-06-15T08:00:00Z", null);

    await given.up(owner);

    expect(
      await owner
        .selectFrom("timeOffGiven")
        .select(["timeOffId", "firstDay", "lastDay", "givenOn"])
        .where("timeOffId", "in", [
          "01KH00000000000000000000G1",
          "01KH00000000000000000000G2",
        ])
        .orderBy("timeOffId")
        .execute(),
    ).toEqual([
      {
        timeOffId: "01KH00000000000000000000G1",
        firstDay: "2026-06-15",
        lastDay: "2026-06-19",
        givenOn: "2026-03-11",
      },
      {
        timeOffId: "01KH00000000000000000000G2",
        firstDay: "2026-06-15",
        lastDay: null,
        givenOn: "2026-06-15",
      },
    ]);
  });

  it("lets the app role remove the runs a change gives back", async () => {
    await given.up(owner);
    const { rows } = await sql<{ deletes: boolean }>`
      select has_table_privilege('time_app', 'time_off_given', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ deletes: true }]);
  });
});

describe("Steps, in Policies and Carry-overs", () => {
  const policySteps = migrations["2026123510_create_policy_type_steps"]!;
  const carryOverSteps = migrations["2026123520_create_carry_over_steps"]!;
  const typeId = "01KH00000000000000000000ST";
  const carryOverId = "01KH00000000000000000000SC";

  /** A Carry-over as the server a deploy behind writes it. */
  const carryOver = {
    id: carryOverId,
    workerId: "a-stepped-worker",
    typeId,
    yearFirstDay: "2026-01-01",
    yearLastDay: "2026-12-31",
    anchor: "2027-01-01",
    deficitCarries: false,
    allowance: 25,
    leftOver: 7,
    deficit: 0,
  };

  beforeEach(async () => {
    await sql`truncate carry_overs cascade`.execute(owner);
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Stepped leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  it("leaves a Type and a Carry-over from before it with none, and lets the server a deploy behind go on writing both", async () => {
    await carryOverSteps.down!(owner);
    await policySteps.down!(owner);
    const { id: policyId } = await owner
      .selectFrom("policies")
      .select("id")
      .where("country", "is", null)
      .executeTakeFirstOrThrow();
    const older = {
      policyId,
      typeId,
      approval: true,
      backdating: "none",
      counts: true,
      allowance: 25,
    } as const;
    await owner.insertInto("policyTypes").values(older).execute();
    await owner.insertInto("carryOvers").values(carryOver).execute();

    await policySteps.up(owner);
    await carryOverSteps.up(owner);

    const read = async () => ({
      type: await app
        .selectFrom("policyTypes")
        .select(["allowance", "stepsCountFrom"])
        .where("typeId", "=", typeId)
        .executeTakeFirst(),
      carryOver: await app
        .selectFrom("carryOvers")
        .select(["allowance", "ownAllowance", "stepsCountFrom"])
        .where("id", "=", carryOverId)
        .executeTakeFirst(),
    });
    expect(await read()).toEqual({
      type: { allowance: "25.0", stepsCountFrom: null },
      carryOver: {
        allowance: "25.0",
        ownAllowance: null,
        stepsCountFrom: null,
      },
    });

    await owner.deleteFrom("carryOvers").execute();
    await app
      .insertInto("policyTypes")
      .values(older)
      .onConflict((oc) =>
        oc.columns(["policyId", "typeId"]).doUpdateSet({ allowance: 24 }),
      )
      .execute();
    await app.insertInto("carryOvers").values(carryOver).execute();
    expect(await read()).toEqual({
      type: { allowance: "24.0", stepsCountFrom: null },
      carryOver: {
        allowance: "25.0",
        ownAllowance: null,
        stepsCountFrom: null,
      },
    });
  });

  it("holds a Carry-over's own Allowance only with Steps, in its unit, and its Steps go with it", async () => {
    await expect(
      app
        .insertInto("carryOvers")
        .values({ ...carryOver, stepsCountFrom: "next" })
        .execute(),
    ).rejects.toThrow(/carry_overs_steps_check/);
    await expect(
      app
        .insertInto("carryOvers")
        .values({ ...carryOver, ownAllowance: 25 })
        .execute(),
    ).rejects.toThrow(/carry_overs_steps_check/);

    await app
      .insertInto("carryOvers")
      .values({ ...carryOver, stepsCountFrom: "next", ownAllowance: 24 })
      .execute();
    await app
      .insertInto("carryOverSteps")
      .values({ carryOverId, months: 12, allowance: 25 })
      .execute();
    await owner.deleteFrom("carryOvers").execute();
    expect(
      await owner.selectFrom("carryOverSteps").selectAll().execute(),
    ).toEqual([]);
  });
});

describe("What a cut-down Leave year was cut from, on its Carry-over", () => {
  const cutFrom = migrations["2026123540_add_carry_overs_cut_from"]!;
  const carryOver = {
    id: "01KH00000000000000000000CD",
    workerId: "a-moved-worker",
    typeId: "01KH00000000000000000000CT",
    yearFirstDay: "2027-01-01",
    yearLastDay: "2027-02-28",
    anchor: "2027-03-01",
    deficitCarries: true,
    allowance: 25,
    leftOver: 4.5,
    deficit: 0,
  };
  const inserts = (row: {
    cutFromFirstDay?: string;
    cutFromLastDay?: string;
  }) =>
    app
      .insertInto("carryOvers")
      .values({ ...carryOver, ...row })
      .execute();

  beforeEach(async () => {
    await sql`truncate carry_overs cascade`.execute(owner);
    await owner
      .insertInto("types")
      .values({
        id: carryOver.typeId,
        name: "Leave for a cut-down year",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  });

  it("is null in one the server a deploy behind writes, before and after it", async () => {
    await cutFrom.down!(owner);
    await inserts({});
    await cutFrom.up(owner);
    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["cutFromFirstDay", "cutFromLastDay"])
        .execute(),
    ).toEqual([{ cutFromFirstDay: null, cutFromLastDay: null }]);
    await owner.deleteFrom("carryOvers").execute();
    await inserts({});
    await owner.deleteFrom("carryOvers").execute();
  });

  it("is twelve months that hold the year and start before it, or nothing", async () => {
    for (const row of [
      { cutFromFirstDay: "2026-03-01" },
      { cutFromLastDay: "2027-02-28" },
      { cutFromFirstDay: "2027-01-01", cutFromLastDay: "2027-12-31" },
      { cutFromFirstDay: "2026-03-01", cutFromLastDay: "2027-02-27" },
    ]) {
      await expect(inserts(row)).rejects.toThrow(/carry_overs_cut_from_check/);
    }
    await inserts({
      cutFromFirstDay: "2026-03-01",
      cutFromLastDay: "2027-02-28",
    });
    await owner.deleteFrom("carryOvers").execute();
  });
});

describe("Leave years by the Start date, stored", () => {
  const fromStartDate =
    migrations["2026123550_add_leave_years_from_start_date"]!;
  const redrawn = migrations["2026123560_let_closed_years_be_redrawn"]!;

  it("leave the Default Policy the day and month the server a deploy behind reads", async () => {
    const set = (months: number) =>
      sql`update policies set leave_year_months_after_start = ${months}
        where country is null`.execute(app);
    await expect(set(12)).rejects.toThrow(/check constraint/);
    await set(6);
    await expect(
      sql`update policies set leave_year_day = null, leave_year_month = null
        where country is null`.execute(app),
    ).rejects.toThrow(/check constraint/);
    await fromStartDate.down!(owner);
    await fromStartDate.up(owner);
    const { rows } = await sql`
      select leave_year_day as day, leave_year_month as month,
        leave_year_months_after_start as months
      from policies where country is null
    `.execute(owner);
    expect(rows).toEqual([{ day: 1, month: 1, months: null }]);
  });

  it("let an Adjustment's Leave year alone change, once it may be redrawn", async () => {
    const id = "01KH00000000000000000000AR";
    const typeId = "01KH00000000000000000000RT";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Leave for a redrawn year",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await app
      .insertInto("adjustments")
      .values({
        id,
        workerId: "a-corrected-worker",
        typeId,
        days: 1,
        reason: "Agreed",
        leaveYearStart: "2026-03-15",
        madeBy: SYSTEM,
      })
      .execute();
    const moves = () =>
      app
        .updateTable("adjustments")
        .set({ leaveYearStart: "2026-03-01" })
        .where("id", "=", id)
        .execute();
    await redrawn.down!(owner);
    await expect(moves()).rejects.toThrow(/never changed or removed/);
    await redrawn.up(owner);
    await moves();
    for (const set of [
      { days: 2 },
      { leaveYearStart: "2026-04-01", reason: "Another" },
    ]) {
      await expect(
        app.updateTable("adjustments").set(set).where("id", "=", id).execute(),
      ).rejects.toThrow(/never changed or removed/);
    }
    await expect(
      owner.deleteFrom("adjustments").where("id", "=", id).execute(),
    ).rejects.toThrow(/never changed or removed/);
  });
});

describe("counting Leave years in calendar days", () => {
  const migration =
    migrations["2026123590_count_leave_years_in_calendar_days"]!;

  it("lets a whole Allowance be in them and leaves the Types there are, down to Working days again", async () => {
    const typeId = "01KH00000000000000000000CD";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Leave in calendar days",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    const read = async () =>
      (
        await sql<{ typeId: string; unit: string; allowance: string }>`
          select * from policy_types order by policy_id, type_id
        `.execute(owner)
      ).rows;
    const add = (allowance: number) =>
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating, counts, unit, allowance)
        select id, ${typeId}, true, 'none', true, 'calendarDays', ${allowance}
        from policies where country is null
      `.execute(app);

    await migration.down!(owner);
    const before = await read();
    await expect(add(30)).rejects.toThrow(/calendar_days_check/);
    await migration.up(owner);
    expect(await read()).toEqual(before);
    await expect(add(30.5)).rejects.toThrow(/calendar_days_check/);
    await add(30);

    await migration.down!(owner);
    expect((await read()).find((row) => row.typeId === typeId)).toMatchObject({
      unit: "days",
      allowance: "21.5",
    });
    await migration.up(owner);
  });
});

describe("counting Rolling periods, and Types that don't count, in calendar days", () => {
  const migration =
    migrations["2026123620_count_rolling_periods_in_calendar_days"]!;
  const by = JSON.stringify(SYSTEM);
  const rolling = "01KH00000000000000000000RD";
  const uncounted = "01KH00000000000000000000ND";

  it("lets whole ones be, leaves what there is, and goes down to Working days again", async () => {
    await owner
      .insertInto("types")
      .values(
        [rolling, uncounted].map((id) => ({
          id,
          name: `Leave ${id}`,
          family: "leave" as const,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })),
      )
      .execute();
    const read = async () =>
      (
        await sql<{ typeId: string }>`
          select * from policy_types order by policy_id, type_id
        `.execute(owner)
      ).rows;
    const add = (allowance: number, proRate = false) =>
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating,
          counts, unit, pro_rate, rolling_runs, rolling_length,
          rolling_length_unit, rolling_allowance)
        select id, ${rolling}, true, 'none', false, 'calendarDays', ${proRate},
          'forward', 12, 'months', ${allowance}
        from policies where country is null
      `.execute(app);
    const addUncounted = () =>
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating, counts, unit)
        select id, ${uncounted}, true, 'none', false, 'calendarDays'
        from policies where country is null
      `.execute(app);
    const adjust = (id: string, amount: number) =>
      sql`
        insert into rolling_adjustments (id, worker_id, type_id, date, unit, amount, reason, made_by)
        values (${id}, 'a-worker', ${rolling}, '2026-06-15', 'calendarDays',
          ${amount}, 'Illness', ${by})
      `.execute(app);
    const made = "01KH00000000000000000000RA";

    await migration.down!(owner);
    const before = await read();
    await expect(add(120)).rejects.toThrow(/_check/);
    await expect(addUncounted()).rejects.toThrow(/calendar_days_check/);
    await expect(adjust(made, 2)).rejects.toThrow(/unit_amount_check/);
    await migration.up(owner);
    expect(await read()).toEqual(before);

    await expect(add(7.5)).rejects.toThrow(/calendar_days_check/);
    await expect(add(120, true)).rejects.toThrow(/calendar_days_check/);
    await expect(adjust(made, 1.5)).rejects.toThrow(/unit_amount_check/);
    await add(120);
    await addUncounted();
    await adjust(made, 2);

    await migration.down!(owner);
    const after = await read();
    expect(after.find(({ typeId }) => typeId === rolling)).toMatchObject({
      unit: "days",
      rollingAllowance: "86.0",
    });
    expect(after.find(({ typeId }) => typeId === uncounted)).toMatchObject({
      unit: "days",
    });
    expect(
      await owner
        .selectFrom("rollingAdjustments")
        .select(["unit", "amount"])
        .where("id", "=", made)
        .execute(),
    ).toEqual([{ unit: "days", amount: "1.5" }]);
    await expect(
      owner.deleteFrom("rollingAdjustments").where("id", "=", made).execute(),
    ).rejects.toThrow(/never changed or removed/);
    await migration.up(owner);
  });
});

describe("the whole first Leave year, stored", () => {
  const migration = migrations["2026123600_add_whole_first_year"]!;

  it("leaves each Type there is to the layer above and each closed year cut down, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const {
      rows: [types],
    } = await sql<{ said: number; types: number }>`
      select count(whole_first_year)::int as said, count(*)::int as types
      from policy_types
    `.execute(owner);
    expect(types!.types).toBeGreaterThan(0);
    expect(types!.said).toBe(0);
    const { rows } = await sql<{ columnDefault: string; isNullable: string }>`
      select column_default, is_nullable from information_schema.columns
      where table_name = 'carry_overs' and column_name = 'whole_first_year'
    `.execute(owner);
    expect(rows).toEqual([{ columnDefault: "false", isNullable: "NO" }]);
  });
});

describe("the whole last Leave year, stored", () => {
  const migration = migrations["2026123700_add_whole_last_year_from"]!;

  it("leaves each Type there is to the layer above and each closed year cut down, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const {
      rows: [types],
    } = await sql<{ said: number; types: number }>`
      select count(whole_last_year_from)::int as said, count(*)::int as types
      from policy_types
    `.execute(owner);
    expect(types!.types).toBeGreaterThan(0);
    expect(types!.said).toBe(0);
    // What the server a deploy behind, which doesn't name them, inserts.
    const { rows } = await sql<{
      columnDefault: string | null;
      isNullable: string;
    }>`
      select column_default, is_nullable from information_schema.columns
      where column_name = 'whole_last_year_from'
        and table_name in ('policy_types', 'carry_overs')
    `.execute(owner);
    expect(rows).toEqual([
      { columnDefault: null, isNullable: "YES" },
      { columnDefault: null, isNullable: "YES" },
    ]);
  });
});

describe("when earned leave can be taken, stored", () => {
  const migration = migrations["2026123730_add_can_be_taken"]!;

  it("leaves each Type there is to the layer above and each closed year as it's earned, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const {
      rows: [types],
    } = await sql<{ said: number; types: number }>`
      select count(can_be_taken)::int as said, count(*)::int as types
      from policy_types
    `.execute(owner);
    expect(types!.types).toBeGreaterThan(0);
    expect(types!.said).toBe(0);
    // What the server a deploy behind, which doesn't name them, inserts.
    const { rows } = await sql<{
      columnDefault: string | null;
      isNullable: string;
    }>`
      select column_default, is_nullable from information_schema.columns
      where column_name in ('can_be_taken', 'taken_next_year')
      order by column_name
    `.execute(owner);
    expect(rows).toEqual([
      { columnDefault: null, isNullable: "YES" },
      { columnDefault: "false", isNullable: "NO" },
    ]);
  });
});

describe("a Policy for a Region, stored", () => {
  const migration = migrations["2026123670_add_policies_region"]!;
  const by = JSON.stringify(SYSTEM);
  let made = 0;
  const add = (
    country: string | null,
    region: string | null,
    accountId: string | null = null,
  ) =>
    sql`
      insert into policies (id, country, region, account_id, created_by, updated_by,
        leave_year_month, leave_year_day, standard_day_minutes)
      values (${`01KH00000000000000000RG${String(++made).padStart(3, "0")}`},
        ${country}, ${region}, ${accountId}, ${by}, ${by}, 1, 1, 480)
    `.execute(app);

  afterEach(async () => {
    await sql`delete from policies where id like '01KH00000000000000000RG%'`.execute(
      owner,
    );
  });

  it("is only for a Region of its Country", async () => {
    await add("US", "US-CA");
    await add("GB", "GB-ENG");
    for (const [country, region] of [
      [null, "US-CA"],
      ["CA", "US-CA"],
      ["US", "US"],
      ["US", "US-"],
      ["US", "California"],
      ["US", "US-ca"],
    ] as const) {
      await expect(add(country, region)).rejects.toThrow(
        /policies_region_check/,
      );
    }
  });

  it("is one for each Region, and one for each Account in it, beside the Country's own", async () => {
    await add("US", null);
    await add("US", null, "an-account");
    await add("US", "US-CA");
    await add("US", "US-NY");
    await add("US", "US-CA", "an-account");
    await add("US", "US-NY", "an-account");
    await add("US", "US-CA", "another-account");

    await expect(add("US", null)).rejects.toThrow(/policies_country_key/);
    await expect(add("US", null, "an-account")).rejects.toThrow(
      /policies_account_key/,
    );
    await expect(add("US", "US-CA")).rejects.toThrow(/policies_region_key/);
    await expect(add("US", "US-CA", "an-account")).rejects.toThrow(
      /policies_region_account_key/,
    );
  });

  it("goes down only while there's none, which would turn into its Country's", async () => {
    await add("US", "US-CA");
    await expect(
      owner.transaction().execute((trx) => migration.down!(trx)),
    ).rejects.toThrow(/policies_no_region_check/);

    await sql`delete from policies where region is not null`.execute(owner);
    await migration.down!(owner);
    await migration.up(owner);
    await add("US", "US-CA");
  });
});

describe("Day counts, stored", () => {
  const migration = migrations["2026123610_add_day_counts"]!;

  it("leaves every Type and closed year there is counting every day, takes a rest day only with its Day count, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const {
      rows: [types],
    } = await sql<{ said: number; types: number }>`
      select count(day_count)::int as said, count(*)::int as types
      from policy_types
    `.execute(owner);
    expect(types!.types).toBeGreaterThan(0);
    expect(types!.said).toBe(0);

    const says = (dayCount: string | null, restDay: number | null) =>
      owner
        .transaction()
        .execute(async (trx) => {
          await sql`
            update policy_types set day_count = ${dayCount}, rest_day = ${restDay}
          `.execute(trx);
          throw new Error("Taken");
        })
        .catch((error: Error) => error.message);
    expect(await says("exceptHolidays", null)).toBe("Taken");
    expect(await says("exceptHolidaysAndRestDay", 5)).toBe("Taken");
    for (const [dayCount, restDay] of [
      ["exceptHolidaysAndRestDay", null],
      ["exceptHolidays", 7],
      [null, 7],
      ["exceptHolidaysAndRestDay", 8],
      ["every", null],
    ] as const) {
      expect(await says(dayCount, restDay)).toMatch(/check/);
    }
  });
});

describe("the template a Policy was adopted from, stored", () => {
  const migration = migrations["2026123650_add_policies_template"]!;

  it("leaves each Policy there is from none, takes a Country's or a Region's with its version, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const setTo = (code: string | null, version: number | null) =>
      sql`
        update policies set template_code = ${code}, template_version = ${version}
        where country is null
      `.execute(owner);
    expect(
      await owner
        .selectFrom("policies")
        .select("id")
        .where("templateCode", "is not", null)
        .execute(),
    ).toEqual([]);
    await setTo("US", 1);
    await setTo("US-CA", 2);
    await expect(setTo("CA", null)).rejects.toThrow(/policies_template_check/);
    await expect(setTo("California", 1)).rejects.toThrow(/template_code_check/);
    await expect(setTo("US", 0)).rejects.toThrow(/template_version_check/);
    await setTo(null, null);
  });
});

describe("the version of its template a Policy has dealt with, stored", () => {
  const migration = migrations["2026123660_add_policies_template_dealt_with"]!;

  it("leaves each Policy there is with none, lets the server before clear its template alone, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const set = (dealtWith: number | null) =>
      sql`
        update policies
        set template_code = 'US', template_version = 1,
          template_dealt_with = ${dealtWith}
        where country is null
      `.execute(owner);
    expect(
      await owner
        .selectFrom("policies")
        .select("id")
        .where("templateDealtWith", "is not", null)
        .execute(),
    ).toEqual([]);
    await expect(set(0)).rejects.toThrow(/template_dealt_with_check/);
    await set(2);
    await sql`
      update policies set template_code = null, template_version = null
      where country is null
    `.execute(owner);
    await sql`update policies set template_dealt_with = null`.execute(owner);
  });
});

describe("scaling an Allowance up, stored", () => {
  const migration = migrations["2026123640_add_scales_up"]!;

  it("leaves each Type there is to the layer above and each closed year as it closed, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const {
      rows: [types],
    } = await sql<{ said: number; types: number }>`
      select count(scales_up)::int as said, count(*)::int as types
      from policy_types
    `.execute(owner);
    expect(types!.types).toBeGreaterThan(0);
    expect(types!.said).toBe(0);
    const { rows } = await sql<{ columnDefault: string; isNullable: string }>`
      select column_default, is_nullable from information_schema.columns
      where table_name = 'carry_overs' and column_name = 'scales_up'
    `.execute(owner);
    expect(rows).toEqual([{ columnDefault: "false", isNullable: "NO" }]);
    // A cap pro-rated past the Policy's own is taken only once it's up.
    const checks = () =>
      sql<{ says: string }>`
        select pg_get_constraintdef(oid) as says from pg_constraint
        where conname in
          ('carry_over_tier_parts_check', 'carry_over_tier_parts_check1')
      `
        .execute(owner)
        .then(({ rows }) => rows.map(({ says }) => says).join());
    expect(await checks()).not.toContain("<=");
    await migration.down!(owner);
    expect(await checks()).toContain("pro_rated_cap <= cap");
    expect(await checks()).toContain("pro_rated_cap_minutes <= cap_minutes");
    await migration.up(owner);
  });
});

describe("an Adjustment in calendar days, stored", () => {
  const migration =
    migrations["2026123680_let_adjustments_be_in_calendar_days"]!;

  it("is a whole number of them, down to Working days again", async () => {
    const typeId = "01KH00000000000000000000CE";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Leave adjusted in calendar days",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    const add = (id: string, days: number) =>
      sql`
        insert into adjustments (id, worker_id, type_id, unit, days, reason, leave_year_start, made_by)
        values (${id}, 'a-worker', ${typeId}, 'calendarDays', ${days}, 'Agreed', '2026-01-01', ${JSON.stringify(SYSTEM)}::jsonb)
      `.execute(app);
    const read = async () =>
      (
        await sql<{ unit: string; days: string }>`
          select unit, days from adjustments where type_id = ${typeId} order by id
        `.execute(owner)
      ).rows;

    await migration.down!(owner);
    await expect(add("01KH00000000000000000000A1", 3)).rejects.toThrow(
      /unit_check/,
    );
    await migration.up(owner);
    await expect(add("01KH00000000000000000000A1", 1.5)).rejects.toThrow(
      /calendar_days_check/,
    );
    await add("01KH00000000000000000000A1", 3);
    await add("01KH00000000000000000000A2", -1);

    await migration.down!(owner);
    expect(await read()).toEqual([
      { unit: "days", days: "2.5" },
      { unit: "days", days: "-0.5" },
    ]);
    await migration.up(owner);
    await expect(
      owner.deleteFrom("adjustments").where("typeId", "=", typeId).execute(),
    ).rejects.toThrow(/never changed or removed/);
  });
});

describe("counting Arrivals in calendar days, and the Day count each keeps", () => {
  const migration = migrations["2026123630_count_arrivals_in_calendar_days"]!;
  const by = JSON.stringify(SYSTEM);
  const typeId = "01KH00000000000000000000AD";
  const arrivalId = "01KH00000000000000000000AR";
  const occasionId = "01KH00000000000000000000CR";

  it("lets whole ones be, leaves what there is counting every day, and goes down to weeks again", async () => {
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Leave for a father",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await sql`
      insert into arrivals (id, worker_id, kind, children, expected_date, created_by, updated_by)
      values (${arrivalId}, 'a-worker', 'birth', 1, '2026-06-01', ${by}, ${by})
    `.execute(owner);
    const read = async () =>
      (
        await sql<{ typeId: string }>`
          select * from policy_types order by policy_id, type_id
        `.execute(owner)
      ).rows;
    const add = (allowance: number, forSeveral: number | null = null) =>
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating,
          counts, unit, arrival_allowance, arrival_allowance_several,
          window_opens_weeks, window_closes, window_closes_unit)
        select id, ${typeId}, true, 'unlimited', false, 'calendarDays',
          ${allowance}, ${forSeveral}, 0, 6, 'months'
        from policies where country is null
      `.execute(app);
    const fix = (allowance: number) =>
      sql`
        insert into arrival_types (arrival_id, type_id, unit, allowance,
          window_opens_weeks, window_closes, window_closes_unit)
        values (${arrivalId}, ${typeId}, 'calendarDays', ${allowance}, 0, 6, 'months')
      `.execute(app);

    await migration.down!(owner);
    const before = await read();
    // An Occasion made by the server before it.
    await sql`
      insert into occasions (id, worker_id, type_id, date, unit, allowance,
        pro_rate, full_time_week_days, full_time_week_minutes, created_by, updated_by)
      values (${occasionId}, 'a-worker', ${typeId}, '2026-06-01', 'calendarDays',
        15, false, 5, 2400, ${by}, ${by})
    `.execute(owner);
    await expect(add(10)).rejects.toThrow(/calendar_days_check/);
    await expect(fix(10)).rejects.toThrow(/arrival_types_unit_check/);
    await migration.up(owner);
    expect(await read()).toEqual(before);
    const { rows } = await sql`
      select unit, day_count, rest_day from occasions where id = ${occasionId}
    `.execute(owner);
    expect(rows).toEqual([
      { unit: "calendarDays", dayCount: null, restDay: null },
    ]);

    await expect(add(7.5)).rejects.toThrow(/calendar_days_check/);
    await expect(add(10, 15.5)).rejects.toThrow(/calendar_days_check/);
    await expect(fix(7.5)).rejects.toThrow(/calendar_days_check/);
    await add(10, 15);
    await fix(10);
    const counts = (dayCount: string | null, restDay: number | null) =>
      sql`
        update occasions set day_count = ${dayCount}, rest_day = ${restDay}
        where id = ${occasionId}
      `.execute(owner);
    await counts("exceptHolidaysAndRestDay", 7);
    for (const [dayCount, restDay] of [
      ["exceptHolidaysAndRestDay", null],
      ["exceptHolidays", 7],
      [null, 7],
      ["every", null],
    ] as const) {
      await expect(counts(dayCount, restDay)).rejects.toThrow(/check/);
    }

    await migration.down!(owner);
    expect((await read()).find((row) => row.typeId === typeId)).toMatchObject({
      unit: "weeks",
      arrivalAllowance: "2.0",
      arrivalAllowanceSeveral: "3.0",
    });
    const fixed = () =>
      owner
        .selectFrom("arrivalTypes")
        .select(["unit", "allowance"])
        .where("arrivalId", "=", arrivalId)
        .execute();
    expect(await fixed()).toEqual([{ unit: "weeks", allowance: "2.0" }]);
    await expect(
      owner
        .deleteFrom("arrivalTypes")
        .where("arrivalId", "=", arrivalId)
        .execute(),
    ).rejects.toThrow();
    await migration.up(owner);
    expect(await fixed()).toEqual([{ unit: "weeks", allowance: "2.0" }]);
  });
});

describe("an Adjustment's Day count, stored", () => {
  const migration = migrations["2026123690_add_adjustments_day_count"]!;

  it("is none for those there are, takes a rest day only with its Day count, and goes down again", async () => {
    const typeId = "01KH00000000000000000000DC";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Leave adjusted by a Day count",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await migration.down!(owner);
    // As the server a deploy behind inserts them.
    await sql`
      insert into adjustments (id, worker_id, type_id, unit, days, reason, leave_year_start, made_by)
      values ('01KH00000000000000000000D1', 'a-worker', ${typeId}, 'calendarDays', 6, 'Agreed', '2026-01-01', ${JSON.stringify(SYSTEM)}::jsonb)
    `.execute(app);
    await sql`
      insert into rolling_adjustments (id, worker_id, type_id, unit, amount, reason, date, made_by)
      values ('01KH00000000000000000000D2', 'a-worker', ${typeId}, 'calendarDays', 6, 'Agreed', '2026-01-01', ${JSON.stringify(SYSTEM)}::jsonb)
    `.execute(app);
    await migration.up(owner);

    for (const table of ["adjustments", "rolling_adjustments"]) {
      const { rows } = await sql`
        select day_count, rest_day from ${sql.table(table)} where type_id = ${typeId}
      `.execute(owner);
      expect(rows).toEqual([{ dayCount: null, restDay: null }]);
    }
    const add = (id: string, dayCount: string | null, restDay: number | null) =>
      sql`
        insert into adjustments (id, worker_id, type_id, unit, days, day_count, rest_day, reason, leave_year_start, made_by)
        values (${id}, 'a-worker', ${typeId}, 'calendarDays', 6, ${dayCount}, ${restDay}, 'Agreed', '2026-01-01', ${JSON.stringify(SYSTEM)}::jsonb)
      `.execute(app);
    await add("01KH00000000000000000000D3", "exceptHolidaysAndRestDay", 7);
    await expect(
      add("01KH00000000000000000000D4", "exceptHolidaysAndRestDay", null),
    ).rejects.toThrow(/check/);
  });
});

describe("what a Worker's ended Leave years counted in, kept", () => {
  const migration = migrations["2026123695_create_counted_until"]!;

  it("takes one row a Worker, Type and last day, a rest day only with its Day count, and goes down again", async () => {
    const typeId = "01KH00000000000000000000DE";
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Leave that switched",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await migration.down!(owner);
    await migration.up(owner);

    const add = (lastDay: string, of: { restDay: 7 | null }) =>
      app
        .insertInto("countedUntil")
        .values({
          workerId: "a-worker",
          typeId,
          lastDay,
          unit: "calendarDays",
          dayCount: "exceptHolidaysAndRestDay",
          ...of,
        })
        .execute();
    await add("2026-12-31", { restDay: 7 });
    await expect(add("2026-12-31", { restDay: 7 })).rejects.toThrow(/unique/);
    await expect(add("2027-12-31", { restDay: null })).rejects.toThrow(/check/);
  });
});

describe("Yearly additions", () => {
  const migration = migrations["2026123710_create_yearly_additions"]!;
  const changing = migrations["2026123720_let_yearly_additions_change"]!;
  const typeId = "01KH00000000000000000000YT";
  const id = "01KH00000000000000000000YA";
  const carryOverId = "01KH00000000000000000000YC";
  const addition = {
    id,
    workerId: "an-added-worker",
    typeId,
    country: "GB",
    unit: "days",
    days: "5",
    firstYearStart: "2026-01-01",
    noEnd: true,
    reason: "Extra days by law",
    createdBy: SYSTEM,
    updatedBy: SYSTEM,
  } as const;
  const add = (more: object = {}) =>
    app
      .insertInto("yearlyAdditions")
      .values({ ...addition, ...more })
      .execute();

  beforeEach(async () => {
    await owner
      .insertInto("types")
      .values({
        id: typeId,
        name: "Added leave",
        family: "leave",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await owner.deleteFrom("yearlyAdditions").execute();
  });

  it("go and come back whole", async () => {
    await changing.down!(owner);
    await migration.down!(owner);
    await migration.up(owner);
    await changing.up(owner);
    await add();
    expect(
      await app
        .selectFrom("yearlyAdditions")
        .select(["id", "version"])
        .execute(),
    ).toEqual([{ id, version: 1 }]);
  });

  it("made before they could change count, their amount set when they were made", async () => {
    const createdAt = new Date("2026-02-03T10:00:00.000Z");
    await add({ createdAt });
    await changing.down!(owner);
    await changing.up(owner);
    expect(
      await app
        .selectFrom("yearlyAdditions")
        .select(["stopped", "amountSetAt"])
        .execute(),
    ).toEqual([{ stopped: false, amountSetAt: createdAt }]);
  });

  it("keep what they were before a change, all but its Leave years", async () => {
    await add();
    await app
      .insertInto("yearlyAdditionsBefore")
      .values({
        yearlyAdditionId: id,
        version: 1,
        changedOn: "2026-06-15",
        days: "5",
        amountSetAt: new Date(),
        firstYearStart: "2026-01-01",
        stopped: false,
        reason: "Extra days by law",
      })
      .execute();
    const changed = (to: object) =>
      app.updateTable("yearlyAdditionsBefore").set(to).execute();
    await changed({ firstYearStart: "2026-02-01" });
    for (const to of [{ days: "6" }, { changedOn: "2027-01-01" }]) {
      await expect(changed(to)).rejects.toThrow(/never changes/);
    }
    await owner.deleteFrom("yearlyAdditionsBefore").execute();
  });

  it("hold one amount above zero in their unit, a reason, and a last Leave year or none, said outright", async () => {
    for (const [wrong, check] of [
      [{ days: "0" }, /check/],
      [{ days: "-1" }, /check/],
      [{ days: "0.3" }, /check/],
      [{ days: null }, /amount_check/],
      [{ unit: "hours" }, /amount_check/],
      [{ unit: "calendarDays", days: "1.5" }, /amount_check/],
      [{ dayCount: "exceptHolidays" }, /day_count_unit_check/],
      [
        { unit: "calendarDays", dayCount: "exceptHolidaysAndRestDay" },
        /day_count_unit_check/,
      ],
      [{ reason: " " }, /reason_check/],
      [{ noEnd: false }, /end_check/],
      [{ lastYearStart: "2027-01-01" }, /end_check/],
      [{ lastYearStart: "2025-01-01", noEnd: false }, /end_check/],
    ] as const) {
      await expect(add(wrong)).rejects.toThrow(check);
    }
    await add({ lastYearStart: "2026-01-01", noEnd: false });
  });

  it("keep their Worker, Type and Country", async () => {
    await add();
    await expect(
      app
        .updateTable("yearlyAdditions")
        .set({ country: "IE" })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/never change/);
  });

  it("are kept by a Carry-over as they were, and go only with it", async () => {
    await owner
      .insertInto("carryOvers")
      .values({
        id: carryOverId,
        workerId: "an-added-worker",
        typeId,
        yearFirstDay: "2026-01-01",
        yearLastDay: "2026-12-31",
        anchor: "2027-01-01",
        deficitCarries: false,
        allowance: 25,
        leftOver: 30,
        deficit: 0,
      })
      .execute();
    await app
      .insertInto("carryOverYearlyAdditions")
      .values({
        carryOverId,
        yearlyAdditionId: id,
        days: "5",
        reason: "Extra days by law",
      })
      .execute();
    await expect(
      app.updateTable("carryOverYearlyAdditions").set({ days: "6" }).execute(),
    ).rejects.toThrow(/never changed/);
    await owner
      .deleteFrom("carryOvers")
      .where("id", "=", carryOverId)
      .execute();
    expect(
      await app.selectFrom("carryOverYearlyAdditions").selectAll().execute(),
    ).toEqual([]);
  });
});

describe("an amount for each full month of the first Leave year, stored", () => {
  const migration = migrations["2026123740_add_first_year_by_month"]!;

  it("gives none to any Type or closed year there is, nor to what the server a deploy behind inserts, and goes down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const {
      rows: [types],
    } = await sql<{ said: number; types: number }>`
      select count(coalesce(first_year_month_amount, first_year_month_minutes))::int as said,
        count(*)::int as types
      from policy_types
    `.execute(owner);
    expect(types!.types).toBeGreaterThan(0);
    expect(types!.said).toBe(0);
    const { rows } = await sql<{
      columnDefault: string | null;
      isNullable: string;
    }>`
      select distinct column_default, is_nullable
      from information_schema.columns
      where column_name like 'first_year_mo%'
        and table_name in ('policy_types', 'carry_overs')
    `.execute(owner);
    expect(rows).toEqual([{ columnDefault: null, isNullable: "YES" }]);
  });
});

describe("Approval steps, stored", () => {
  const migration = migrations["2026123750_add_approval_steps"]!;

  it("give no request a copy, nor one the server a deploy behind adds, and go down again", async () => {
    await migration.down!(owner);
    await migration.up(owner);

    const { rows } = await sql<{
      columnName: string;
      columnDefault: string | null;
      isNullable: string;
    }>`
      select column_name, column_default, is_nullable
      from information_schema.columns
      where table_name = 'time_off'
        and column_name in ('approval_steps', 'step_passes', 'at_step_since')
      order by column_name
    `.execute(owner);
    expect(rows).toEqual([
      { columnName: "approval_steps", columnDefault: null, isNullable: "YES" },
      { columnName: "at_step_since", columnDefault: null, isNullable: "YES" },
      {
        columnName: "step_passes",
        columnDefault: "'[]'::jsonb",
        isNullable: "NO",
      },
    ]);
  });

  it.each([
    ["none", "[]"],
    ["six", JSON.stringify(Array(6).fill({ approvers: [] }))],
    ["no list", "{}"],
  ])("are one to five for an Account's own: not %s", async (_, steps) => {
    await expect(
      sql`
        insert into approval_workflows (account_id, steps, created_by, updated_by)
        values ('01KZ0000000000000000000AW1', ${steps}::jsonb, '{}', '{}')
      `.execute(owner),
    ).rejects.toThrow(/approval_workflows_steps_check/);
  });
});
