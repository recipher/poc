// @vitest-environment node
import { readdir } from "node:fs/promises";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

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
          carryOverCap: "5",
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
        carry_over_cap = null, allowance_minutes = 11250,
        carry_over_cap_minutes = 300
      where type_id = ${leaveId} and policy_id = ${policyId}
    `.execute(owner);
    await expect(
      sql`update policy_types set unit = 'days' where type_id = ${leaveId} and policy_id = ${policyId}`.execute(
        owner,
      ),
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
