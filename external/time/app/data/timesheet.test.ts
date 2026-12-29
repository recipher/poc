// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import type { Timesheet } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Worker records a day of their Timesheet (ADR 0077): who sees and
// writes it, each save and refusal, its History and its Event, and the
// Week sheet it's read as. Each case takes its own Worker or days.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const sanne = seededWorkers.find((worker) => worker.name === "Sanne Visser")!;
const inigo = inCountry("ES");
const kenji = inCountry("JP");
const newcomer = inCountry("FR");
const archived = inCountry("SN");
const switchedOff = inCountry("UY");
const nobody = inCountry("BO");
const user = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

const policies = createPoliciesData(db, alice, memoryPublisher());

/** Sets the Timesheet of a new Policy for `country`. */
async function setTimesheet(country: Country, timesheet: Timesheet) {
  const existing = await policies.policyAt({
    country,
    region: null,
    accountId: null,
  });
  const id = existing
    ? existing.id
    : await policies
        .addPolicy({ country, region: null, accountId: null })
        .then((added) => {
          if (!added.ok) throw new Error(`${country} was refused`);
          return added.value.id;
        });
  const set = await policies.setTimesheet(id, timesheet);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

// 10:00 UTC on Monday 15 June 2026: already Tuesday in UTC+14.
const now = new Date("2026-06-15T10:00:00Z");

let publisher = memoryPublisher<TimeEvent>();
let data = createTimesheetData(db, user(inigo), publisher);

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
  data = createTimesheetData(db, user(inigo), publisher);
});

beforeAll(async () => {
  await setTimesheet("ES", { state: "required", from: "2026-01-05" });
  await setTimesheet("NL", { state: "optional" });
  await setTimesheet("JP", { state: "required", from: "2026-01-05" });
  await setTimesheet("FR", { state: "optional" });
  await setTimesheet("SN", { state: "required", from: "2026-01-05" });
  await setTimesheet("UY", { state: "optional" });
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", archived.id)
    .execute();
});

const stretch = (start: string, end: string) => ({ start, end });

/** Saves `day` of `workerId`'s, as the first record, failing on a refusal. */
async function recorded(
  workerId: string,
  date: string,
  day: { stretches?: { start: string; end: string }[]; notWorked?: boolean },
) {
  const saved = await data.saveDay(
    {
      workerId,
      date,
      stretches: day.stretches ?? [],
      notWorked: day.notWorked ?? false,
      version: 0,
    },
    now,
  );
  if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
  return saved.value;
}

describe("who may see and write a Worker's Timesheet", () => {
  it("is anyone's own when it's Required or Optional", async () => {
    expect(await data.access(inigo.id)).toEqual({
      shown: true,
      writable: true,
      timesheet: { state: "required", from: "2026-01-05" },
    });
    expect(await data.access(sanne.id)).toMatchObject({
      shown: true,
      writable: true,
    });
  });

  it("is nobody's when it's Off and nothing's recorded", async () => {
    expect(await data.access(nobody.id)).toEqual({
      shown: false,
      writable: false,
      timesheet: { state: "off" },
    });
  });

  it("is read-only once it's Off with days recorded", async () => {
    await recorded(switchedOff.id, "2026-06-01", {
      stretches: [stretch("09:00", "17:00")],
    });
    await setTimesheet("UY", { state: "off" });

    expect(await data.access(switchedOff.id)).toEqual({
      shown: true,
      writable: false,
      timesheet: { state: "off" },
    });
  });

  it("is read-only while the Worker is Archived", async () => {
    expect(await data.access(archived.id)).toMatchObject({
      shown: true,
      writable: false,
    });
  });

  it("is nobody's for a Worker Time doesn't hold", async () => {
    expect(await data.access("01KZ00000000000000000000ZZ")).toBeUndefined();
    expect(await data.access("not-an-id")).toBeUndefined();
  });
});

describe("saving a day", () => {
  it("keeps one Stretch, with an Added Change and Timesheet day changed with no before", async () => {
    const saved = await data.saveDay(
      {
        workerId: inigo.id,
        date: "2026-06-01",
        stretches: [stretch("09:00", "17:30")],
        notWorked: false,
        version: 0,
      },
      now,
    );

    expect(saved).toEqual({
      ok: true,
      value: {
        workerId: inigo.id,
        date: "2026-06-01",
        version: 1,
        stretches: [stretch("09:00", "17:30")],
        notWorked: false,
      },
    });
    const [day] = await data.days(inigo.id, "2026-06-01", "2026-06-01");
    expect(day).toMatchObject({
      date: "2026-06-01",
      version: 1,
      stretches: [stretch("09:00", "17:30")],
      notWorked: false,
    });
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        version: 1,
        by: user(inigo),
        before: null,
        after: {
          workerId: inigo.id,
          date: "2026-06-01",
          stretches: [stretch("09:00", "17:30")],
          notWorked: false,
        },
      }),
    ]);
    expect(publisher.published).toEqual([
      {
        source: "poc.time",
        detailType: "Timesheet day changed",
        detail: {
          id: ulid,
          by: user(inigo),
          timesheetDay: {
            workerId: inigo.id,
            date: "2026-06-01",
            version: 1,
            stretches: [stretch("09:00", "17:30")],
            notWorked: false,
            updatedAt: iso,
            updatedBy: user(inigo),
          },
        },
      },
    ]);
  });

  it("keeps two Stretches in order of their starts, and a night shift", async () => {
    await recorded(inigo.id, "2026-06-02", {
      stretches: [stretch("13:15", "17:30"), stretch("09:00", "12:30")],
    });
    await recorded(inigo.id, "2026-06-03", {
      stretches: [stretch("22:00", "06:00")],
    });

    const days = await data.days(inigo.id, "2026-06-02", "2026-06-03");
    expect(days.map(({ stretches }) => stretches)).toEqual([
      [stretch("09:00", "12:30"), stretch("13:15", "17:30")],
      [stretch("22:00", "06:00")],
    ]);
  });

  it("keeps a day marked Not worked", async () => {
    await recorded(inigo.id, "2026-06-04", { notWorked: true });

    const [day] = await data.days(inigo.id, "2026-06-04", "2026-06-04");
    expect(day).toMatchObject({ stretches: [], notWorked: true, version: 1 });
  });

  it("replaces a day whole, its Edited Change and Event holding what it was", async () => {
    await recorded(inigo.id, "2026-06-05", {
      stretches: [stretch("09:00", "17:00")],
    });
    publisher.published.length = 0;

    const saved = await data.saveDay(
      {
        workerId: inigo.id,
        date: "2026-06-05",
        stretches: [],
        notWorked: true,
        version: 1,
      },
      new Date("2026-06-05T18:00:00Z"),
    );

    expect(saved).toMatchObject({
      ok: true,
      value: { version: 2, stretches: [], notWorked: true },
    });
    const [day] = await data.days(inigo.id, "2026-06-05", "2026-06-05");
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      version: 2,
      before: { stretches: [stretch("09:00", "17:00")], notWorked: false },
      after: { stretches: [], notWorked: true },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Timesheet day changed",
        detail: expect.objectContaining({
          timesheetDay: expect.objectContaining({
            version: 2,
            notWorked: true,
          }),
          before: { stretches: [stretch("09:00", "17:00")], notWorked: false },
        }),
      }),
    ]);
  });

  it("empties a day, which then has no record", async () => {
    await recorded(inigo.id, "2026-06-08", {
      stretches: [stretch("09:00", "17:00")],
    });

    const saved = await data.saveDay(
      {
        workerId: inigo.id,
        date: "2026-06-08",
        stretches: [],
        notWorked: false,
        version: 1,
      },
      new Date("2026-06-08T18:00:00Z"),
    );

    expect(saved).toMatchObject({ ok: true, value: { version: 2 } });
    const [day] = await data.days(inigo.id, "2026-06-08", "2026-06-08");
    expect(day).toMatchObject({ stretches: [], notWorked: false, version: 2 });
  });

  it("does nothing when it changes nothing: no version, Change or Event", async () => {
    await recorded(inigo.id, "2026-06-09", {
      stretches: [stretch("09:00", "17:00")],
    });
    publisher.published.length = 0;

    const saved = await data.saveDay(
      {
        workerId: inigo.id,
        date: "2026-06-09",
        stretches: [stretch("09:00", "17:00")],
        notWorked: false,
        version: 1,
      },
      now,
    );

    expect(saved).toMatchObject({ ok: true, value: { version: 1 } });
    const [day] = await data.days(inigo.id, "2026-06-09", "2026-06-09");
    expect(
      (await readHistory(db, { record: "timesheet-day", id: day!.id! }))
        .changes,
    ).toHaveLength(1);
    expect(publisher.published).toEqual([]);
    const empty = await data.saveDay(
      {
        workerId: inigo.id,
        date: "2026-06-10",
        stretches: [],
        notWorked: false,
        version: 0,
      },
      now,
    );
    expect(empty).toMatchObject({ ok: true, value: { version: 0 } });
    expect(publisher.published).toEqual([]);
  });

  it("takes today in UTC+14, a Stretch ending later on it included", async () => {
    expect(
      await data.saveDay(
        {
          workerId: inigo.id,
          date: "2026-06-16",
          stretches: [stretch("08:00", "23:00")],
          notWorked: false,
          version: 0,
        },
        now,
      ),
    ).toMatchObject({ ok: true });
  });
});

describe("a Correction (ADR 0080)", () => {
  // Monday 1 June's Correction line is 12:00 UTC on Tuesday 2 June.
  const onTheDay = new Date("2026-06-01T20:00:00Z");
  const beforeTheLine = new Date("2026-06-02T11:59:00Z");
  const atTheLine = new Date("2026-06-02T12:00:00Z");

  /** Saves Kenji's 1 June as the Stretch `start`–`end`, with `version` and `reason`. */
  const saveJune1 = (
    start: string,
    end: string,
    version: number,
    at: Date,
    reason?: string,
  ) =>
    createTimesheetData(db, user(kenji), publisher).saveDay(
      {
        workerId: kenji.id,
        date: "2026-06-01",
        stretches: [stretch(start, end)],
        notWorked: false,
        version,
        ...(reason === undefined ? {} : { reason }),
      },
      at,
    );
  const june1 = async () =>
    (await data.days(kenji.id, "2026-06-01", "2026-06-01"))[0]!;

  beforeAll(async () => {
    const first = await saveJune1("09:00", "17:00", 0, onTheDay);
    if (!first.ok) throw new Error(first.failure);
  });

  it("isn't a change before the day's line: no reason, not Changed", async () => {
    const saved = await saveJune1("09:00", "17:30", 1, beforeTheLine);

    expect(saved).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await june1()).toMatchObject({ changed: false, corrections: [] });
  });

  it("is refused without a reason from the line on", async () => {
    expect(await saveJune1("08:30", "17:30", 2, atTheLine)).toEqual({
      ok: false,
      failure: "reasonNeeded",
    });
    expect(await saveJune1("08:30", "17:30", 2, atTheLine, "  ")).toEqual({
      ok: false,
      failure: "reasonNeeded",
    });
    expect(await june1()).toMatchObject({ version: 2, changed: false });
  });

  it("keeps its reason on its Change and its Event, and marks the day Changed", async () => {
    publisher.published.length = 0;

    const saved = await saveJune1(
      "08:30",
      "17:30",
      2,
      atTheLine,
      " Started early for the audit ",
    );

    expect(saved).toMatchObject({ ok: true, value: { version: 3 } });
    const day = await june1();
    expect(day).toMatchObject({
      changed: true,
      corrections: [
        {
          by: user(kenji),
          at: iso,
          reason: "Started early for the audit",
          before: { stretches: [stretch("09:00", "17:30")], notWorked: false },
        },
      ],
    });
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day.id!,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      version: 3,
      reason: "Started early for the audit",
      before: { stretches: [stretch("09:00", "17:30")], notWorked: false },
      after: { stretches: [stretch("08:30", "17:30")], notWorked: false },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Timesheet day changed",
        detail: expect.objectContaining({
          reason: "Started early for the audit",
          before: { stretches: [stretch("09:00", "17:30")], notWorked: false },
        }),
      }),
    ]);
  });

  it("stays Changed after later saves, each Correction kept with its reason", async () => {
    const saved = await saveJune1(
      "08:00",
      "17:30",
      3,
      new Date("2026-06-10T09:00:00Z"),
      "Badge log says 08:00",
    );

    expect(saved).toMatchObject({ ok: true, value: { version: 4 } });
    expect(await june1()).toMatchObject({
      changed: true,
      corrections: [
        {
          reason: "Badge log says 08:00",
          before: { stretches: [stretch("08:30", "17:30")] },
        },
        {
          reason: "Started early for the audit",
          before: { stretches: [stretch("09:00", "17:30")] },
        },
      ],
    });
  });

  it("isn't a late first record, which needs no reason and isn't Changed", async () => {
    const saved = await createTimesheetData(db, user(kenji), publisher).saveDay(
      {
        workerId: kenji.id,
        date: "2026-05-04",
        stretches: [],
        notWorked: true,
        version: 0,
        reason: "Forgot",
      },
      now,
    );

    expect(saved).toMatchObject({ ok: true, value: { version: 1 } });
    const [day] = await data.days(kenji.id, "2026-05-04", "2026-05-04");
    expect(day).toMatchObject({ changed: false, corrections: [] });
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(changes[0]).toMatchObject({ kind: "added" });
    expect(changes[0]).not.toHaveProperty("reason");
  });
});

describe("a save refused", () => {
  const save = (
    day: Partial<{
      workerId: string;
      date: string;
      stretches: { start: string; end: string }[];
      notWorked: boolean;
      version: number;
    }>,
  ) =>
    data.saveDay(
      {
        workerId: inigo.id,
        date: "2026-05-04",
        stretches: [stretch("09:00", "17:00")],
        notWorked: false,
        version: 0,
        ...day,
      },
      now,
    );

  it("has Stretches and Not worked together", async () => {
    expect(await save({ notWorked: true })).toEqual({
      ok: false,
      failure: "stretchesAndNotWorked",
    });
  });

  it("has a time that isn't HH:MM", async () => {
    expect(await save({ stretches: [stretch("9", "17:00")] })).toEqual({
      ok: false,
      failure: "notATime",
    });
  });

  it("has a Stretch of 24 hours or more", async () => {
    expect(await save({ stretches: [stretch("08:00", "08:00")] })).toEqual({
      ok: false,
      failure: "tooLong",
    });
  });

  it("has overlapping Stretches", async () => {
    expect(
      await save({
        stretches: [stretch("09:00", "13:00"), stretch("12:00", "17:00")],
      }),
    ).toEqual({ ok: false, failure: "overlaps" });
  });

  it("overlaps the day before's Stretch that runs past midnight, or the next day's", async () => {
    await recorded(inigo.id, "2026-05-11", {
      stretches: [stretch("22:00", "06:00")],
    });
    await recorded(inigo.id, "2026-05-14", {
      stretches: [stretch("01:00", "05:00")],
    });

    expect(
      await save({
        date: "2026-05-12",
        stretches: [stretch("05:00", "09:00")],
      }),
    ).toEqual({ ok: false, failure: "overlaps" });
    expect(
      await save({
        date: "2026-05-13",
        stretches: [stretch("22:00", "02:00")],
      }),
    ).toEqual({ ok: false, failure: "overlaps" });
    expect(
      await save({
        date: "2026-05-12",
        stretches: [stretch("06:00", "09:00")],
      }),
    ).toMatchObject({ ok: true });
  });

  it("is before the Worker's Start date", async () => {
    expect(await save({ workerId: newcomer.id, date: "2025-03-02" })).toEqual({
      ok: false,
      failure: "beforeStartDate",
      startDate: "2025-03-03",
    });
  });

  it("is after today in UTC+14", async () => {
    expect(await save({ date: "2026-06-17" })).toEqual({
      ok: false,
      failure: "notYet",
    });
  });

  it("is after the Worker's Leaving date", async () => {
    const kenjiNow = new Date("2027-04-02T10:00:00Z");
    expect(
      await data.saveDay(
        {
          workerId: kenji.id,
          date: "2027-04-01",
          stretches: [stretch("09:00", "17:00")],
          notWorked: false,
          version: 0,
        },
        kenjiNow,
      ),
    ).toEqual({
      ok: false,
      failure: "afterLeavingDate",
      leavingDate: "2027-03-31",
    });
  });

  it("carries a stale version", async () => {
    await recorded(inigo.id, "2026-05-18", {
      stretches: [stretch("09:00", "17:00")],
    });

    expect(await save({ date: "2026-05-18", version: 0 })).toEqual({
      ok: false,
      failure: "stale",
    });
    expect(await save({ date: "2026-05-19", version: 3 })).toEqual({
      ok: false,
      failure: "stale",
    });
  });

  it("is to an Off or Archived Worker's Timesheet", async () => {
    expect(await save({ workerId: nobody.id })).toEqual({
      ok: false,
      failure: "readOnly",
    });
    expect(await save({ workerId: archived.id })).toEqual({
      ok: false,
      failure: "readOnly",
    });
  });

  it("is to a Worker Time doesn't hold", async () => {
    expect(await save({ workerId: "01KZ00000000000000000000ZZ" })).toEqual({
      ok: false,
      failure: "workerNotFound",
    });
  });

  it("is a date that isn't one", async () => {
    expect(await save({ date: "2026-02-30" })).toEqual({
      ok: false,
      failure: "notADate",
    });
  });
});

describe("a Week sheet", () => {
  const sanneData = () => createTimesheetData(db, user(sanne), publisher);

  beforeAll(async () => {
    const timeOff = createTimeOffData(db, user(sanne), memoryPublisher());
    const added = await policies.addType({
      name: "Annual leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Annual leave was refused");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
      setUpDay,
    );
    // Annual leave all Tuesday, and Wednesday morning, still Requested.
    const requested = await timeOff.addTimeOff(
      {
        workerId: sanne.id,
        typeId: added.value.id,
        firstDay: "2026-04-28",
        lastDay: "2026-04-29",
        startsAfternoon: false,
        endsMorning: true,
      },
      "2026-04-01",
    );
    if (!requested.ok) throw new Error(requested.failure);
  });

  it("has a row per day, with the day's Stretches, Time off, Holidays and weekend", async () => {
    await sanneData().saveDay(
      {
        workerId: sanne.id,
        date: "2026-04-30",
        stretches: [stretch("09:00", "12:30"), stretch("13:15", "17:30")],
        notWorked: false,
        version: 0,
      },
      now,
    );

    const days = await sanneData().days(sanne.id, "2026-04-27", "2026-05-03");

    expect(
      days.map(({ date, day, timeOff, stretches, version }) => ({
        date,
        day,
        timeOff,
        stretches,
        version,
      })),
    ).toEqual([
      {
        date: "2026-04-27",
        day: { kind: "holiday", name: "Royal Day" },
        timeOff: [],
        stretches: [],
        version: 0,
      },
      {
        date: "2026-04-28",
        day: { kind: "working" },
        timeOff: [{ typeName: "Annual leave", half: null, state: "requested" }],
        stretches: [],
        version: 0,
      },
      {
        date: "2026-04-29",
        day: { kind: "working" },
        timeOff: [
          { typeName: "Annual leave", half: "morning", state: "requested" },
        ],
        stretches: [],
        version: 0,
      },
      {
        date: "2026-04-30",
        day: { kind: "working" },
        timeOff: [],
        stretches: [stretch("09:00", "12:30"), stretch("13:15", "17:30")],
        version: 1,
      },
      {
        date: "2026-05-01",
        day: { kind: "working" },
        timeOff: [],
        stretches: [],
        version: 0,
      },
      {
        date: "2026-05-02",
        day: { kind: "weekend" },
        timeOff: [],
        stretches: [],
        version: 0,
      },
      {
        date: "2026-05-03",
        day: { kind: "weekend" },
        timeOff: [],
        stretches: [],
        version: 0,
      },
    ]);
  });

  it("expects each Working day's length, less its Holidays and Time off, a Half day off halving it", async () => {
    const days = await sanneData().days(sanne.id, "2026-04-27", "2026-05-03");

    expect(days.map(({ date, expected }) => [date, expected])).toEqual([
      ["2026-04-27", null],
      ["2026-04-28", null],
      ["2026-04-29", 240],
      ["2026-04-30", 480],
      ["2026-05-01", 480],
      ["2026-05-02", null],
      ["2026-05-03", null],
    ]);
  });

  it("expects nothing of a day outside the Worker's employment", async () => {
    const days = await data.days(newcomer.id, "2025-02-28", "2025-03-03");

    expect(days.map(({ date, expected }) => [date, expected])).toEqual([
      ["2025-02-28", null],
      ["2025-03-01", null],
      ["2025-03-02", null],
      ["2025-03-03", 480],
    ]);
  });

  it("says which days fall within the Worker's employment", async () => {
    const days = await data.days(newcomer.id, "2025-03-01", "2025-03-04");

    expect(days.map(({ date, employed }) => [date, employed])).toEqual([
      ["2025-03-01", false],
      ["2025-03-02", false],
      ["2025-03-03", true],
      ["2025-03-04", true],
    ]);
  });
});
