// @vitest-environment node
import { readdir } from "node:fs/promises";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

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
