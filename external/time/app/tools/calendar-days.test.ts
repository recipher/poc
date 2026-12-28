// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

import { makeCarryOvers } from "../data/carry-overs.server.ts";
import type { DayCount } from "../lib/day-counts.ts";
import {
  type Counting,
  noCarryOver,
  type PerLeaveYear,
} from "../lib/policies.ts";
import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import tools from "./tools.json";

// Leave in calendar days (ADR 0119) as the Tools give it: always named as
// calendar days, saying which of them don't count, and never added to
// Working days. Every Worker is in the Netherlands, off work at weekends,
// with a Holiday on Friday 25 December 2026.

const team = await toolFixtures();
const today = "2026-06-15";

const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

/** Offers a Type counted as `counting` says, its unit calendar days. */
const offered = async (name: string, counting: Counting) =>
  (
    await team.offered(name, "leave", {
      approval: true,
      backdating: "unlimited",
      counting,
    })
  ).id;

const yearly: PerLeaveYear = {
  per: "leaveYear",
  unit: "calendarDays",
  allowance: 30,
  carryOver: noCarryOver,
};

let everyDay = "";
let someDays = "";
let within = "";
let uncounted = "";
let working = "";

beforeAll(async () => {
  everyDay = await offered("Férias", yearly);
  someDays = await offered("Jours ouvrables", {
    ...yearly,
    dayCount: exceptSundays,
    schedulingRules: [
      {
        kind: "requirement",
        id: "01JREQUIREMENT0000000000CD",
        length: { amount: 12, unit: "days" },
      },
      {
        kind: "total",
        id: "01JREQUIREMENT0000000000CT",
        length: { amount: 24, unit: "days" },
      },
    ],
  });
  within = await offered("Care leave", {
    per: "rolling",
    unit: "calendarDays",
    dayCount: { days: "exceptHolidays" },
    allowance: 10,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
  });
  uncounted = await offered("Unpaid leave", {
    per: "none",
    unit: "calendarDays",
    dayCount: { days: "exceptHolidays" },
  });
  working = await offered("Study leave", { ...yearly, unit: "days" });
});

/** A Worker in the Netherlands. */
async function aWorker() {
  const worker = await team.aWorker();
  await team.owner
    .updateTable("workerCopies")
    .set({ country: "NL" })
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

/** Asks for Monday 21 to Sunday 27 December 2026 of the Type. */
const christmasWeek = { firstDay: "2026-12-21", lastDay: "2026-12-27" };

type Row = Record<string, unknown>;
interface Balances {
  types: { items: Row[] };
  balances: { items: Row[] };
}

const mine = (worker: Worker) =>
  resultOf<Balances & { timeOff: { items: Row[] } }>(
    team.toolsForOwner(worker, today).run("get_my_time_off", {}),
  );
const theirs = (worker: Worker) =>
  resultOf<Balances & { leave: { items: Row[] } }>(
    team.toolsFor([worker], today).run("get_worker_leave", {
      worker: worker.id,
    }),
  );

const ofType = (rows: Row[], typeId: string) =>
  rows.filter((row) => row.typeId === typeId);

describe("leave in calendar days, to its Worker and their Approver", () => {
  it("is named so, apart from Working days, and says which days don't count", async () => {
    const worker = await aWorker();
    await team.added(worker, { typeId: someDays, ...christmasWeek }, today);
    await team.added(
      worker,
      { typeId: everyDay, firstDay: "2026-07-03", lastDay: "2026-07-06" },
      today,
    );
    const own = await mine(worker);
    const forApprover = await theirs(worker);

    for (const { balances } of [own, forApprover]) {
      expect(ofType(balances.items, someDays)).toMatchObject([
        {
          unit: "calendar days",
          daysNotCounted: "Holidays and Sundays",
          entitlement: 30,
        },
      ]);
      const [every] = ofType(balances.items, everyDay);
      expect(every).toMatchObject({ unit: "calendar days", awaiting: 4 });
      expect(every).not.toHaveProperty("daysNotCounted");
      const [inWorkingDays] = ofType(balances.items, working);
      expect(inWorkingDays).toMatchObject({ unit: "working days" });
      expect(inWorkingDays).not.toHaveProperty("daysNotCounted");
    }
    for (const pieces of [own.timeOff.items, forApprover.leave.items]) {
      expect(ofType(pieces, someDays)).toMatchObject([
        { inCalendarDays: true, daysNotCounted: "Holidays and Sundays" },
      ]);
      const [every] = ofType(pieces, everyDay);
      expect(every).toMatchObject({ days: 4, inCalendarDays: true });
      expect(every).not.toHaveProperty("daysNotCounted");
    }
  });

  it("keeps to the days a closed Leave year counted, whatever counts since", async () => {
    const typeId = await offered("Vacaciones", yearly);
    const worker = await aWorker();
    await makeCarryOvers(team.db, "2027-01-05");
    const { id } = await team.policies.defaultPolicy();
    await team.policies.setPolicyType(id, typeId, {
      approval: true,
      backdating: "unlimited",
      counting: { ...yearly, dayCount: exceptSundays },
    });
    const inYear = async (year: number) =>
      ofType(
        (
          await resultOf<Balances>(
            team
              .toolsForOwner(worker, "2027-01-05")
              .run("get_my_time_off", { year }),
          )
        ).balances.items,
        typeId,
      )[0];

    expect(await inYear(2026)).not.toHaveProperty("daysNotCounted");
    expect(await inYear(2027)).toHaveProperty(
      "daysNotCounted",
      "Holidays and Sundays",
    );
  });

  it("says so of a Balance that isn't the Leave year's", async () => {
    const worker = await aWorker();
    for (const { balances } of [await mine(worker), await theirs(worker)]) {
      expect(ofType(balances.items, within)).toMatchObject([
        {
          unit: "calendar days",
          daysNotCounted: "Holidays",
          entitlement: 10,
        },
      ]);
    }
  });

  it("says so on a Type with no Balance, and on no other", async () => {
    const worker = await aWorker();
    for (const { types } of [await mine(worker), await theirs(worker)]) {
      expect(
        types.items.filter((type) => "inCalendarDays" in type),
      ).toMatchObject([
        { id: uncounted, inCalendarDays: true, daysNotCounted: "Holidays" },
      ]);
    }
  });

  it("words its rules' lengths in calendar days", async () => {
    const worker = await aWorker();
    await team.added(worker, { typeId: someDays, ...christmasWeek }, today);

    const [balance] = ofType((await mine(worker)).balances.items, someDays);

    expect(balance).toMatchObject({
      scheduling: {
        requirements: expect.arrayContaining([
          expect.objectContaining({ rule: "12 calendar days in one go" }),
          expect.objectContaining({
            rule: "24 calendar days in the Leave year",
            partlyBooked: expect.objectContaining({
              stillToBook: expect.stringMatching(/^\d+ calendar days$/),
            }),
          }),
        ]),
      },
    });
  });

  it("says so of leave for an Arrival, as it was fixed", async () => {
    const typeId = await offered("Birth leave", {
      per: "arrival",
      unit: "calendarDays",
      dayCount: exceptSundays,
      allowance: 28,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
      mostBlocks: null,
    });
    const worker = await aWorker();
    await team.added(
      worker,
      {
        typeId,
        firstDay: "2026-07-03",
        lastDay: "2026-07-06",
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-07-01" },
      },
      today,
    );

    const { balances, timeOff } = await mine(worker);

    expect(ofType(balances.items, typeId)).toMatchObject([
      {
        unit: "calendar days",
        daysNotCounted: "Holidays and Sundays",
        awaiting: 3,
      },
    ]);
    expect(ofType(timeOff.items, typeId)).toMatchObject([
      { inCalendarDays: true, daysNotCounted: "Holidays and Sundays", days: 3 },
    ]);
  });

  it("says so of what a Type gives each time something happens, and of what's left of one", async () => {
    const typeId = await offered("Wedding leave", {
      per: "occasion",
      unit: "calendarDays",
      dayCount: exceptSundays,
      proRate: false,
      gives: { allowance: 15, deadline: null, mostBlocks: null },
    });
    const worker = await aWorker();
    await team.added(
      worker,
      {
        typeId,
        firstDay: "2026-07-03",
        lastDay: "2026-07-06",
        newOccasion: { date: "2026-07-03" },
      },
      today,
    );

    const { types, balances, timeOff } = await mine(worker);

    const saysSo = {
      unit: "calendar days",
      daysNotCounted: "Holidays and Sundays",
    };
    expect(types.items.find(({ id }) => id === typeId)).toMatchObject({
      gives: saysSo,
    });
    expect(ofType(balances.items, typeId)).toMatchObject([saysSo]);
    expect(ofType(timeOff.items, typeId)).toMatchObject([
      { inCalendarDays: true, daysNotCounted: "Holidays and Sundays", days: 3 },
    ]);
  });
});

describe("a team's leave in calendar days", () => {
  it("says which days don't count, on leave and on requests to decide", async () => {
    const worker = await aWorker();
    await team.added(worker, { typeId: someDays, ...christmasWeek }, today);
    const as = team.toolsFor([worker], today);

    const { leave } = await resultOf<{ leave: Row[] }>(
      as.run("find_team_leave", { from: "2026-12-21", to: "2026-12-31" }),
    );
    const { requests } = await resultOf<{ requests: Row[] }>(
      as.run("find_leave_requests", {}),
    );

    for (const rows of [leave, requests]) {
      expect(rows).toMatchObject([
        { inCalendarDays: true, daysNotCounted: "Holidays and Sundays" },
      ]);
    }
  });
});

describe("request_leave, of leave in calendar days", () => {
  it("counts the weekend, names the days that don't count, and leaves calendar days", async () => {
    const worker = await aWorker();
    const card = await team.cardOf(
      worker,
      {
        typeId: someDays,
        firstDay: "2026-12-14",
        lastDay: "2026-12-20",
      },
      today,
    );

    expect(card).toContain(
      "Jours ouvrables, Mon 14 to Sun 20 Dec, 6 calendar days. Not counted: 1 Sunday.",
    );
    expect(card).toContain("Leaves 24 calendar days of Jours ouvrables");
    expect(
      await team.cardOf(worker, { typeId: someDays, ...christmasWeek }, today),
    ).toMatch(/Not counted: 1 Sunday, .*Christmas Day/);
  });
});

it("tells the model never to add calendar days to Working days, wherever a Tool gives them", () => {
  for (const name of [
    "get_my_time_off",
    "get_worker_leave",
    "find_team_leave",
    "find_leave_requests",
  ]) {
    expect(
      tools.tools.find((tool) => tool.name === name)?.description,
      name,
    ).toContain("never add them to working days");
  }
});
