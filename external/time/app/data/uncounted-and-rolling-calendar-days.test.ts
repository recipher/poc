// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import type { DayCount } from "../lib/day-counts.ts";
import {
  type Counting,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import type { RollingSetting } from "../lib/rolling-setting.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { receive } from "./receive.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Types in calendar days with a Day count (ADR 0119), counted per Rolling
// period, as Saudi Arabia's sick leave is, or not counted at all. Each case
// takes its own Worker, in Tonga, where Monday 6 July 2026 is a Holiday.

const team = await toolFixtures();
const { db, policies, approver, alice, time } = team;
const today = "2026-06-15";
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());

const every: DayCount = { days: "every" };
const exceptHolidays: DayCount = { days: "exceptHolidays" };
const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

let events = 0;
/** Holds Tonga's Holidays of 2026, on `dates` alone. */
const heldHolidays = (dates: readonly string[]) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: `01KH00000000000000000HC${String((events += 1)).padStart(3, "0")}`,
        country: "TO",
        year: 2026,
        version: events,
        holidays: dates.map((date) => ({
          name: "A Holiday",
          date,
          regions: [],
        })),
      },
    } as Parameters<typeof receive>[1],
    today,
  );
beforeAll(() => heldHolidays(["2026-07-06"]));

const settings = (counting: Counting): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting,
});
/** 120 calendar days in 12 months from the first, unless `setting` says otherwise. */
const perRolling = (setting: Partial<RollingSetting> = {}) =>
  settings({
    per: "rolling",
    unit: "calendarDays",
    allowance: 120,
    length: { count: 12, unit: "months" },
    runs: "forward",
    proRate: false,
    ...setting,
  });
const uncounted = (dayCount: DayCount) =>
  settings({ per: "none", unit: "calendarDays", dayCount });

let named = 0;
const offered = async (
  set: TypeSettings,
  family: "leave" | "absence" = "leave",
) => (await team.offered(`Offered ${(named += 1)}`, family, set)).id;
const setTo = async (typeId: string, to: TypeSettings, on?: string) =>
  policies.setPolicyType(
    (await policies.defaultPolicy()).id,
    typeId,
    to,
    ...(on ? [on] : []),
  );

/** Friday 3 to Monday 6 July 2026, the Holiday. */
const longWeekend = { firstDay: "2026-07-03", lastDay: "2026-07-06" };

/** The Type's card for the Worker on `on`. */
async function cardOf(worker: Worker, typeId: string, on = today) {
  const read = await workerYearOf(
    contextOf(time, { policies, timeOff: approver, today: on }),
    new Request("http://time.test/team/x/time-off"),
    { workerId: worker.id, year: undefined, path: "/team/x/time-off" },
  );
  return read.view.rollingCards.find((card) => card.typeId === typeId)!;
}

describe("a Type per Rolling period in calendar days", () => {
  it.each(["forward", "backward"] as const)(
    "counts by its Day count, running %s",
    async (runs) => {
      const used = [];
      for (const dayCount of [every, exceptHolidays, exceptSundays]) {
        const typeId = await offered(perRolling({ runs, dayCount }));
        const worker = await team.aWorker();
        await team.added(worker, { typeId, ...longWeekend }, today);
        const card = await cardOf(worker, typeId, "2026-07-10");
        expect(card).toMatchObject({ unit: "calendarDays", entitlement: 120 });
        used.push([card.taken, card.left]);
      }

      expect(used).toEqual([
        [4, 116],
        [3, 117],
        [2, 118],
      ]);
    },
  );

  it("gives a part-timer the whole Allowance, even stored as pro-rated under a layer in calendar days", async () => {
    const typeId = await offered(perRolling({ dayCount: exceptHolidays }));
    const country = await policies.addPolicy("TO", null);
    if (!country.ok) throw new Error("Tonga was refused");
    const inheriting = perRolling({ allowance: 90, proRate: true });
    delete (inheriting.counting as RollingSetting).unit;
    expect(
      await policies.setPolicyType(country.value.id, typeId, inheriting),
    ).toMatchObject({ ok: true });
    const worker = await team.aWorker();
    const set = await patterns.addPattern(
      {
        workerId: worker.id,
        from: "2026-01-05",
        weeks: 1,
        minutes: [480, 480, 480, 0, 0, 0, 0],
      },
      today,
    );
    expect(set.ok).toBe(true);

    await team.added(worker, { typeId, ...longWeekend }, today);

    // Its own Day count, every day, whatever the layer above says.
    expect(await cardOf(worker, typeId, "2026-07-06")).toMatchObject({
      unit: "calendarDays",
      entitlement: 90,
      left: 86,
    });
  });

  it("Recounts days to come when a Holiday it leaves out goes", async () => {
    const typeId = await offered(perRolling({ dayCount: exceptHolidays }));
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId, firstDay: "2026-08-07", lastDay: "2026-08-10" },
      today,
    );

    await heldHolidays(["2026-07-06", "2026-08-08"]);

    expect(await cardOf(worker, typeId, "2026-08-10")).toMatchObject({
      left: 117,
    });
  });

  it("takes an Adjustment in whole calendar days alone, one made in Working days converted by their days a week", async () => {
    const typeId = await offered(perRolling({ unit: "days", allowance: 90 }));
    const worker = await team.aWorker();
    const adjust = (unit: "days" | "calendarDays", amount: number) =>
      entitlements.addRollingAdjustment({
        workerId: worker.id,
        typeId,
        date: today,
        unit,
        amount,
        reason: "A long illness",
      });
    expect(await adjust("days", 2)).toMatchObject({ ok: true });
    expect(await setTo(typeId, perRolling(), today)).toMatchObject({
      ok: true,
    });

    expect(await adjust("calendarDays", 1.5)).toEqual({
      ok: false,
      failure: "notWhole",
    });
    expect(await adjust("days", 1)).toEqual({
      ok: false,
      failure: "wrongUnit",
    });
    expect(await adjust("calendarDays", -10)).toMatchObject({
      ok: true,
      value: { unit: "calendarDays", amount: -10 },
    });

    expect(await cardOf(worker, typeId)).toMatchObject({
      entitlement: 120 + 3 - 10,
      adjusted: [
        "Added 3 calendar days on 15 Jun 2026: “A long illness”.",
        "Took away 10 calendar days on 15 Jun 2026: “A long illness”.",
      ],
    });
  });

  it("isn't switched into or out of them while a period may hold Time off already counted, whatever its Leave year", async () => {
    const typeId = await offered(perRolling({ unit: "days", allowance: 90 }));
    const worker = await team.aWorker();
    // In the Leave year before, and in reach until August.
    await team.added(
      worker,
      { typeId, firstDay: "2025-08-07", lastDay: "2025-08-08" },
      today,
    );
    const refused = { ok: false, failure: "countsInOpenYear", workers: 1 };

    expect(await setTo(typeId, perRolling(), today)).toEqual(refused);
    expect(
      await setTo(
        typeId,
        perRolling({ length: { count: 6, unit: "months" } }),
        today,
      ),
    ).toEqual(refused);
    expect(await setTo(typeId, perRolling(), "2026-08-09")).toMatchObject({
      ok: true,
    });
  });
});

describe("a Type that doesn't count, in calendar days", () => {
  it("is recorded and read in them, by its Day count", async () => {
    const typeId = await offered(uncounted(exceptHolidays), "absence");
    const worker = await team.aWorker();

    const added = await team.added(worker, { typeId, ...longWeekend }, today);

    const own = await approver.ownTimeOff(worker.id, added.id, today);
    expect(own!.timeOff).toMatchObject({
      unit: "calendarDays",
      dayCount: exceptHolidays,
      days: 3,
    });
  });

  it("takes no Half days", async () => {
    const typeId = await offered(uncounted(every), "absence");
    const worker = await team.aWorker();

    expect(
      await approver.addTimeOff(
        {
          workerId: worker.id,
          typeId,
          ...longWeekend,
          startsAfternoon: true,
          endsMorning: false,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "noHalfDays" });
  });
});

describe("Open Absence in calendar days", () => {
  it.each([
    ["every day", every, [1, 2, 3, 4]],
    ["every day except Holidays", exceptHolidays, [1, 2, 3, 3]],
    ["and Sundays", exceptSundays, [1, 2, 2, 2]],
  ])(
    "grows each day its Day count counts, weekends included: %s",
    async (_, dayCount, grown) => {
      for (const set of [uncounted(dayCount), perRolling({ dayCount })]) {
        const typeId = await offered(set, "absence");
        const worker = await team.aWorker();
        // Friday 3 July 2026, read each day to Monday.
        const open = await approver.addOpenAbsence(
          {
            workerId: worker.id,
            typeId,
            firstDay: "2026-07-03",
            startsAfternoon: false,
          },
          "2026-07-03",
        );
        if (!open.ok) throw new Error(JSON.stringify(open));

        const counted: number[] = [];
        for (const on of [
          "2026-07-03",
          "2026-07-04",
          "2026-07-05",
          "2026-07-06",
        ]) {
          const days = await approver.standingDays(worker.id, on, on, on);
          counted.push((counted.at(-1) ?? 0) + days.length);
        }
        expect(counted).toEqual(grown);
        expect(
          await approver.endOpenAbsence(
            {
              workerId: worker.id,
              id: open.value.id,
              lastDay: "2026-07-06",
              endsMorning: false,
            },
            "2026-07-06",
          ),
        ).toMatchObject({ ok: true, value: { days: grown.at(-1) } });
      }
    },
  );
});

it("goes from calendar days per Leave year to per Rolling period and keeps the days it counted", async () => {
  const typeId = await offered(
    settings({
      per: "leaveYear",
      unit: "calendarDays",
      allowance: 30,
      carryOver: noCarryOver,
    }),
  );
  const worker = await team.aWorker();
  await team.added(worker, { typeId, ...longWeekend }, today);

  expect(await setTo(typeId, perRolling(), today)).toMatchObject({ ok: true });

  expect(await cardOf(worker, typeId, "2026-07-06")).toMatchObject({
    left: 116,
  });
});
