// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { createWorkingPatternsData } from "../app/data/working-patterns.server.ts";
import { addDays } from "../app/lib/days.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { dayLengthOf, workingCalendarOf } from "../app/lib/working-days.ts";
import { contextOf } from "../app/test/render.tsx";
import { seededAccount } from "./seeded-accounts.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import { seedWorkingPatterns } from "./seed-working-patterns.ts";
import type { DB } from "./types.ts";

// Time's seeded Working patterns and hours (ADR 0086), written through Time's
// data functions on the suite's fixed today, Monday 15 June 2026, as the
// e2e run seeds them, over the records `seedRecords` writes first.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";

const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(owner, SYSTEM, publisher);
const timeOff = createTimeOffData(owner, SYSTEM, publisher);
const patterns = createWorkingPatternsData(owner, SYSTEM, publisher);
const time = createTimeData(owner);

const workerId = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

/** Each of the Worker's days from `from` to `to`, with its length. */
async function lengths(name: string, from: string, to: string) {
  const input = await time.workingCalendarInput(workerId(name), [2026, 2027]);
  const calendar = workingCalendarOf(input!);
  const days: Record<string, number> = {};
  for (let date = from; date <= to; date = addDays(date, 1)) {
    days[date] = dayLengthOf(calendar, date);
  }
  return days;
}

/** The Worker's Balance of the Type named `type` in 2026. */
async function balance2026(name: string, type: string) {
  const { view } = await workerYearOf(
    contextOf(time, { policies, timeOff, today, workingPatterns: patterns }),
    new Request("http://time.test/my-time-off/2026"),
    { workerId: workerId(name), year: "2026", path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === 2026 && balance.type.name === type,
  );
}

/** The Worker's patterns as their tab reads them, with each one's History. */
async function patternsOf(name: string) {
  const held = await patterns.patternsOf(workerId(name));
  const histories = await patterns.historiesOf(held.map(({ id }) => id));
  return held.map((pattern) => ({
    from: pattern.from,
    weeks: pattern.weeks,
    minutes: pattern.minutes,
    history: histories[pattern.id]?.map(({ kind, by }) => ({
      kind,
      by: by.name,
    })),
  }));
}

beforeAll(async () => {
  await seedRecords(owner, today);
  await seedWorkingPatterns(owner, today);
});

describe("Time's seeded Working patterns", () => {
  it("gives Nguyễn Thị Lan a part-time pattern from the Leave year's start, Monday to Wednesday at 7h 30m, set by Priya Shah", async () => {
    expect(await patternsOf("Nguyễn Thị Lan")).toEqual([
      {
        from: "2026-01-01",
        weeks: 1,
        minutes: [450, 450, 450, 0, 0, 0, 0],
        history: [{ kind: "added", by: "Priya Shah" }],
      },
    ]);
    expect(
      Object.values(
        await lengths("Nguyễn Thị Lan", "2026-06-15", "2026-06-21"),
      ),
    ).toEqual([450, 450, 450, 0, 0, 0, 0]);
  });

  it("pro-rates her Annual leave to 3 days of 5, and counts her booked week as her 3 days", async () => {
    expect(await balance2026("Nguyễn Thị Lan", "Annual leave")).toMatchObject({
      unit: "days",
      booked: 3,
      left: 12,
    });
    const booked = await owner
      .selectFrom("timeOff")
      .innerJoin("timeOffDays", "timeOffDays.timeOffId", "timeOff.id")
      .select(["timeOff.state", "timeOffDays.date", "timeOffDays.minutes"])
      .where("timeOff.workerId", "=", workerId("Nguyễn Thị Lan"))
      .orderBy("timeOffDays.date")
      .execute();
    expect(booked).toEqual([
      { state: "approved", date: "2026-07-06", minutes: 450 },
      { state: "approved", date: "2026-07-07", minutes: 450 },
      { state: "approved", date: "2026-07-08", minutes: 450 },
    ]);
  });

  it("gives José Alvarado a two-week cycle from four Mondays back, every other Friday off, today's week its first", async () => {
    expect(await patternsOf("José Alvarado")).toEqual([
      {
        from: "2026-05-18",
        weeks: 2,
        minutes: [480, 480, 480, 480, 480, 0, 0, 480, 480, 480, 480, 0, 0, 0],
        history: [{ kind: "added", by: "Priya Shah" }],
      },
    ]);
    const days = await lengths("José Alvarado", "2026-06-15", "2026-06-28");
    expect(days["2026-06-19"]).toBe(480);
    expect(days["2026-06-26"]).toBe(0);
  });

  it("gives Valentina Rodríguez a pattern changing mid-year: 6h days from the Leave year's start, then Monday to Thursday at 7h 30m from 1 July", async () => {
    expect(await patternsOf("Valentina Rodríguez")).toEqual([
      {
        from: "2026-01-01",
        weeks: 1,
        minutes: [360, 360, 360, 360, 360, 0, 0],
        history: [{ kind: "added", by: "Priya Shah" }],
      },
      {
        from: "2026-07-01",
        weeks: 1,
        minutes: [450, 450, 450, 450, 0, 0, 0],
        history: [{ kind: "added", by: "Priya Shah" }],
      },
    ]);
    const days = await lengths(
      "Valentina Rodríguez",
      "2026-06-26",
      "2026-07-03",
    );
    expect(days["2026-06-26"]).toBe(360);
    expect(days["2026-07-02"]).toBe(450);
    expect(days["2026-07-03"]).toBe(0);
  });
});

describe("Time's seeded hours", () => {
  it("counts Time off in lieu in hours in the Netherlands' Policy, and gives Sanne Visser 7h 30m of it", async () => {
    const netherlands = (await policies.policyAt({
      country: "NL",
      region: null,
      accountId: null,
    }))!;
    const inLieu = (await policies.listTypes()).find(
      ({ name }) => name === "Time off in lieu",
    )!;
    expect(netherlands.entries[inLieu.id]).toMatchObject({
      counting: { per: "leaveYear", unit: "hours", allowance: 0 },
    });
    expect(await balance2026("Sanne Visser", "Time off in lieu")).toMatchObject(
      { unit: "hours", left: 450 },
    );
  });

  it("gives Acme Construction in the Netherlands a 7h 30m Standard day, so Sanne Visser's Working days are 7h 30m", async () => {
    const acme = await policies.policyAt({
      country: "NL",
      region: null,
      accountId: seededAccount("Acme Construction"),
    });
    expect(acme?.standardDay).toBe(450);
    expect(
      Object.values(await lengths("Sanne Visser", "2026-06-15", "2026-06-21")),
    ).toEqual([450, 450, 450, 450, 450, 0, 0]);
  });
});

describe("the Working patterns and hours seed, once", () => {
  it("leaves nothing in the outbox", async () => {
    expect(await owner.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("adds nothing when run again", async () => {
    const written = async () => ({
      patterns: await owner.selectFrom("workingPatterns").selectAll().execute(),
      adjustments: await owner.selectFrom("adjustments").selectAll().execute(),
      timeOff: await owner.selectFrom("timeOff").selectAll().execute(),
      policies: await owner.selectFrom("policies").selectAll().execute(),
    });
    const before = await written();

    await seedWorkingPatterns(owner, addDays(today, 7));

    expect(await written()).toEqual(before);
  });
});
