// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { createTimeOffData } from "../data/time-off.server.ts";
import { createTimeData } from "../data/workers.server.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { timeToolsAs } from "../test/tools.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const time = createTimeData(db);
const policies = createPoliciesData(db, alice, memoryPublisher());
/** Time off as an Approver writes it. */
const approver = createTimeOffData(db, alice, memoryPublisher());

type Worker = (typeof seededWorkers)[number];
const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** In England, on Acme Construction, since 2020. */
const oliver = worker("Oliver Bennett");
/** Started on 13 April 2026. */
const moussa = worker("Moussa Ndiaye");
const hannah = worker("Hannah Price");
/** Acme Construction Ltd, in the UK, and its Monthly Pay group. */
const acmeLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";
const acmeLtdMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";

const timeOffOf = (worker: Worker) =>
  createTimeOffData(
    db,
    { id: `auth0|${worker.id}`, name: worker.name, email: worker.email },
    memoryPublisher(),
  );

const ownerGrants = (worker: Worker): Grants => ({
  "app:time": ["can_use_tools"],
  [`worker:${worker.id}`]: ["can_view", "owner"],
});

// The Friday the Assistant's live checks ask on.
const today = "2026-12-18";

/** `get_my_working_days` as the User who owns `worker`'s Worker. */
const asked = (worker: Worker, input: unknown) =>
  timeToolsAs(time, {
    email: worker.email,
    grants: ownerGrants(worker),
    policies,
    timeOff: timeOffOf(worker),
    today,
  }).run("get_my_working_days", input);

/** The result of a call that gave one. */
async function resultOf(ran: ReturnType<typeof asked>) {
  const answered = await ran;
  if (answered.status !== 200 || !("result" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.result as {
    total: number;
    page: number;
    pages: number;
    counts: Record<string, number>;
    days: Record<string, unknown>[];
  };
}

const longName = "字".repeat(80);
let annual: { id: string };
let long: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  const settings = {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  } as const;
  for (const name of ["Annual leave", longName]) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings);
    if (name === longName) long = added.value;
    else annual = added.value;
  }
  const absence = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!absence.ok) throw new Error("Sickness was refused");
  await policies.setPolicyType(defaultId, absence.value.id, {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  });
  sickness = absence.value;
  // Oliver is paid by Acme Construction Ltd, which closes for Christmas Eve
  // and works the day Boxing Day is observed on, Monday 28 December.
  await owner
    .updateTable("workerCopies")
    .set({ payGroupId: acmeLtdMonthly })
    .where("id", "=", oliver.id)
    .execute();
  await owner
    .updateTable("legalEntityCopies")
    .set({
      closures: JSON.stringify([
        { date: "2026-12-24", name: "Christmas shutdown" },
      ]),
      workedHolidays: JSON.stringify(["2026-12-28"]),
    })
    .where("id", "=", acmeLtd)
    .execute();
  // He has asked for Monday 21 and the morning of Tuesday 22 December off.
  const leave = await timeOffOf(oliver).addTimeOff(
    {
      workerId: oliver.id,
      typeId: annual.id,
      firstDay: "2026-12-21",
      lastDay: "2026-12-22",
      startsAfternoon: false,
      endsMorning: true,
    },
    today,
  );
  if (!leave.ok) throw new Error(`Refused: ${JSON.stringify(leave)}`);
});

describe("get_my_working_days", () => {
  it("returns each day between two dates as a Working day, already off, a Holiday, a Closure or a day not worked", async () => {
    const result = await resultOf(
      asked(oliver, { from: "2026-12-21", to: "2026-12-28" }),
    );

    const requested = { type: "Annual leave", state: "requested" };
    expect(result).toEqual({
      total: 8,
      page: 1,
      pages: 1,
      counts: {
        working_day: 3,
        off: 1,
        holiday: 1,
        closure: 1,
        not_working_day: 2,
      },
      days: [
        {
          date: "2026-12-21",
          label: "Mon 21 Dec",
          kind: "off",
          timeOff: [{ ...requested, part: "day" }],
        },
        {
          date: "2026-12-22",
          label: "Tue 22 Dec",
          kind: "working_day",
          timeOff: [{ ...requested, part: "morning" }],
        },
        { date: "2026-12-23", label: "Wed 23 Dec", kind: "working_day" },
        {
          date: "2026-12-24",
          label: "Thu 24 Dec",
          kind: "closure",
          name: "Christmas shutdown",
        },
        {
          date: "2026-12-25",
          label: "Fri 25 Dec",
          kind: "holiday",
          name: "Christmas Day",
        },
        { date: "2026-12-26", label: "Sat 26 Dec", kind: "not_working_day" },
        { date: "2026-12-27", label: "Sun 27 Dec", kind: "not_working_day" },
        {
          date: "2026-12-28",
          label: "Mon 28 Dec",
          kind: "working_day",
          workedHoliday: "Boxing Day",
        },
      ],
    });
  });

  it("returns 25 days a page, with counts of every day asked about", async () => {
    // June 2026: 22 Working days and four weekends.
    const first = await resultOf(
      asked(hannah, { from: "2026-06-01", to: "2026-06-30" }),
    );
    expect(first).toMatchObject({
      total: 30,
      page: 1,
      pages: 2,
      counts: { working_day: 22, not_working_day: 8, holiday: 0 },
    });
    expect(first.days).toHaveLength(25);
    expect(first.days.at(-1)).toMatchObject({ date: "2026-06-25" });

    const second = await resultOf(
      asked(hannah, { from: "2026-06-01", to: "2026-06-30", page: 2 }),
    );
    expect(second).toMatchObject({ total: 30, page: 2, pages: 2 });
    expect(second.counts).toEqual(first.counts);
    expect(second.days.map(({ date }) => date)).toEqual([
      "2026-06-26",
      "2026-06-27",
      "2026-06-28",
      "2026-06-29",
      "2026-06-30",
    ]);
  });

  it("marks the days outside the User's employment", async () => {
    // Moussa started on Monday 13 April 2026.
    const { days } = await resultOf(
      asked(moussa, { from: "2026-04-10", to: "2026-04-13" }),
    );
    expect(days).toEqual([
      {
        date: "2026-04-10",
        label: "Fri 10 Apr",
        kind: "working_day",
        outsideEmployment: "beforeStartDate",
      },
      expect.objectContaining({ outsideEmployment: "beforeStartDate" }),
      expect.objectContaining({ outsideEmployment: "beforeStartDate" }),
      { date: "2026-04-13", label: "Mon 13 Apr", kind: "working_day" },
    ]);
  });

  it("takes the User's own today for how far their Open Absence reaches, over Time's, which is UTC's", async () => {
    // Moussa has been off sick since Monday 14 December, with no end date.
    const open = await approver.addOpenAbsence(
      {
        workerId: moussa.id,
        typeId: sickness.id,
        firstDay: "2026-12-14",
        startsAfternoon: false,
      },
      "2026-12-14",
    );
    expect(open.ok).toBe(true);
    const week = { from: "2026-12-14", to: "2026-12-18" };
    const offOn = async (input: object) =>
      (await resultOf(asked(moussa, { ...week, ...input }))).days
        .filter(({ kind }) => kind === "off")
        .map(({ date }) => date);

    // Time's today is Friday 18 December: in Bogotá it's still Thursday.
    expect(await offOn({ today: "2026-12-17" })).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
    ]);
    expect(await offOn({})).toHaveLength(5);

    expect(await asked(moussa, { ...week, today: "2026-12-20" })).toMatchObject(
      {
        status: 200,
        refusal: {
          reason: "refused",
          message: expect.stringContaining("never more than a day from"),
        },
      },
    );
  });

  it("declares that it carries Holidays' data", async () => {
    const listed = await timeToolsAs(time, {
      policies,
      timeOff: timeOffOf(oliver),
    }).list();
    expect(listed).toMatchObject({
      status: 200,
      tools: expect.arrayContaining([
        expect.objectContaining({
          name: "get_my_working_days",
          kind: "reads",
          carriesHolidays: true,
        }),
        expect.objectContaining({
          name: "get_my_time_off",
          carriesHolidays: false,
        }),
      ]),
    });
  });

  it("refuses dates that aren't dates, are the wrong way round, or are over a year apart", async () => {
    for (const input of [
      { from: "next monday", to: "2026-12-28" },
      { from: "2026-12-28", to: "2026-12-21" },
      { from: "2026-01-01", to: "2027-01-02" },
    ]) {
      expect(await asked(oliver, input)).toEqual({
        status: 200,
        refusal: {
          reason: "invalid_input",
          message: expect.stringContaining("The input doesn't fit"),
        },
      });
    }
  });

  it("refuses a User with no Worker of their own", async () => {
    const ran = await timeToolsAs(time, {
      email: "alice@example.com",
      policies,
      timeOff: timeOffOf(oliver),
      today,
    }).run("get_my_working_days", { from: "2026-12-21", to: "2026-12-27" });
    expect(ran).toEqual({
      status: 200,
      refusal: {
        reason: "refused",
        message:
          "The User has no Worker of their own, so Time holds no Time off, Balances or Working days for them. Tell them so.",
      },
    });
  });

  it("stays under 16 KB with a full page of days, each held by Time off of a Type with the longest name", async () => {
    const leave = await timeOffOf(hannah).addTimeOff(
      {
        workerId: hannah.id,
        typeId: long.id,
        firstDay: "2027-03-01",
        lastDay: "2027-03-31",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(leave.ok).toBe(true);

    const ran = await asked(hannah, { from: "2027-03-01", to: "2027-03-31" });
    if (ran.status !== 200 || !("result" in ran)) throw new Error("Refused");
    const { days } = await resultOf(Promise.resolve(ran));

    expect(days).toHaveLength(25);
    for (const day of days) {
      expect(day.timeOff).toEqual([
        { type: longName, state: "requested", part: "day" },
      ]);
    }
    expect(ran.bytes).toBeLessThan(resultLimitBytes);
  });
});
