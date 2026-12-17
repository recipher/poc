// @vitest-environment node
import { readdir } from "node:fs/promises";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("the counted days' minutes backfill", () => {
  const backfill = migrations["2026123131_backfill_time_off_days_minutes"]!;
  const timeOffId = "01KH00000000000000000000M1";

  beforeEach(async () => {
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

  const counted = () =>
    owner
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .orderBy("date")
      .execute();

  it("gives each counted day the old server wrote its amount × 480 minutes", async () => {
    // As the server a deploy behind writes them: with no minutes.
    await owner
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
    await owner
      .insertInto("timeOffDays")
      .values({ timeOffId, date: "2026-06-17", amount: "0.5", minutes: 211 })
      .execute();

    await backfill.up(owner);

    expect(await counted()).toEqual([
      { date: "2026-06-17", amount: "0.5", minutes: 211 },
    ]);
  });
});

describe("a Type's unit in a Policy", () => {
  const copy = migrations["2026123161_copy_policy_types_arrival_unit"]!;
  const policyId = "01KH00000000000000000000P1";
  const leaveId = "01KH00000000000000000000T2";
  const arrivalId = "01KH00000000000000000000T3";

  beforeEach(async () => {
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

  /** A row as the server a deploy behind writes it: no unit, no minutes. */
  const oldRows = () =>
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
          carryOverCap: "5",
        },
        {
          policyId,
          typeId: arrivalId,
          approval: true,
          backdating: "unlimited",
          counts: false,
          arrivalUnit: "weeks",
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

  it("copies the Arrival unit into it, leaving any other row to inherit", async () => {
    await oldRows();

    await copy.up(owner);

    expect(await units()).toEqual([
      { typeId: leaveId, unit: null },
      { typeId: arrivalId, unit: "weeks" },
    ]);
  });

  it("keeps the amounts of a row in hours in minutes, and only there", async () => {
    await oldRows();

    await expect(
      sql`update policy_types set unit = 'hours' where type_id = ${leaveId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_unit_amounts_check/);
    await sql`
      update policy_types set unit = 'hours', allowance = null,
        carry_over_cap = null, allowance_minutes = 11250,
        carry_over_cap_minutes = 300
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);
    await expect(
      sql`update policy_types set unit = 'days' where type_id = ${leaveId} and policy_id = ${policyId}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policy_types_whole_check/);
  });

  it("puts a row in hours back in days when the server a deploy behind writes days over it", async () => {
    await oldRows();
    await sql`
      update policy_types set unit = 'hours', allowance = null,
        carry_over_cap = null, allowance_minutes = 11250,
        carry_over_cap_minutes = 300
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);

    await sql`
      update policy_types set allowance = 20, carry_over_cap = 3
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);

    expect(
      await owner
        .selectFrom("policyTypes")
        .select([
          "unit",
          "allowance",
          "allowanceMinutes",
          "carryOverCapMinutes",
        ])
        .where("policyId", "=", policyId)
        .where("typeId", "=", leaveId)
        .executeTakeFirstOrThrow(),
    ).toEqual({
      unit: "days",
      allowance: "20.0",
      allowanceMinutes: null,
      carryOverCapMinutes: null,
    });
  });

  it("lets a row that inherits its unit hold its amounts in minutes, one unit's columns only", async () => {
    await oldRows();

    await sql`
      update policy_types set allowance = null, carry_over_cap = null,
        allowance_minutes = 11250, carry_over_cap_minutes = 300
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);
    await sql`delete from policy_types where type_id = ${arrivalId} and policy_id = ${policyId}`.execute(
      owner,
    );
    await expect(
      sql`
        insert into policy_types (policy_id, type_id, approval, backdating,
          counts, allowance, carry_over_cap_minutes)
        values (${policyId}, ${arrivalId}, true, 'none', true, 25, 300)
      `.execute(owner),
    ).rejects.toThrow(/policy_types_unit_amounts_check/);
  });

  it("drops a row's minutes, left to inherit, when the server a deploy behind writes days over it", async () => {
    await oldRows();
    await sql`
      update policy_types set allowance = null, carry_over_cap = null,
        allowance_minutes = 11250, carry_over_cap_minutes = 300
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);

    await sql`
      update policy_types set allowance = 20, carry_over_cap = 3
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);

    expect(
      await owner
        .selectFrom("policyTypes")
        .select(["unit", "allowance", "allowanceMinutes"])
        .where("policyId", "=", policyId)
        .where("typeId", "=", leaveId)
        .executeTakeFirstOrThrow(),
    ).toEqual({ unit: null, allowance: "20.0", allowanceMinutes: null });
  });

  it("follows the Arrival unit the server a deploy behind changes", async () => {
    await oldRows();
    await copy.up(owner);

    await sql`
      update policy_types set arrival_unit = 'days'
      where type_id = ${arrivalId} and policy_id = ${policyId}
    `.execute(owner);

    expect((await units())[1]).toEqual({ typeId: arrivalId, unit: "days" });
  });

  it("takes weeks only for a Type counted per Arrival", async () => {
    await oldRows();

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
        expiryMonths: 3,
        deficitCarries: false,
        unit: "hours",
        cap: null,
        allowance: null,
        leftOver: null,
        days: null,
        protectedDays: null,
        capMinutes: 300,
        allowanceMinutes: 11250,
        leftOverMinutes: 600,
        minutes: 300,
        protectedMinutes: 0,
        ...values,
      })
      .execute();

  it("holds a Carry-over in hours in its minutes columns, its days carried their carry sum", async () => {
    await inHours({});

    expect(
      await owner
        .selectFrom("carryOvers")
        .select(["unit", "capMinutes", "minutes", "days"])
        .execute(),
    ).toEqual([{ unit: "hours", capMinutes: 300, minutes: 300, days: null }]);
  });

  it("refuses a Carry-over in hours with an amount in days, or minutes carried past its cap", async () => {
    await expect(inHours({ leftOver: 1 })).rejects.toThrow(
      /carry_overs_unit_amounts_check/,
    );
    await expect(inHours({ minutes: 400 })).rejects.toThrow(
      /carry_overs_carry_sum_minutes_check/,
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
