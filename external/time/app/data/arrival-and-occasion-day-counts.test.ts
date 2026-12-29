// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { arrivalEntitlementsOf, fixedAllowanceOf } from "../lib/arrivals.ts";
import type { DayCount } from "../lib/day-counts.ts";
import {
  type ArrivalSetting,
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { receive } from "./receive.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Leave for an Arrival or an Occasion in calendar days (ADR 0119), as
// Brazil's 10 days for a father are: each keeps the Day count it was made
// with. Each case takes its own Worker, in Tonga, where Monday 6 July 2026
// is a Holiday.

const team = await toolFixtures();
const { db, owner, policies, approver, alice } = team;
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
const today = "2026-06-15";

const every: DayCount = { days: "every" };
const exceptHolidays: DayCount = { days: "exceptHolidays" };
const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

let events = 0;
/** Holds Tonga's Holidays of 2026, on `dates` alone. */
const heldHolidays = (dates: readonly string[], on = today) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: `01KJ00000000000000000HC${String((events += 1)).padStart(3, "0")}`,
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
    on,
  );
beforeAll(async () => {
  await heldHolidays(["2026-07-06"]);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  // Every seeded Worker's, so a case makes only its own Worker's.
  await makeCarryOvers(db, "2027-01-05");
});

/** 10 calendar days an Arrival, 15 for two or more, unless `setting` says otherwise. */
const perArrival = (setting: Partial<ArrivalSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit: "calendarDays",
    allowance: 10,
    allowanceForSeveral: 15,
    window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
    mostBlocks: null,
    ...setting,
  },
});
/** 15 calendar days an Occasion, unless `setting` says otherwise. */
const perOccasion = (setting: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "calendarDays",
    proRate: false,
    gives: { allowance: 15, deadline: null, mostBlocks: null },
    ...setting,
  },
});

let named = 0;
const offered = async (
  set: TypeSettings,
  family: "leave" | "absence" = "leave",
) => (await team.offered(`Offered ${(named += 1)}`, family, set)).id;
const setTo = async (typeId: string, to: TypeSettings) => {
  const { id } = await policies.defaultPolicy();
  expect(await policies.setPolicyType(id, typeId, to, setUpDay)).toMatchObject({
    ok: true,
  });
};

/** What new Time off is for: a birth, or a thing that happened, on 1 June 2026. */
const forNew = {
  arrival: {
    newArrival: {
      kind: "birth" as const,
      children: 1,
      expectedDate: "2026-06-01",
    },
  },
  occasion: { newOccasion: { date: "2026-06-01" } },
};
const ways = [
  ["an Arrival", "arrival", perArrival],
  ["an Occasion", "occasion", perOccasion],
] as const;

/** Friday 3 to Monday 6 July 2026, the Holiday. */
const longWeekend = { firstDay: "2026-07-03", lastDay: "2026-07-06" };

const read = async (worker: Worker, id: string) =>
  (await approver.ownTimeOff(worker.id, id, today))!.timeOff;
const arrivalOf = async (worker: Worker, on = today) =>
  (await approver.arrivals(worker.id, on))[0]!;
const occasionOf = async (worker: Worker, on = today) =>
  (await approver.occasions(worker.id, on))[0]!;

describe.each(ways)("leave in calendar days for %s", (_, per, settings) => {
  it("counts the days its Day count does", async () => {
    const counted = [];
    for (const dayCount of [undefined, every, exceptHolidays, exceptSundays]) {
      const typeId = await offered(settings(dayCount && { dayCount }));
      const worker = await team.aWorker();
      const { id } = await team.added(
        worker,
        { typeId, ...longWeekend, ...forNew[per] },
        today,
      );
      const { unit, days } = await read(worker, id);
      counted.push([unit, days]);
    }

    expect(counted).toEqual([
      ["calendarDays", 4],
      ["calendarDays", 4],
      ["calendarDays", 3],
      ["calendarDays", 2],
    ]);
  });

  it("keeps the Day count it was made with, whatever its Policy says next", async () => {
    const typeId = await offered(settings({ dayCount: exceptSundays }));
    const worker = await team.aWorker();
    const { id } = await team.added(
      worker,
      { typeId, ...longWeekend, ...forNew[per] },
      today,
    );

    await setTo(typeId, settings());

    expect(await read(worker, id)).toMatchObject({
      dayCount: exceptSundays,
      days: 2,
    });
    // Friday 3 to Sunday 12 July: ten days, less two Sundays and the Holiday.
    const moved = await team.timeOffOf(worker).changeOwnTimeOff(
      {
        id,
        workerId: worker.id,
        firstDay: "2026-07-03",
        lastDay: "2026-07-12",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(moved).toMatchObject({ ok: true, value: { days: 7 } });
    // More of it counts so too: Friday 17 to Sunday 19 July.
    const same =
      per === "arrival"
        ? { arrivalId: (await arrivalOf(worker)).id }
        : { occasionId: (await occasionOf(worker)).id };
    expect(
      await team.added(
        worker,
        { typeId, firstDay: "2026-07-17", lastDay: "2026-07-19", ...same },
        today,
      ),
    ).toMatchObject({ days: 2 });
  });

  it("has no Half days, and refuses leave on days that all go uncounted", async () => {
    const typeId = await offered(settings({ dayCount: exceptSundays }));
    const worker = await team.aWorker();
    const ask = (more: object) =>
      team.timeOffOf(worker).addTimeOff(
        {
          workerId: worker.id,
          typeId,
          ...longWeekend,
          startsAfternoon: false,
          endsMorning: false,
          ...forNew[per],
          ...more,
        },
        today,
      );

    expect(await ask({ endsMorning: true })).toEqual({
      ok: false,
      failure: "noHalfDays",
    });
    expect(await ask({ firstDay: "2026-07-05" })).toEqual({
      ok: false,
      failure: "noDaysCounted",
    });
  });
});

it("gives an Arrival its whole calendar days, and another amount for two or more children", async () => {
  const typeId = await offered(perArrival());
  for (const [children, allowance] of [
    [1, 10],
    [2, 15],
  ] as const) {
    const worker = await team.aWorker();
    await team.added(
      worker,
      {
        typeId,
        ...longWeekend,
        newArrival: { ...forNew.arrival.newArrival, children },
      },
      today,
    );
    const arrival = await arrivalOf(worker);
    const [fixed] = arrival.types;
    expect(fixed).toMatchObject({
      setting: { unit: "calendarDays" },
      awaiting: 4,
    });
    expect(fixedAllowanceOf(fixed!, arrival.children)).toBe(allowance);
  }
});

describe.each(ways)(
  "a Holiday moved during leave for %s",
  (_, per, settings) => {
    it("Recounts days to come only where its Day count leaves Holidays out", async () => {
      // Friday 7 to Monday 10 August 2026.
      const span = { firstDay: "2026-08-07", lastDay: "2026-08-10" };
      const [leavesOut, countsEvery, inWeeks] = await Promise.all(
        [
          settings({ dayCount: exceptHolidays }),
          settings(),
          settings({ unit: "weeks" }),
        ].map(async (set) => {
          const typeId = await offered(set);
          const worker = await team.aWorker();
          const { id } = await team.added(
            worker,
            { typeId, ...span, ...forNew[per] },
            today,
          );
          return () => read(worker, id);
        }),
      );

      await heldHolidays(["2026-07-06", "2026-08-08"]);

      expect(await leavesOut!()).toMatchObject({ days: 3 });
      expect(await countsEvery!()).toMatchObject({ days: 4 });
      expect(await inWeeks!()).toMatchObject({ days: 4 });

      await heldHolidays(["2026-07-06"]);

      expect(await leavesOut!()).toMatchObject({ days: 4 });
    });

    it("isn't followed by a Recount of days gone, nor is a Working pattern", async () => {
      const typeId = await offered(settings({ dayCount: exceptHolidays }));
      const worker = await team.aWorker();
      const { id } = await team.added(
        worker,
        {
          typeId,
          firstDay: "2026-06-05",
          lastDay: "2026-06-08",
          ...forNew[per],
        },
        today,
      );

      await heldHolidays(["2026-07-06", "2026-06-06"]);
      const added = await patterns.addPattern(
        {
          workerId: worker.id,
          from: "2026-05-25",
          weeks: 1,
          minutes: [480, 480, 0, 0, 0, 0, 0],
        },
        today,
      );

      expect(added.ok).toBe(true);
      expect(await read(worker, id)).toMatchObject({ days: 4 });
      await heldHolidays(["2026-07-06"]);
    });
  },
);

it("still Recounts leave for an Arrival in Working days by them, once its Type counts per Leave year in calendar days", async () => {
  const typeId = await offered(perArrival({ unit: "days" }));
  const worker = await team.aWorker();
  // Monday 10 to Sunday 16 August 2026.
  const { id } = await team.added(
    worker,
    {
      typeId,
      firstDay: "2026-08-10",
      lastDay: "2026-08-16",
      ...forNew.arrival,
    },
    today,
  );
  await setTo(typeId, {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      unit: "calendarDays",
      allowance: 30,
      carryOver: noCarryOver,
    },
  });

  await heldHolidays(["2026-07-06", "2026-08-12"]);

  expect(await read(worker, id)).toMatchObject({ unit: "days", days: 4 });
  await heldHolidays(["2026-07-06"]);
});

describe("Open Absence for an Occasion in calendar days", () => {
  /** Opens it for a Worker of the case's own from `firstDay`, asked that day. */
  const opened = async (typeId: string, firstDay: string, by?: Worker) => {
    const worker = by ?? (await team.aWorker());
    const open = await approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId,
        firstDay,
        startsAfternoon: false,
        ...forNew.occasion,
      },
      firstDay,
    );
    if (!open.ok) throw new Error(JSON.stringify(open));
    return { worker, id: open.value.id };
  };
  const countedOn = async (worker: Worker, on: string) => {
    const { taken, booked } = await occasionOf(worker, on);
    return taken + booked;
  };

  it("grows each day its Day count counts", async () => {
    const typeId = await offered(
      perOccasion({ dayCount: exceptSundays }),
      "absence",
    );
    const { worker, id } = await opened(typeId, "2026-07-03");

    const grown = [];
    for (const on of ["2026-07-03", "2026-07-04", "2026-07-05", "2026-07-06"]) {
      grown.push(await countedOn(worker, on));
    }

    expect(grown).toEqual([1, 2, 2, 2]);
    expect(
      await approver.endOpenAbsence(
        {
          workerId: worker.id,
          id,
          lastDay: "2026-07-06",
          endsMorning: false,
        },
        "2026-07-06",
      ),
    ).toMatchObject({ ok: true, value: { days: 2 } });
  });

  it("is given back only the days its Day count counts of Leave cancelled inside it", async () => {
    const typeId = await offered(
      perOccasion({ dayCount: exceptHolidays }),
      "absence",
    );
    const other = await offered(perOccasion());
    const worker = await team.aWorker();
    const leave = await team.added(
      worker,
      { typeId: other, ...longWeekend, newOccasion: { date: "2026-06-02" } },
      today,
    );
    // From Wednesday 1 July, into that Leave.
    const { id } = await opened(typeId, "2026-07-01", worker);
    const on = "2026-07-08";
    // Writes it up to that day.
    await heldHolidays(["2026-07-06"], on);
    const days = async () =>
      (await approver.occasions(worker.id, on))
        .find((occasion) => occasion.typeId === typeId)!
        .counted.map(({ date }) => date.slice(-2));
    expect(await days()).toEqual(["01", "02", "07", "08"]);

    const cancelled = await approver.cancelTimeOff(
      { id: leave.id, workerId: worker.id, reason: "Unwell" },
      on,
    );

    expect(cancelled).toMatchObject({ ok: true });
    expect(await days()).toEqual(["01", "02", "03", "04", "05", "07", "08"]);
    expect(id).toBeTruthy();
  });
});

describe("the Working days leave with a Day count protects", () => {
  // Its rest day is Monday, which everyone here works.
  const exceptMondays: DayCount = {
    days: "exceptHolidaysAndRestDay",
    restDay: 1,
  };
  /** Annual leave, 25 days of which 5 carry, `protectors` keeping the rest. */
  const protectedAnnual = (...protectors: string[]) =>
    offered({
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: protectors.map((typeId) => ({
            typeId,
            expiryMonths: 12,
          })),
        },
      },
    });
  /** What its year end would do, said in its last weeks: on Monday 16 November. */
  const forecast = async (worker: Worker, typeId: string) => {
    const figures = await leaveYearFigures(db, [worker.id], {
      today: "2026-11-16",
    });
    return figures
      .get(worker.id)!
      .years[0]!.balances.find(({ type }) => type.id === typeId)!.yearEnd;
  };

  it.each(ways)(
    "are all those inside leave for %s, the ones it doesn't count too, before the year ends and after",
    async (_, per, settings) => {
      const typeId = await offered(
        settings({ dayCount: exceptMondays, unit: "calendarDays" }),
      );
      const annual = await protectedAnnual(typeId);
      const worker = await team.aWorker();
      // Monday 1 to Sunday 14 June 2026: 12 days, and 10 Working days.
      const { id } = await team.added(
        worker,
        {
          typeId,
          firstDay: "2026-06-01",
          lastDay: "2026-06-14",
          ...forNew[per],
        },
        today,
      );
      expect(await read(worker, id)).toMatchObject({ days: 12 });

      expect(await forecast(worker, annual)).toMatchObject({ protected: 10 });

      await makeCarryOvers(db, "2027-01-05");
      const parts = async () =>
        (await readCarryOvers(db, [worker.id])).find(
          (made) => made.typeId === annual,
        )?.parts;
      expect(await parts()).toMatchObject([{ covered: 10, days: 10 }]);

      // Fixed again, for a week more of it: Monday 15 to Friday 19 June.
      const same =
        per === "arrival"
          ? { arrivalId: (await arrivalOf(worker)).id }
          : { occasionId: (await occasionOf(worker)).id };
      await team.added(
        worker,
        { typeId, firstDay: "2026-06-15", lastDay: "2026-06-19", ...same },
        "2027-01-05",
      );
      expect(await parts()).toMatchObject([{ covered: 15, days: 15 }]);
    },
  );

  /** A Type for no Arrival or Occasion, by its Day count, however it counts. */
  const plain = (
    counting: "leaveYear" | "rolling" | "none",
    approval = true,
  ): TypeSettings => ({
    approval,
    backdating: "unlimited",
    counting:
      counting === "leaveYear"
        ? {
            per: "leaveYear",
            unit: "calendarDays",
            dayCount: exceptMondays,
            allowance: 30,
            carryOver: noCarryOver,
          }
        : counting === "rolling"
          ? {
              per: "rolling",
              unit: "calendarDays",
              dayCount: exceptMondays,
              allowance: 30,
              proRate: false,
              length: { count: 12, unit: "months" },
              runs: "backward",
            }
          : { per: "none", unit: "calendarDays", dayCount: exceptMondays },
  });

  it.each(["leaveYear", "rolling", "none"] as const)(
    "are all those inside Time off of a Type for neither, counted per %s, before the year ends and after",
    async (counting) => {
      const typeId = await offered(plain(counting));
      const annual = await protectedAnnual(typeId);
      const worker = await team.aWorker();
      // Monday 1 to Sunday 14 June 2026: 12 days, and 10 Working days.
      const { id } = await team.added(
        worker,
        { typeId, firstDay: "2026-06-01", lastDay: "2026-06-14" },
        today,
      );
      expect(await read(worker, id)).toMatchObject({ days: 12 });

      expect(await forecast(worker, annual)).toMatchObject({ protected: 10 });

      await makeCarryOvers(db, "2027-01-05");
      const parts = async () =>
        (await readCarryOvers(db, [worker.id])).find(
          (made) => made.typeId === annual,
        )?.parts;
      expect(await parts()).toMatchObject([{ covered: 10, days: 10 }]);

      // Fixed again, for a week more of it: Monday 15 to Friday 19 June.
      await team.added(
        worker,
        { typeId, firstDay: "2026-06-15", lastDay: "2026-06-19" },
        "2027-01-05",
      );
      expect(await parts()).toMatchObject([{ covered: 15, days: 15 }]);
    },
  );

  it("are those of Open Absence so far for no Occasion too", async () => {
    const typeId = await offered(plain("none", false), "absence");
    const annual = await protectedAnnual(typeId);
    const worker = await team.aWorker();
    const open = await approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId,
        firstDay: "2026-11-05",
        startsAfternoon: false,
      },
      "2026-11-05",
    );
    expect(open).toMatchObject({ ok: true });

    // Thursday 5 to Monday 16 November: 8 Working days, two of them Mondays.
    expect(await forecast(worker, annual)).toMatchObject({ protected: 8 });
  });

  it("are those of Open Absence so far, but any other Time off holds", async () => {
    const typeId = await offered(
      perOccasion({ dayCount: exceptMondays }),
      "absence",
    );
    const other = await offered(
      { approval: false, backdating: "unlimited", counting: { per: "none" } },
      "absence",
    );
    const annual = await protectedAnnual(typeId);
    const worker = await team.aWorker();
    // Monday 9 November 2026, a day it doesn't count.
    await team.added(
      worker,
      { typeId: other, firstDay: "2026-11-09", lastDay: "2026-11-09" },
      today,
    );
    const open = await approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId,
        firstDay: "2026-11-05",
        startsAfternoon: false,
        ...forNew.occasion,
      },
      "2026-11-05",
    );
    expect(open).toMatchObject({ ok: true });

    // Thursday 5 to Monday 16 November: 8 Working days, less Monday 9.
    expect(await forecast(worker, annual)).toMatchObject({ protected: 7 });
  });
});

it("takes an Adjustment to an Arrival in whole calendar days", async () => {
  const typeId = await offered(perArrival({ dayCount: exceptHolidays }));
  const worker = await team.aWorker();
  await team.added(
    worker,
    { typeId, ...longWeekend, ...forNew.arrival },
    today,
  );
  const { id: arrivalId } = await arrivalOf(worker);
  const adjust = (amount: number) =>
    entitlements.addArrivalAdjustment({
      workerId: worker.id,
      arrivalId,
      typeId,
      amount,
      extension: null,
      reason: "Born early",
    });

  expect(await adjust(1.5)).toEqual({ ok: false, failure: "notWhole" });
  expect(await adjust(3)).toMatchObject({ ok: true, value: { amount: 3 } });

  const [listed] = arrivalEntitlementsOf(
    [await arrivalOf(worker)],
    workingCalendarOf(
      (await team.time.workingCalendarInput(worker.id, [2026]))!,
    ),
    today,
  );
  expect(listed).toMatchObject({
    unit: "calendarDays",
    allowance: 13,
    figure: "10 calendar days left",
    adjusted: ["Added 3 calendar days: “Born early”."],
  });
});

it("doesn't change an Occasion's Case to one that counts other days", async () => {
  const gives = {
    cases: ["Marriage", "A move"].map((name) => ({
      name,
      allowance: 15,
      deadline: null,
      mostBlocks: null,
    })),
  };
  const typeId = await offered(perOccasion({ gives }));
  const worker = await team.aWorker();
  await team.added(
    worker,
    {
      typeId,
      ...longWeekend,
      newOccasion: { date: "2026-06-01", caseName: "Marriage" },
    },
    today,
  );
  const { id, date } = await occasionOf(worker);
  const toMove = () =>
    approver.editOccasion(
      { id, workerId: worker.id, date, caseName: "A move" },
      "approver",
    );

  await setTo(typeId, perOccasion({ gives, dayCount: exceptHolidays }));
  expect(await toMove()).toEqual({ ok: false, failure: "unitDiffers" });

  await setTo(typeId, perOccasion({ gives }));
  expect(await toMove()).toMatchObject({ ok: true });
});
