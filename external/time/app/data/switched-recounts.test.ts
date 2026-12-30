// @vitest-environment node
import { newId } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import type { DayCount } from "../lib/day-counts.ts";
import {
  type Counting,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
  unlimited,
} from "../lib/policies.ts";
import type { RollingSetting } from "../lib/rolling-setting.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import type { PolicySetup } from "./policies-data.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { insertYearlyAddition } from "./yearly-additions.server.ts";

const team = await toolFixtures();
const { db, approver, alice, time } = team;
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
// So that the job closes 2026, and nothing before it, whenever this runs.
await sql`update carry_over_go_live set go_live = '2026-12-31'`.execute(
  team.owner,
);
const { id: base } = await policies.defaultPolicy();
const today = "2027-03-15";
await policies.setLeaveYear(base, { day: 1, month: 1 });

beforeEach(() => {
  publisher.published.length = 0;
});

const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

const settings = (counting: Counting): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting,
});
const perYear = (
  unit: "days" | "hours" | "calendarDays",
  of: Partial<PerLeaveYear> = {},
) =>
  settings({
    per: "leaveYear",
    unit,
    allowance: unit === "hours" ? 14_400 : 30,
    carryOver: noCarryOver,
    ...of,
  });
const perRolling = (
  unit: "days" | "calendarDays",
  of: Partial<RollingSetting> = {},
) =>
  settings({
    per: "rolling",
    unit,
    allowance: 120,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
    ...of,
  });

let named = 0;
async function offered(
  as: TypeSettings,
  family: "leave" | "absence" = "leave",
) {
  const added = await policies.addType({
    name: `Switched ${(named += 1)}`,
    family,
  });
  if (!added.ok) throw new Error("The Type was refused");
  await switchedTo(added.value.id, as, "2026-06-15");
  return added.value.id;
}

/** Makes the Type count by `to`, on `on`. */
async function switchedTo(typeId: string, to: TypeSettings, on = today) {
  const set = await policies.setPolicyType(base, typeId, to, on);
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
}

/** Friday to Monday: 7 August 2026, closed, 5 March 2027, gone, and 6 August 2027. */
const closed = { firstDay: "2026-08-07", lastDay: "2026-08-10" };
const gone = { firstDay: "2027-03-05", lastDay: "2027-03-08" };
const toCome = { firstDay: "2027-08-06", lastDay: "2027-08-09" };

/** The Worker's Time off as it's read now, with the last thing done to it. */
async function read(worker: Worker, id: string, on = today) {
  const own = await approver.ownTimeOff(worker.id, id, on);
  const { timeOff, history } = own!;
  const last = history[0]!;
  return {
    days: timeOff.days,
    unit: timeOff.unit,
    changes: history.length,
    ...(history.length > 1 && { by: last.by.name, reason: last.reason }),
  };
}

/** What the Events published said of each Time off. */
const announced = () =>
  publisher.published.flatMap(({ detailType, detail }) => {
    if (detailType !== "Time off changed") return [];
    const { timeOff, unit, reason } = detail as unknown as {
      timeOff: { id: string; days: number };
      unit: string;
      reason: string;
    };
    return [{ id: timeOff.id, days: timeOff.days, unit, reason }];
  });

/** The Worker's page on `on`. */
const pageOf = async (worker: Worker, year?: string, on = today) =>
  (
    await workerYearOf(
      contextOf(time, { policies, timeOff: approver, today: on }),
      new Request(`http://time.test/team/x/time-off/${year ?? ""}`),
      { workerId: worker.id, year, path: "/team/x/time-off" },
    )
  ).view;
const balanceOf = async (worker: Worker, typeId: string, year = "2027") =>
  (await pageOf(worker, year)).balances.find(
    (balance) => balance.type.id === typeId && balance.year === Number(year),
  )!;
const cardOf = async (worker: Worker, typeId: string, on = today) =>
  (await pageOf(worker, undefined, on)).rollingCards.find(
    (card) => card.typeId === typeId,
  )!;

async function worksDays(worker: Worker, days: number) {
  const set = await patterns.addPattern(
    {
      workerId: worker.id,
      from: "2026-01-05",
      weeks: 1,
      minutes: [1, 2, 3, 4, 5, 6, 7].map((day) => (day <= days ? 480 : 0)),
    },
    today,
  );
  expect(set.ok).toBe(true);
}

let events = 0;
const heldHolidays = (year: number, dates: readonly string[]) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: `01KH00000000000000000HC${String((events += 1)).padStart(3, "0")}`,
        country: "TO",
        year,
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

describe("a Type that comes into calendar days, or out of them", () => {
  it("counts Friday to Monday as 4 where it was 2 in an open Leave year, days gone included, and leaves a closed one", async () => {
    const typeId = await offered(perYear("days"));
    const worker = await team.aWorker();
    const inClosed = await team.added(worker, { typeId, ...closed }, today);
    await makeCarryOvers(db, "2027-01-05");
    const inGone = await team.added(worker, { typeId, ...gone }, today);
    const inToCome = await team.added(worker, { typeId, ...toCome }, today);
    const readAll = () =>
      Promise.all(
        [inClosed, inGone, inToCome].map(({ id }) => read(worker, id)),
      );

    await switchedTo(typeId, perYear("calendarDays"));

    const reason = "Unit changed";
    const by = "System";
    const unit = "calendarDays";
    expect(await readAll()).toEqual([
      { days: 2, unit: "days", changes: 1 },
      { days: 4, unit, changes: 2, by, reason },
      { days: 4, unit, changes: 2, by, reason },
    ]);
    expect(announced()).toEqual([
      { id: inGone.id, days: 4, unit, reason },
      { id: inToCome.id, days: 4, unit, reason },
    ]);
    expect(await balanceOf(worker, typeId)).toMatchObject({
      unit,
      taken: 4,
      booked: 4,
      left: 22,
    });
    expect(await balanceOf(worker, typeId, "2026")).toMatchObject({
      unit: "days",
      taken: 2,
    });

    await switchedTo(typeId, perYear("days"));

    expect((await readAll()).map(({ days }) => days)).toEqual([2, 2, 2]);
  });

  it("goes by the save’s today, not the clock’s", async () => {
    const typeId = await offered(settings({ per: "none", unit: "days" }));
    const worker = await team.aWorker();
    const { id } = await team.added(worker, { typeId, ...gone }, today);

    // 2027 has ended by it, though not by the clock.
    const set = await policies.setPolicyType(
      base,
      typeId,
      settings({ per: "none", unit: "calendarDays" }),
      "2028-03-15",
    );

    expect(set.ok).toBe(true);
    expect(await read(worker, id)).toMatchObject({ days: 2, unit: "days" });
  });

  it.each([
    ["that doesn’t count", (unit) => settings({ per: "none", unit })],
    ["that counts per Leave year", perYear],
  ] as [string, (unit: "days" | "calendarDays") => TypeSettings][])(
    "leaves the ended Leave years of a Type %s as they were, Carry-over or none, and through what comes after",
    async (_, as) => {
      const typeId = await offered(as("days"));
      const worker = await team.aWorker();
      const at = (days: { firstDay: string; lastDay: string }) =>
        team.added(worker, { typeId, ...days }, today);
      // Friday to Monday, in August 2025.
      const long = await at({ firstDay: "2025-08-08", lastDay: "2025-08-11" });
      const last = await at(closed);
      await makeCarryOvers(db, "2027-01-05");
      const now = await at(gone);
      const readAll = async () => {
        const all = [long, last, now].map(({ id }) => read(worker, id));
        return (await Promise.all(all)).map(({ days, unit, changes }) => [
          days,
          unit,
          changes,
        ]);
      };
      const asTheyWere = [
        [2, "days", 1],
        [2, "days", 1],
      ];

      await switchedTo(typeId, as("calendarDays"));
      expect(await readAll()).toEqual([...asTheyWere, [4, "calendarDays", 2]]);
      expect(announced().map(({ id }) => id)).toEqual([now.id]);

      // Working to Thursday since 2026 takes the Friday off where Working days count.
      await worksDays(worker, 4);
      expect(await readAll()).toEqual([
        [2, "days", 1],
        [1, "days", 2],
        [4, "calendarDays", 2],
      ]);

      await switchedTo(typeId, as("days"));
      expect((await readAll()).map(([days]) => days)).toEqual([2, 1, 1]);
    },
  );

  it("counts the last ended Leave year again while the job has yet to close it, so that it closes as it reads", async () => {
    const typeId = await offered(perYear("days"));
    const worker = await team.aWorker();
    const { id } = await team.added(worker, { typeId, ...closed }, today);

    await switchedTo(typeId, perYear("calendarDays"), "2027-01-01");
    expect(await read(worker, id)).toMatchObject({
      days: 4,
      unit: "calendarDays",
      changes: 2,
    });

    await makeCarryOvers(db, "2027-01-05");
    expect(await balanceOf(worker, typeId, "2026")).toMatchObject({
      unit: "calendarDays",
      taken: 4,
    });
  });

  it("costs one day where a morning and an afternoon were entered apart, which each count whole", async () => {
    const [typeId, rolling] = [
      await offered(perYear("days")),
      await offered(perRolling("days")),
    ];
    const worker = await team.aWorker();
    const halves = async (typeId: string, day: string) =>
      [
        await team.added(
          worker,
          { typeId, firstDay: day, lastDay: day, endsMorning: true },
          today,
        ),
        await team.added(
          worker,
          { typeId, firstDay: day, lastDay: day, startsAfternoon: true },
          today,
        ),
      ].map(({ id }) => id);
    // A Friday gone, and one to come.
    const ids = await halves(typeId, "2027-03-05");
    await halves(typeId, "2027-08-06");
    await halves(rolling, "2027-03-04");

    await switchedTo(typeId, perYear("calendarDays"));
    await switchedTo(rolling, perRolling("calendarDays"));

    expect(await balanceOf(worker, typeId)).toMatchObject({
      taken: 1,
      booked: 1,
      left: 28,
    });
    expect(await cardOf(worker, rolling)).toMatchObject({ left: 119 });

    // Without the morning, the afternoon still costs the day.
    await approver.cancelOwnTimeOff(
      { workerId: worker.id, id: ids[0]! },
      today,
    );
    expect(await balanceOf(worker, typeId)).toMatchObject({ taken: 1 });
  });

  it("leaves no Change of Time off whose count stays as it was, nor an Event", async () => {
    const typeId = await offered(perYear("days"));
    const worker = await team.aWorker();
    // Monday to Friday.
    const { id } = await team.added(
      worker,
      { typeId, firstDay: "2027-08-02", lastDay: "2027-08-06" },
      today,
    );

    await switchedTo(typeId, perYear("calendarDays"));

    expect(await read(worker, id)).toEqual({
      days: 5,
      unit: "calendarDays",
      changes: 1,
    });
    expect(announced()).toEqual([]);
  });

  it("does the same for a change of Day count alone", async () => {
    const typeId = await offered(perYear("calendarDays"));
    const worker = await team.aWorker();
    const inClosed = await team.added(worker, { typeId, ...closed }, today);
    await makeCarryOvers(db, "2027-01-05");
    const inGone = await team.added(worker, { typeId, ...gone }, today);

    await switchedTo(
      typeId,
      perYear("calendarDays", { dayCount: exceptSundays }),
    );

    expect(await read(worker, inClosed.id)).toMatchObject({
      days: 4,
      changes: 1,
    });
    expect(await read(worker, inGone.id)).toMatchObject({
      days: 3,
      changes: 2,
      reason: "Day count changed",
    });
  });

  it("counts Time off across a closed Leave year's end by the year each day is in", async () => {
    const typeId = await offered(perYear("days"));
    const worker = await team.aWorker();
    // Friday 1 January 2027 to Monday 4 are the open year's.
    const span = { firstDay: "2026-12-25", lastDay: "2027-01-04" };
    const { id } = await team.added(worker, { typeId, ...span }, today);
    await makeCarryOvers(db, "2027-01-05");
    const taken = async () => [
      (await balanceOf(worker, typeId, "2026")).taken,
      (await balanceOf(worker, typeId)).taken,
    ];
    expect(await taken()).toEqual([5, 2]);

    await switchedTo(typeId, perYear("calendarDays"));
    expect(await taken()).toEqual([5, 4]);

    // To Sunday 10 January, then as if just entered.
    const longer = { ...span, lastDay: "2027-01-10" };
    const halves = { startsAfternoon: false, endsMorning: false };
    await approver.changeOwnTimeOff(
      { workerId: worker.id, id, ...longer, ...halves },
      today,
    );
    expect(await taken()).toEqual([5, 10]);
    await approver.cancelOwnTimeOff({ workerId: worker.id, id }, today);
    await team.added(worker, { typeId, ...longer }, today);
    expect(await taken()).toEqual([5, 10]);
  });

  it("counts Open Absence so far again, with no Change", async () => {
    const typeId = await offered(settings({ per: "none" }), "absence");
    const worker = await team.aWorker();
    const open = await approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId,
        firstDay: gone.firstDay,
        startsAfternoon: false,
      },
      "2027-03-09",
    );
    if (!open.ok) throw new Error(JSON.stringify(open));

    await switchedTo(
      typeId,
      settings({ per: "none", unit: "calendarDays" }),
      "2027-03-13",
    );

    const days = await approver.standingDays(
      worker.id,
      "2027-03-01",
      today,
      today,
    );
    // Friday 5 to Monday 15 March, weekends too.
    expect(days).toHaveLength(11);
    expect(
      (await approver.ownTimeOff(worker.id, open.value.id, today))?.history,
    ).toHaveLength(1);
  });

  it("is refused nothing by withdrawing it, whose Time off counts Working days again", async () => {
    const typeId = await offered(perYear("days"));
    const added = await policies.addPolicy({
      country: "TO",
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("Tonga was refused");
    const own = added.value.id;
    await policies.setPolicyType(own, typeId, perYear("calendarDays"), today);
    const worker = await team.aWorker();
    const { id } = await team.added(worker, { typeId, ...toCome }, today);
    expect(await read(worker, id)).toMatchObject({ days: 4 });

    expect(await policies.clearPolicyType(own, typeId, today)).toMatchObject({
      ok: true,
    });

    expect(await read(worker, id)).toMatchObject({ days: 2, unit: "days" });
  });

  it("leaves leave for an Occasion as it is", async () => {
    const typeId = await offered(
      settings({
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: { allowance: 10, deadline: null, mostBlocks: null },
      }),
    );
    const worker = await team.aWorker();
    const given = await team.added(
      worker,
      { typeId, ...toCome, newOccasion: { date: "2027-08-02" } },
      today,
    );
    expect(given.occasionId).not.toBeNull();

    await switchedTo(typeId, perYear("calendarDays"));

    expect(await read(worker, given.id)).toEqual({
      days: 2,
      unit: "days",
      changes: 1,
    });
    expect((await balanceOf(worker, typeId)).booked).toBe(0);
  });
});

describe("a Type per Rolling period that comes into calendar days", () => {
  it("counts every period again, whatever Leave year is closed, and back", async () => {
    const typeId = await offered(perYear("days"));
    const worker = await team.aWorker();
    const { id } = await team.added(worker, { typeId, ...closed }, today);
    await makeCarryOvers(db, "2027-01-05");
    const left = async () => (await balanceOf(worker, typeId, "2026")).left;
    expect(await left()).toBe(28);

    // Calendar days per Leave year first: 2026 stays as it closed.
    await switchedTo(typeId, perYear("calendarDays"));
    expect(await read(worker, id)).toMatchObject({ days: 2, unit: "days" });

    await switchedTo(typeId, perRolling("calendarDays"));
    expect(await read(worker, id)).toMatchObject({
      days: 4,
      unit: "calendarDays",
    });
    expect(await cardOf(worker, typeId)).toMatchObject({ left: 116 });

    await switchedTo(typeId, perRolling("days"));
    expect(await cardOf(worker, typeId)).toMatchObject({ left: 118 });

    await switchedTo(typeId, perRolling("calendarDays"));
    await switchedTo(typeId, perYear("calendarDays"));
    expect(await read(worker, id)).toMatchObject({ days: 2, unit: "days" });
    expect(await left()).toBe(28);
  });

  it("leaves a closed year's Carry-over alone when a Working pattern changes meanwhile", async () => {
    const carryOver = {
      ...noCarryOver,
      tiers: [{ cap: unlimited, expiryMonths: null }],
    } satisfies PerLeaveYear["carryOver"];
    const typeId = await offered(
      perYear("days", { carryOver, proRate: false }),
    );
    const worker = await team.aWorker();
    await team.added(worker, { typeId, ...closed }, today);
    await makeCarryOvers(db, "2027-01-05");
    const carried = async () =>
      (await balanceOf(worker, typeId)).entitlement.carryOvers?.map(
        ({ days }) => days,
      );
    await switchedTo(typeId, perRolling("calendarDays"));

    await worksDays(worker, 5);

    const { version } = await db
      .selectFrom("carryOvers")
      .select("version")
      .where("typeId", "=", typeId)
      .executeTakeFirstOrThrow();
    expect(version).toBe(1);
    await switchedTo(typeId, perYear("days", { carryOver, proRate: false }));
    expect(await carried()).toEqual([28]);
  });
});

describe("amounts already stored, as the Type is read in calendar days", () => {
  it.each([
    [5, 3],
    [3, 5],
  ])(
    "read 2 Working days on %i days a week as %i calendar days",
    async (daysAWeek, inCalendarDays) => {
      const typeId = await offered(perYear("days"));
      const rolling = await offered(perRolling("days"));
      const worker = await team.aWorker();
      await worksDays(worker, daysAWeek);
      const reason = "Because";
      const made = [
        await entitlements.addAdjustment(
          { workerId: worker.id, typeId, days: 2, reason, leaveYear: "this" },
          today,
        ),
        await entitlements.addRollingAdjustment({
          workerId: worker.id,
          typeId: rolling,
          date: today,
          unit: "days",
          amount: 2,
          reason,
        }),
      ];
      expect(made.map(({ ok }) => ok)).toEqual([true, true]);

      await switchedTo(typeId, perYear("calendarDays"));
      await switchedTo(rolling, perRolling("calendarDays"));

      const { entitlement } = await balanceOf(worker, typeId);
      expect(entitlement.days).toBe(30 + inCalendarDays);
      expect((await cardOf(worker, rolling)).entitlement).toBe(
        120 + inCalendarDays,
      );
    },
  );

  it("read a Carry-over the same way", async () => {
    const carryOver = {
      ...noCarryOver,
      tiers: [{ cap: 2, expiryMonths: null }],
    } satisfies PerLeaveYear["carryOver"];
    const typeId = await offered(perYear("days", { carryOver }));
    const worker = await team.aWorker();
    await makeCarryOvers(db, "2027-01-05");
    const carried = async () =>
      (await balanceOf(worker, typeId)).entitlement.carryOvers?.map(
        ({ days }) => days,
      );
    expect(await carried()).toEqual([2]);

    await switchedTo(typeId, perYear("calendarDays", { carryOver }));

    expect(await carried()).toEqual([3]);
  });

  it("take six days a week, not seven, where the rest day isn't counted, and seven again where it is", async () => {
    const typeId = await offered(
      perYear("calendarDays", { dayCount: exceptSundays }),
    );
    const rolling = await offered(
      perRolling("calendarDays", { dayCount: exceptSundays }),
    );
    const worker = await team.aWorker();
    const reason = "A week more";
    await entitlements.addAdjustment(
      {
        workerId: worker.id,
        typeId,
        unit: "calendarDays",
        days: 6,
        reason,
        leaveYear: "this",
      },
      today,
    );
    await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: rolling,
      date: today,
      unit: "calendarDays",
      amount: 6,
      reason,
    });
    const adjusted = async () => [
      (await balanceOf(worker, typeId)).entitlement.days - 30,
      (await cardOf(worker, rolling)).entitlement - 120,
    ];
    expect(await adjusted()).toEqual([6, 6]);

    await switchedTo(typeId, perYear("days"));
    await switchedTo(rolling, perRolling("days"));
    expect(await adjusted()).toEqual([5, 5]);

    await switchedTo(typeId, perYear("calendarDays"));
    await switchedTo(rolling, perRolling("calendarDays"));
    expect(await adjusted()).toEqual([7, 7]);
  });
});

describe("Protected days given to a Type in calendar days", () => {
  it("leave out what its Day count does, forecast and once closed", async () => {
    // Wednesday 9 September 2026.
    await heldHolidays(2026, ["2026-09-09"]);
    const ill = await offered(settings({ per: "none" }));
    const typeId = await offered(
      perYear("calendarDays", {
        dayCount: exceptSundays,
        carryOver: {
          ...noCarryOver,
          protectedBy: [{ typeId: ill, expiryMonths: null }],
        },
      }),
    );
    const worker = await team.aWorker();
    // Friday 4 to Sunday 13 September: ten days, a Holiday and two Sundays.
    await team.added(
      worker,
      { typeId: ill, firstDay: "2026-09-04", lastDay: "2026-09-13" },
      today,
    );

    const { balances } = await pageOf(worker, "2026", "2026-12-01");
    expect(
      balances.find(({ type, year }) => type.id === typeId && year === 2026)
        ?.yearEnd,
    ).toMatchObject({ protected: 7 });

    await makeCarryOvers(db, "2027-01-05");
    const { entitlement } = await balanceOf(worker, typeId);
    expect(
      entitlement.carryOvers?.flatMap(({ parts = [] }) =>
        parts.map(({ days }) => days),
      ),
    ).toEqual([7]);
  });
});

describe("what a switch would do, before it's saved", () => {
  const layer = { country: null, region: null, accountId: null };
  const calendarDays = (allowance: number) =>
    perYear("calendarDays", { allowance });

  it("says how many Workers it affects and whose Balance would newly fall below nothing, and writes nothing", async () => {
    const typeId = await offered(perYear("days", { allowance: 5 }));
    const [over, within, already, adjusted, untouched, inEnded] = [
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
    ];
    await team.added(
      inEnded,
      { typeId, firstDay: "2025-08-08", lastDay: "2025-08-11" },
      today,
    );
    await makeCarryOvers(db, "2027-01-05");
    // Friday 6 to Tuesday 10 August 2027, 3 Working days and 5 calendar days,
    // and Friday 13 too; then a Friday; then a week and a day more.
    const lastDays = { lastDay: "2027-08-10" };
    const overs = await team.added(
      over,
      { typeId, ...toCome, ...lastDays },
      today,
    );
    await team.added(
      over,
      { typeId, firstDay: "2027-08-13", lastDay: "2027-08-13" },
      today,
    );
    await team.added(
      within,
      { typeId, firstDay: "2027-08-06", lastDay: "2027-08-06" },
      today,
    );
    await team.added(
      already,
      { typeId, firstDay: "2027-08-02", lastDay: "2027-08-09" },
      today,
    );
    await entitlements.addAdjustment(
      {
        workerId: adjusted.id,
        typeId,
        days: 1,
        reason: "Because",
        leaveYear: "this",
      },
      today,
    );
    publisher.published.length = 0;

    expect(
      await policies.switchEffect(
        layer,
        { typeId, entry: calendarDays(5) },
        today,
      ),
    ).toEqual({ workers: 4, below: [over.name] });
    expect(
      await policies.switchEffect(
        layer,
        { typeId, entry: calendarDays(30) },
        today,
      ),
    ).toEqual({ workers: 4, below: [] });
    // Its Allowance alone counts nothing again.
    expect(
      await policies.switchEffect(
        layer,
        { typeId, entry: perYear("days", { allowance: 1 }) },
        today,
      ),
    ).toBeUndefined();

    expect(await read(over, overs.id)).toEqual({
      days: 3,
      unit: "days",
      changes: 1,
    });
    expect((await balanceOf(untouched, typeId)).unit).toBe("days");
    expect(publisher.published).toEqual([]);
  });

  it("names nobody for a Leave year after the next, whose Balance nobody can know yet", async () => {
    const earned = {
      accrual: "monthly",
      carryOver: {
        ...noCarryOver,
        tiers: [{ cap: unlimited, expiryMonths: 12 }],
      },
    } satisfies Partial<PerLeaveYear>;
    const typeId = await offered(perYear("days", earned));
    const [nextYears, later] = [await team.aWorker(), await team.aWorker()];
    // 23 Working days and 31 calendar days, of 30 a Leave year.
    for (const [worker, year] of [
      [nextYears, 2028],
      [later, 2029],
    ] as const) {
      await team.added(
        worker,
        { typeId, firstDay: `${year}-08-01`, lastDay: `${year}-08-31` },
        today,
      );
    }
    expect(
      await policies.switchEffect(
        layer,
        {
          typeId,
          entry: perYear("calendarDays", { ...earned, canBeTaken: "nextYear" }),
        },
        today,
      ),
    ).toEqual({ workers: 2, below: [nextYears.name] });
  });

  it("counts a Worker whose Yearly addition converts, unless it ended or is for another Country", async () => {
    const typeId = await offered(perYear("days", { allowance: 5 }));
    const adds = async (country: Country, lastYearStart: string | null) => {
      const { id: workerId } = await team.aWorker();
      await db.transaction().execute((trx) =>
        insertYearlyAddition(
          trx,
          {
            workerId,
            typeId,
            country,
            days: 2,
            firstYearStart: "2025-01-01",
            lastYearStart,
            reason: "Extra days by law",
          },
          alice,
        ),
      );
    };
    await adds("TO", null);
    await adds("TO", "2027-01-01");
    await adds("TO", "2026-01-01");
    await adds("BI", null);
    await makeCarryOvers(db, "2027-01-05");

    expect(
      await policies.switchEffect(
        layer,
        { typeId, entry: calendarDays(5) },
        today,
      ),
    ).toEqual({ workers: 2, below: [] });
  });

  it("says so per Rolling period too, and of a Policy not yet added", async () => {
    const typeId = await offered(perRolling("days", { allowance: 3 }));
    const worker = await team.aWorker();
    await team.added(worker, { typeId, ...gone }, today);
    const entry = perRolling("calendarDays", { allowance: 3 });
    const effect = { workers: 1, below: [worker.name] };

    expect(
      await policies.switchEffect(layer, { typeId, entry }, today),
    ).toEqual(effect);
    await db
      .updateTable("workerCopies")
      .set({ country: "WS" })
      .where("id", "=", worker.id)
      .execute();
    const samoa = { country: "WS", region: null, accountId: null } as const;
    expect(
      await policies.switchEffect(samoa, { typeId, entry }, today),
    ).toEqual(effect);
    expect(
      await policies.policyAt({ country: "WS", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("says it of a whole Policy set up in one go, over all its Types, and adds nothing", async () => {
    const [annual, sickness, alike] = [
      await offered(perYear("days", { allowance: 5 })),
      await offered(settings({ per: "none" }), "absence"),
      await offered(perYear("days")),
    ];
    const [over, off, both] = [
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
    ];
    // Friday 6 to Thursday 12 August 2027, 5 Working days and 7 calendar days.
    await team.added(
      over,
      { typeId: annual, firstDay: "2027-08-06", lastDay: "2027-08-12" },
      today,
    );
    await team.added(off, { typeId: sickness, ...gone }, today);
    await team.added(both, { typeId: sickness, ...gone }, today);
    await team.added(both, { typeId: annual, ...toCome }, today);
    await db
      .updateTable("workerCopies")
      .set({ country: "FJ" })
      .where(
        "id",
        "in",
        [over, off, both].map(({ id }) => id),
      )
      .execute();
    const added = { id: newId(), name: "Only this setup’s", family: "leave" };
    const setup = {
      leaveYear: null,
      holidays: null,
      timesheet: null,
      entries: {
        [annual]: perYear("calendarDays", { allowance: 5 }),
        [sickness]: settings({ per: "none", unit: "calendarDays" }),
        [alike]: perYear("days", { allowance: 9 }),
        [added.id]: perYear("calendarDays"),
      },
      inheritedUnits: {},
      newTypes: [added],
    } as PolicySetup;
    const fiji = { country: "FJ", region: null, accountId: null } as const;

    expect(await policies.setupEffect(fiji, setup, today)).toEqual({
      typeIds: [annual, sickness],
      workers: 3,
      below: [over.name],
    });

    expect(
      await policies.policyAt({ country: "FJ", region: null, accountId: null }),
    ).toBeUndefined();
    expect((await policies.listTypes()).map(({ name }) => name)).not.toContain(
      added.name,
    );
    expect(
      await policies.setupEffect(
        fiji,
        { ...setup, entries: { [alike]: perYear("days", { allowance: 9 }) } },
        today,
      ),
    ).toBeUndefined();
  });
});
