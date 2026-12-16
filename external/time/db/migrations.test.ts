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
