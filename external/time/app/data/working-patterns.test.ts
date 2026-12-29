// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { SnapshotHoliday, TimeEvent, WorkerRecord } from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { doesNotCount } from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { recount } from "./recount.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Worker's Working patterns: an Approver adds, edits and removes them,
// each a Change in the pattern's History; they decide the Worker's
// Working days and their lengths in place of the Working week; and each
// change Recounts every counted day from the earliest date it affects,
// days gone included, in its own transaction. Each case takes its own
// Worker, in a Country no seeded Worker shares.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const system = { id: "system", name: "System", email: "" };

/** The day Time off is entered on, a Monday. */
const entered = "2026-06-15";

/** What the pattern writes publish once they commit. */
const publisher = memoryPublisher<TimeEvent>();
const patterns = createWorkingPatternsData(db, tom, publisher);
const timeOff = () => createTimeOffData(db, tom, memoryPublisher<TimeEvent>());

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const policies = createPoliciesData(db, by, memoryPublisher());
  const { id: defaultPolicy } = await policies.defaultPolicy();
  const offer = async (
    name: string,
    family: "leave" | "absence",
    approval: boolean,
  ) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      defaultPolicy,
      added.value.id,
      {
        approval,
        backdating: approval ? "none" : "unlimited",
        counting: approval
          ? {
              per: "leaveYear",
              allowance: 25,
              carryOver: {
                tiers: [{ cap: 5, expiryMonths: 3 }],
                deficitCarries: false,
                protectedBy: [],
              },
            }
          : doesNotCount,
      },
      setUpDay,
    );
    return added.value;
  };
  annual = await offer("Annual leave", "leave", true);
  sickness = await offer("Sickness", "absence", false);
});

let ids = 0;
/** A fresh ULID-shaped id, ending `tag` and a count. */
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

let events = 0;
const eventId = () =>
  `01KH0000000000000000000E${String((events += 1)).padStart(2, "0")}`;

/** A Worker Time holds, in `country`, with no Time off yet. */
async function heldWorker(overrides: Partial<WorkerRecord> = {}) {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Ada Lovelace",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `ada${ids}@example.com`,
    country: "AD",
    region: null,
    startDate: "2020-01-06",
    accountId: null,
    payGroupId: null,
    archived: false,
    version: 1,
    updatedAt: "2026-06-01T10:00:00.000Z",
    updatedBy: by,
    ...overrides,
  };
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker added",
      detail: { id: eventId(), by, worker },
    } as Parameters<typeof receive>[1],
    entered,
  );
  return worker;
}

/** Holds `country`'s Holidays in `year`, on the dates given. */
const heldHolidays = (country: string, year: number, ...dates: string[]) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: eventId(),
        country,
        year,
        version: 1,
        holidays: dates.map((date): SnapshotHoliday => ({
          name: "A Holiday",
          date,
          regions: [],
        })),
      },
    },
    entered,
  );

/** A week's lengths, Monday first. */
const week = (...minutes: number[]) => minutes;
const monToThu = week(450, 450, 450, 450, 0, 0, 0);
const tueToSat = week(0, 480, 480, 480, 480, 480, 0);

/** Adds a pattern of the Worker's on `today`, failing if refused. */
async function added(
  workerId: string,
  from: string,
  minutes: number[],
  today = entered,
) {
  const result = await patterns.addPattern(
    { workerId, from, weeks: minutes.length / 7, minutes },
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value.pattern;
}

/** Records Time off for the Worker on `today`, failing if refused. */
async function recorded(
  workerId: string,
  firstDay: string,
  lastDay: string,
  today = entered,
  typeId = annual.id,
) {
  const result = await timeOff().addTimeOff(
    {
      workerId,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
    { recording: true },
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The counted days of the Time off with `id`: date, amount and minutes. */
const daysOf = async (id: string) =>
  (
    await db
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date, amount, minutes }) => [date, Number(amount), minutes]);

describe("a Working pattern", () => {
  it("is listed once added, and decides the Working days and lengths of Time off counted after", async () => {
    const ada = await heldWorker();

    const pattern = await added(ada.id, "2026-06-01", monToThu);

    expect(await patterns.patternsOf(ada.id)).toEqual([
      {
        id: pattern.id,
        workerId: ada.id,
        from: "2026-06-01",
        weeks: 1,
        minutes: monToThu,
        version: 1,
      },
    ]);
    // Monday 22 to Sunday 28 June: Monday to Thursday, 7h 30m each.
    const leave = await recorded(ada.id, "2026-06-22", "2026-06-28");
    expect(leave.days).toBe(4);
    expect(await daysOf(leave.id)).toEqual([
      ["2026-06-22", 1, 450],
      ["2026-06-23", 1, 450],
      ["2026-06-24", 1, 450],
      ["2026-06-25", 1, 450],
    ]);
  });
});

/** The Changes in the History of the pattern with `id`, oldest first. */
const changesOf = async (id: string) =>
  (await readHistory(db, { record: "working-pattern", id })).changes.reverse();

describe("adding, editing and removing a Working pattern", () => {
  it("refuses a date before the Start date, a date that has one already, an invalid length and no day worked", async () => {
    const ada = await heldWorker({ startDate: "2026-03-02" });
    await added(ada.id, "2026-04-06", monToThu);
    const add = (from: string, minutes: number[], weeks = 1) =>
      patterns.addPattern({ workerId: ada.id, from, weeks, minutes }, entered);

    expect(await add("2026-03-01", monToThu)).toEqual({
      ok: false,
      failure: "beforeStartDate",
    });
    expect(await add("2026-04-06", tueToSat)).toEqual({
      ok: false,
      failure: "dateTaken",
    });
    expect(await add("2026-05-04", week(450, 1441, 0, 0, 0, 0, 0))).toEqual({
      ok: false,
      failure: "invalidLength",
    });
    expect(await add("2026-05-04", week(450, 7.5, 0, 0, 0, 0, 0))).toEqual({
      ok: false,
      failure: "invalidLength",
    });
    expect(await add("2026-05-04", week(0, 0, 0, 0, 0, 0, 0))).toEqual({
      ok: false,
      failure: "noDayWorked",
    });
    expect(await add("2026-05-04", [...monToThu, ...monToThu], 1)).toEqual({
      ok: false,
      failure: "badCycle",
    });
    expect(await add("2026-05-04", Array(35).fill(60), 5)).toEqual({
      ok: false,
      failure: "badCycle",
    });
    expect(await patterns.patternsOf(ada.id)).toHaveLength(1);
  });

  it("refuses an edit to a date another pattern has, and any change while the Worker is Archived", async () => {
    const ada = await heldWorker();
    const first = await added(ada.id, "2026-04-06", monToThu);
    await added(ada.id, "2026-05-04", tueToSat);

    expect(
      await patterns.editPattern(
        { ...first, from: "2026-05-04", workerId: ada.id },
        entered,
      ),
    ).toEqual({ ok: false, failure: "dateTaken" });

    await receive(
      db,
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: {
          id: eventId(),
          by,
          worker: { ...ada, archived: true, version: 2 },
        },
      } as Parameters<typeof receive>[1],
      entered,
    );
    expect(
      await patterns.addPattern(
        { workerId: ada.id, from: "2026-06-01", weeks: 1, minutes: monToThu },
        entered,
      ),
    ).toEqual({ ok: false, failure: "workerArchived" });
    expect(
      await patterns.editPattern({ ...first, minutes: tueToSat }, entered),
    ).toEqual({ ok: false, failure: "workerArchived" });
    expect(
      await patterns.removePattern({ id: first.id, workerId: ada.id }, entered),
    ).toEqual({ ok: false, failure: "workerArchived" });
  });

  it("refuses a Worker Time doesn't hold, and a pattern they don't have", async () => {
    const ada = await heldWorker();
    expect(
      await patterns.addPattern(
        { workerId: "nobody", from: "2026-06-01", weeks: 1, minutes: monToThu },
        entered,
      ),
    ).toEqual({ ok: false, failure: "workerNotFound" });
    expect(
      await patterns.removePattern(
        { id: "nothing", workerId: ada.id },
        entered,
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("keeps each change in the pattern's History, with its Author, before and after, removal included", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-04-06", monToThu);

    const edited = await patterns.editPattern(
      { ...pattern, from: "2026-04-13", minutes: tueToSat },
      entered,
    );
    expect(edited).toMatchObject({
      ok: true,
      value: { pattern: { from: "2026-04-13", minutes: tueToSat, version: 2 } },
    });
    await patterns.removePattern({ id: pattern.id, workerId: ada.id }, entered);

    expect(await patterns.patternsOf(ada.id)).toEqual([]);
    const changes = await changesOf(pattern.id);
    expect(changes).toMatchObject([
      {
        kind: "added",
        by: tom,
        version: 1,
        before: null,
        after: {
          workerId: ada.id,
          from: "2026-04-06",
          weeks: 1,
          minutes: monToThu,
        },
      },
      {
        kind: "edited",
        by: tom,
        version: 2,
        before: { from: "2026-04-06", minutes: monToThu },
        after: { from: "2026-04-13", minutes: tueToSat },
      },
      {
        kind: "edited",
        by: tom,
        version: 3,
        before: { from: "2026-04-13", minutes: tueToSat, removed: false },
        after: { from: "2026-04-13", minutes: tueToSat, removed: true },
      },
    ]);
    expect(changes[1]!.before).not.toHaveProperty("weeks");
    expect(
      await patterns.historiesOf([pattern.id]).then((h) => h[pattern.id]),
    ).toHaveLength(3);
  });
});

/** The state, version and Author of the last write of the Time off with `id`. */
const rowOf = (id: string) =>
  db
    .selectFrom("timeOff")
    .select(["state", "version", "updatedBy"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The total counted of the Time off with `id`. */
const totalOf = async (id: string) =>
  (await daysOf(id)).reduce((total, [, amount]) => total + Number(amount), 0);

/** The Changes in the History of the Time off with `id`, oldest first. */
const timeOffChangesOf = async (id: string) =>
  (await readHistory(db, { record: "time-off", id })).changes.reverse();

/** The Events published since last asked, those left in the outbox included. */
async function announced() {
  await drainOutbox(db, publisher);
  return publisher.published.splice(0);
}

describe("the Recount a change to a Working pattern makes", () => {
  it("counts again every day from an added pattern's date, days gone included, keeping each one's state", async () => {
    const ada = await heldWorker();
    // On Monday 15 June: Leave gone before the pattern, gone after it,
    // and still to come.
    const before = await recorded(ada.id, "2026-06-01", "2026-06-05");
    const gone = await recorded(ada.id, "2026-06-08", "2026-06-12");
    const toCome = await recorded(ada.id, "2026-06-22", "2026-06-26");
    await announced();

    const result = await patterns.addPattern(
      { workerId: ada.id, from: "2026-06-08", weeks: 1, minutes: monToThu },
      entered,
    );

    expect(result).toMatchObject({ ok: true, value: { recounted: 2 } });
    expect(await totalOf(before.id)).toBe(5);
    expect(await daysOf(gone.id)).toEqual([
      ["2026-06-08", 1, 450],
      ["2026-06-09", 1, 450],
      ["2026-06-10", 1, 450],
      ["2026-06-11", 1, 450],
    ]);
    expect(await totalOf(toCome.id)).toBe(4);
    expect(await rowOf(gone.id)).toEqual({
      state: "approved",
      version: 2,
      updatedBy: system,
    });
    expect((await timeOffChangesOf(gone.id)).at(-1)).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Working pattern changed",
      before: { days: 5 },
      after: { days: 4 },
    });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: system,
          reason: "Working pattern changed",
          timeOff: expect.objectContaining({ id: gone.id, days: 4 }),
        }),
      }),
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ id: toCome.id, days: 4 }),
        }),
      }),
      expect.objectContaining({ detailType: "Working pattern added" }),
    ]);
  });

  it("stops at the next pattern's date, Time off across it counted by each in force", async () => {
    const ada = await heldWorker();
    const first = await added(
      ada.id,
      "2026-06-01",
      week(480, 480, 480, 480, 480, 0, 0),
    );
    await added(ada.id, "2026-06-29", tueToSat);
    // Monday 22 June to Sunday 5 July.
    const leave = await recorded(ada.id, "2026-06-22", "2026-07-05");
    expect(leave.days).toBe(10);

    await patterns.editPattern({ ...first, minutes: monToThu }, entered);

    expect(await daysOf(leave.id)).toEqual([
      ["2026-06-22", 1, 450],
      ["2026-06-23", 1, 450],
      ["2026-06-24", 1, 450],
      ["2026-06-25", 1, 450],
      ["2026-06-30", 1, 480],
      ["2026-07-01", 1, 480],
      ["2026-07-02", 1, 480],
      ["2026-07-03", 1, 480],
      ["2026-07-04", 1, 480],
    ]);
  });

  it("counts again from the earlier date when a pattern's date moves, either way", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-06-15", monToThu);
    const gone = await recorded(ada.id, "2026-06-08", "2026-06-12");
    const toCome = await recorded(ada.id, "2026-06-15", "2026-06-19");
    expect([gone.days, toCome.days]).toEqual([5, 4]);

    await patterns.editPattern({ ...pattern, from: "2026-06-08" }, entered);
    expect([await totalOf(gone.id), await totalOf(toCome.id)]).toEqual([4, 4]);

    await patterns.editPattern({ ...pattern, from: "2026-06-22" }, entered);
    expect([await totalOf(gone.id), await totalOf(toCome.id)]).toEqual([5, 5]);
  });

  it("counts a removed pattern's days by the one before it, or the Working week", async () => {
    const ada = await heldWorker();
    await added(ada.id, "2026-06-01", tueToSat);
    const second = await added(ada.id, "2026-06-15", monToThu);
    const leave = await recorded(ada.id, "2026-06-08", "2026-06-21");
    expect(leave.days).toBe(9);

    const removed = await patterns.removePattern(
      { id: second.id, workerId: ada.id },
      entered,
    );

    expect(removed).toMatchObject({ ok: true, value: { recounted: 1 } });
    expect((await daysOf(leave.id)).map(([date]) => date)).toEqual([
      "2026-06-09",
      "2026-06-10",
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
      "2026-06-16",
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
      "2026-06-20",
    ]);
  });

  it("gives nothing back for a Holiday on a day the pattern doesn't work", async () => {
    await heldHolidays("AL", 2026, "2026-06-26", "2026-06-24");
    const ada = await heldWorker({ country: "AL" });
    await added(ada.id, "2026-06-01", monToThu);

    // Monday 22 to Friday 26 June: Wednesday a Holiday, Friday one on a
    // day not worked.
    const leave = await recorded(ada.id, "2026-06-22", "2026-06-26");

    expect((await daysOf(leave.id)).map(([date]) => date)).toEqual([
      "2026-06-22",
      "2026-06-23",
      "2026-06-25",
    ]);
  });

  it("writes Open Absence up to today first, then counts its days again from the pattern's date", async () => {
    const ada = await heldWorker();
    const open = await timeOff().addOpenAbsence(
      {
        workerId: ada.id,
        typeId: sickness.id,
        firstDay: "2026-06-08",
        startsAfternoon: false,
      },
      "2026-06-08",
    );
    if (!open.ok) throw new Error("refused");

    // Wednesday 17 June: counted only to the 8th so far.
    await added(ada.id, "2026-06-10", tueToSat, "2026-06-17");

    expect((await daysOf(open.value.id)).map(([date]) => date)).toEqual([
      "2026-06-08",
      "2026-06-09",
      "2026-06-10",
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
      "2026-06-16",
      "2026-06-17",
    ]);
    expect(
      await db
        .selectFrom("timeOff")
        .select(["countedTo", "version"])
        .where("id", "=", open.value.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ countedTo: "2026-06-17", version: 1 });
  });
});

describe("a closed Leave year's Carry-over", () => {
  it("is fixed again when a pattern Recounts the year's days, with a Change by System", async () => {
    const ada = await heldWorker();
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    await makeCarryOvers(db, "2027-01-05");
    // 22 Working days in June 2026 leave 3 of 25, all carried.
    await recorded(ada.id, "2026-06-01", "2026-06-30", "2027-01-11");
    const carryOverOf = async () =>
      (await readCarryOvers(db, [ada.id])).find(
        ({ typeId, yearLastDay }) =>
          typeId === annual.id && yearLastDay === "2026-12-31",
      )!;
    expect(await carryOverOf()).toMatchObject({ leftOver: 3, days: 3 });

    // Monday to Thursday from June: 18 days of it, of 25 pro-rated to 4
    // days of 5 from then, 22.5, leaving 4.5, under the cap of 5 pro-rated
    // alike, 4.5.
    await added(ada.id, "2026-06-01", monToThu, "2027-01-11");

    const carryOver = await carryOverOf();
    expect(carryOver).toMatchObject({ leftOver: 4.5, days: 4.5 });
    expect(
      (await readHistory(db, { record: "carry-over", id: carryOver.id }))
        .changes[0],
    ).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Working pattern changed",
      before: { leftOver: 3 },
      after: { leftOver: 4.5 },
    });
  });
});

describe("Missing days", () => {
  it("follow the Working days the pattern makes, past ones at once", async () => {
    const policies = createPoliciesData(db, by, memoryPublisher());
    const armenia = await policies.addPolicy({
      country: "AM",
      region: null,
      accountId: null,
    });
    if (!armenia.ok) throw new Error("Armenia's Policy was refused");
    await policies.setTimesheet(armenia.value.id, {
      state: "required",
      from: "2026-06-15",
    });
    const ada = await heldWorker({ country: "AM" });
    const timesheet = createTimesheetData(db, by, memoryPublisher());
    // Noon on Saturday 20 June: Monday 15 to Friday 19 are gone.
    const now = new Date("2026-06-20T12:00:00Z");
    expect(await timesheet.missingDays(ada.id, now)).toEqual([
      "2026-06-15",
      "2026-06-16",
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
    ]);

    await added(ada.id, "2026-06-15", tueToSat);

    expect(await timesheet.missingDays(ada.id, now)).toEqual([
      "2026-06-16",
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
    ]);
  });
});

describe("a Working week change", () => {
  it("Recounts only Workers without a pattern, on dates no pattern covers", async () => {
    const without = await heldWorker({ country: "AO" });
    const patterned = await heldWorker({ country: "AO" });
    const later = await heldWorker({ country: "AO" });
    const mondayToFriday = week(480, 480, 480, 480, 480, 0, 0);
    await added(patterned.id, "2026-06-01", mondayToFriday);
    await added(later.id, "2026-06-25", mondayToFriday);
    // Monday 22 to Sunday 28 June, 5 days each.
    const leaves = [];
    for (const { id } of [without, patterned, later]) {
      leaves.push(await recorded(id, "2026-06-22", "2026-06-28"));
    }

    // Angola's Working week turns Sunday to Thursday.
    await receive(
      db,
      {
        source: "poc.holidays",
        detailType: "Working week changed",
        detail: {
          id: eventId(),
          by,
          workingWeek: {
            id: idOf("K"),
            country: "AO",
            days: [1, 2, 3, 4, 7],
            removed: false,
            version: 1,
            updatedAt: "2026-06-15T10:00:00.000Z",
            updatedBy: by,
          },
        },
      } as Parameters<typeof receive>[1],
      entered,
    );

    const [withoutLeave, patternedLeave, laterLeave] = leaves;
    expect((await daysOf(withoutLeave!.id)).map(([date]) => date)).toEqual([
      "2026-06-22",
      "2026-06-23",
      "2026-06-24",
      "2026-06-25",
      "2026-06-28",
    ]);
    expect(await totalOf(patternedLeave!.id)).toBe(5);
    expect(await rowOf(patternedLeave!.id)).toMatchObject({ version: 1 });
    // Only Monday to Wednesday fall before their pattern.
    expect((await daysOf(laterLeave!.id)).map(([date]) => date)).toEqual([
      "2026-06-22",
      "2026-06-23",
      "2026-06-24",
      "2026-06-25",
      "2026-06-26",
    ]);
  });
});

describe("a Worker who moves Country", () => {
  it("keeps their pattern, the new Country's Holidays applying on its days", async () => {
    await heldHolidays("AZ", 2026, "2026-06-24", "2026-06-26");
    const ada = await heldWorker({ country: "AW" });
    await added(ada.id, "2026-06-01", monToThu);
    const leave = await recorded(ada.id, "2026-06-22", "2026-06-28");
    expect(leave.days).toBe(4);

    await receive(
      db,
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: {
          id: eventId(),
          by,
          worker: { ...ada, country: "AZ", version: 2 },
        },
      } as Parameters<typeof receive>[1],
      entered,
    );

    // Wednesday a Holiday; Friday one on a day not worked.
    expect(await daysOf(leave.id)).toEqual([
      ["2026-06-22", 1, 450],
      ["2026-06-23", 1, 450],
      ["2026-06-25", 1, 450],
    ]);
  });
});

describe("lengths only", () => {
  it("a pattern change moving only minutes Recounts with a Change and Event holding them", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-06-01", monToThu);
    const leave = await recorded(ada.id, "2026-06-22", "2026-06-26");
    await announced();

    const result = await patterns.editPattern(
      { ...pattern, minutes: week(420, 420, 420, 420, 0, 0, 0) },
      entered,
    );

    expect(result).toMatchObject({ ok: true, value: { recounted: 1 } });
    expect((await timeOffChangesOf(leave.id)).at(-1)).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Working pattern changed",
      before: { minutes: 1800 },
      after: { minutes: 1680 },
    });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          before: { minutes: 1800 },
          timeOff: expect.objectContaining({ days: 4, minutes: 1680 }),
        }),
      }),
      expect.objectContaining({
        detailType: "Working pattern changed",
        detail: expect.objectContaining({
          before: { minutes: monToThu },
          recounted: 1,
        }),
      }),
    ]);
  });
});

describe("the Standard day", () => {
  /** A Policy of `country` with a Standard day of `minutes`. */
  async function standardDay(country: string, minutes: number) {
    const policies = createPoliciesData(db, by, memoryPublisher());
    const policy = await policies.addPolicy({
      country: country as "AI",
      region: null,
      accountId: null,
    });
    if (!policy.ok) throw new Error(`${country}'s Policy was refused`);
    const set = await policies.setStandardDay(
      policy.value.id,
      minutes,
      entered,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }

  it("is a day's length with no pattern in force, the pattern's on its dates", async () => {
    await standardDay("AI", 450);
    const ada = await heldWorker({ country: "AI" });
    await added(ada.id, "2026-06-29", week(420, 420, 420, 420, 420, 0, 0));

    // Monday 22 June to Friday 3 July.
    const leave = await recorded(ada.id, "2026-06-22", "2026-07-03");

    expect((await daysOf(leave.id)).map(([, , minutes]) => minutes)).toEqual([
      450, 450, 450, 450, 450, 420, 420, 420, 420, 420,
    ]);
  });

  it("changing, Recounts only the dates no pattern covers", async () => {
    const ada = await heldWorker({ country: "AQ" });
    await added(ada.id, "2026-06-29", week(480, 480, 480, 480, 480, 0, 0));
    const leave = await recorded(ada.id, "2026-06-22", "2026-07-03");
    // Annual leave counts in days, which a Standard day change doesn't
    // Recount: Recount it here, to see which dates take the new length.
    await standardDay("AQ", 450);
    await db
      .transaction()
      .execute((trx) =>
        recount(trx, [ada.id], entered, "Standard day changed", [annual.id]),
      );

    expect((await daysOf(leave.id)).map(([, , minutes]) => minutes)).toEqual([
      450, 450, 450, 450, 450, 480, 480, 480, 480, 480,
    ]);
    expect((await timeOffChangesOf(leave.id)).at(-1)).toMatchObject({
      reason: "Standard day changed",
      before: { minutes: 4800 },
      after: { minutes: 4650 },
    });
  });
});

describe("the Event a change to a Working pattern announces", () => {
  it("is Working pattern added, by the Approver, with the pattern and how many Time off it Recounted, after the Recount's", async () => {
    const ada = await heldWorker();
    const leave = await recorded(ada.id, "2026-06-22", "2026-06-26");
    await announced();

    const pattern = await added(ada.id, "2026-06-01", monToThu);

    const events = await announced();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      detailType: "Time off changed",
      detail: { by: system, timeOff: { id: leave.id } },
    });
    expect(events[1]).toEqual({
      source: "poc.time",
      detailType: "Working pattern added",
      detail: {
        id: expect.any(String),
        by: tom,
        workingPattern: {
          id: pattern.id,
          workerId: ada.id,
          from: "2026-06-01",
          weeks: 1,
          minutes: monToThu,
        },
        recounted: 1,
      },
    });
  });

  it("is Working pattern changed, with before holding the fields the edit changed", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-06-01", monToThu);
    await recorded(ada.id, "2026-06-22", "2026-06-26");
    await announced();

    await patterns.editPattern(
      { ...pattern, from: "2026-06-08", minutes: tueToSat },
      entered,
    );

    expect((await announced()).at(-1)).toEqual({
      source: "poc.time",
      detailType: "Working pattern changed",
      detail: {
        id: expect.any(String),
        by: tom,
        workingPattern: {
          id: pattern.id,
          workerId: ada.id,
          from: "2026-06-08",
          weeks: 1,
          minutes: tueToSat,
        },
        before: { from: "2026-06-01", minutes: monToThu },
        recounted: 1,
      },
    });
  });

  it("is Working pattern removed, carrying the pattern as it was, before included", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-06-01", monToThu);
    await recorded(ada.id, "2026-06-22", "2026-06-26");
    await announced();

    await patterns.removePattern({ id: pattern.id, workerId: ada.id }, entered);

    const record = {
      id: pattern.id,
      workerId: ada.id,
      from: "2026-06-01",
      weeks: 1,
      minutes: monToThu,
    };
    expect((await announced()).at(-1)).toEqual({
      source: "poc.time",
      detailType: "Working pattern removed",
      detail: {
        id: expect.any(String),
        by: tom,
        workingPattern: record,
        before: record,
        recounted: 1,
      },
    });
  });

  it("is published as the change commits, even when it Recounts nothing", async () => {
    const ada = await heldWorker();
    await announced();

    const pattern = await added(ada.id, "2027-01-04", monToThu);

    expect(publisher.published.splice(0)).toEqual([
      expect.objectContaining({
        detailType: "Working pattern added",
        detail: expect.objectContaining({
          workingPattern: expect.objectContaining({ id: pattern.id }),
          recounted: 0,
        }),
      }),
    ]);
  });

  it("is not announced for a change refused", async () => {
    const ada = await heldWorker();
    await added(ada.id, "2026-06-01", monToThu);
    await announced();

    const refused = await patterns.addPattern(
      { workerId: ada.id, from: "2026-06-01", weeks: 1, minutes: tueToSat },
      entered,
    );

    expect(refused).toMatchObject({ ok: false });
    expect(await announced()).toEqual([]);
  });
});
