// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { doesNotCount } from "../lib/policies.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// What a proposed change to a Worker's Working patterns would do, worked
// out without saving it: the date it Recounts from, each Balance and Time
// off whose figures move, and the Timesheet days that become or stop
// being Missing. Each case takes its own Worker.

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };

/** The day it's all done on, a Monday. */
const entered = "2026-06-15";

const patterns = createWorkingPatternsData(db, tom, memoryPublisher());
const timeOff = () => createTimeOffData(db, tom, memoryPublisher<TimeEvent>());

let annual: { id: string };
let parental: { id: string };

beforeAll(async () => {
  const policies = createPoliciesData(db, by, memoryPublisher());
  const { id: defaultPolicy } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  await policies.setPolicyType(
    defaultPolicy,
    added.value.id,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    setUpDay,
  );
  const sickness = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!sickness.ok) throw new Error("Sickness was refused");
  await policies.setPolicyType(
    defaultPolicy,
    sickness.value.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    },
    setUpDay,
  );
  const parents = await policies.addType({
    name: "Parental leave",
    family: "leave",
  });
  if (!parents.ok) throw new Error("Parental leave was refused");
  await policies.setPolicyType(
    defaultPolicy,
    parents.value.id,
    {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "weeks",
        allowance: 52,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      },
    },
    setUpDay,
  );
  annual = added.value;
  parental = parents.value;
});

let ids = 0;
/** A fresh ULID-shaped id, ending `tag` and a count. */
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

/** A Worker Time holds, with no Time off yet. */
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
      detail: { id: idOf("E"), by, worker },
    } as Parameters<typeof receive>[1],
    entered,
  );
  return worker;
}

const monToThu = [450, 450, 450, 450, 0, 0, 0];
const tueToSat = [0, 480, 480, 480, 480, 480, 0];

/** Adds a pattern of the Worker's, failing if refused. */
async function added(workerId: string, from: string, minutes: number[]) {
  const result = await patterns.addPattern(
    { workerId, from, weeks: minutes.length / 7, minutes },
    entered,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value.pattern;
}

/** Records Leave for the Worker, Annual unless `more` says, failing if refused. */
async function recorded(
  workerId: string,
  firstDay: string,
  lastDay: string,
  more: Partial<NewTimeOff> = {},
) {
  const result = await timeOff().addTimeOff(
    {
      workerId,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
      ...more,
    },
    entered,
    { recording: true },
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The total counted of the Time off with `id`, in days and minutes. */
const totalOf = async (id: string) => {
  const rows = await db
    .selectFrom("timeOffDays")
    .select(["amount", "minutes"])
    .where("timeOffId", "=", id)
    .execute();
  return {
    days: rows.reduce((total, { amount }) => total + Number(amount), 0),
    minutes: rows.reduce((total, { minutes }) => total + (minutes ?? 0), 0),
  };
};

/** How many Events wait in the outbox. */
const outboxed = async () =>
  Number(
    (
      await db
        .selectFrom("outbox")
        .select((eb) => eb.fn.countAll().as("count"))
        .executeTakeFirstOrThrow()
    ).count,
  );

describe("previewing an added Working pattern", () => {
  it("says what it Recounts and how each Balance and Time off moves, saving nothing", async () => {
    const ada = await heldWorker();
    const gone = await recorded(ada.id, "2026-06-08", "2026-06-12");
    const toCome = await recorded(ada.id, "2026-06-22", "2026-06-26");
    const waiting = await outboxed();

    const preview = await patterns.previewChange(
      {
        intent: "add",
        workerId: ada.id,
        from: "2026-06-08",
        weeks: 1,
        minutes: monToThu,
      },
      entered,
    );

    expect(preview).toEqual({
      ok: true,
      value: {
        from: "2026-06-08",
        daysGone: true,
        balances: [
          {
            typeId: annual.id,
            typeName: "Annual leave",
            unit: "days",
            bounds: { start: "2026-01-01", end: "2026-12-31" },
            before: { entitlement: 25, takenAndBooked: 10, left: 15 },
            // 25 pro-rated to 4 days of 5 from 8 June: 22.2, up to 22.5.
            after: { entitlement: 22.5, takenAndBooked: 8, left: 14.5 },
          },
        ],
        timeOff: [
          {
            id: gone.id,
            typeName: "Annual leave",
            unit: "days",
            firstDay: "2026-06-08",
            lastDay: "2026-06-12",
            state: "approved",
            before: { days: 5, minutes: 2400 },
            after: { days: 4, minutes: 1800 },
          },
          {
            id: toCome.id,
            typeName: "Annual leave",
            unit: "days",
            firstDay: "2026-06-22",
            lastDay: "2026-06-26",
            state: "approved",
            before: { days: 5, minutes: 2400 },
            after: { days: 4, minutes: 1800 },
          },
        ],
        newlyMissing: [],
        noLongerMissing: [],
      },
    });
    expect(await patterns.patternsOf(ada.id)).toEqual([]);
    expect(await totalOf(gone.id)).toEqual({ days: 5, minutes: 2400 });
    expect(await outboxed()).toBe(waiting);
  });

  it("reaches the last Leave year a Balance holds days in, never one with leave for an Arrival alone", async () => {
    const ada = await heldWorker();
    await recorded(ada.id, "2027-06-21", "2027-06-21");
    await recorded(ada.id, "2028-06-05", "2028-06-11", {
      typeId: parental.id,
      newArrival: { kind: "birth", children: 1, expectedDate: "2028-06-05" },
    });

    const preview = await patterns.previewChange(
      {
        intent: "add",
        workerId: ada.id,
        from: "2026-06-22",
        weeks: 1,
        minutes: monToThu,
      },
      entered,
    );

    if (!preview.ok) throw new Error(`Refused: ${JSON.stringify(preview)}`);
    expect(preview.value.balances.map(({ bounds }) => bounds.start)).toEqual([
      "2026-01-01",
      "2027-01-01",
    ]);
  });
});

describe("previewing an edited Working pattern", () => {
  it("Recounts from the earlier of its dates, listing only what moves", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-06-15", monToThu);
    const gone = await recorded(ada.id, "2026-06-08", "2026-06-12");
    await recorded(ada.id, "2026-06-15", "2026-06-19");

    const preview = await patterns.previewChange(
      { intent: "edit", ...pattern, from: "2026-06-08" },
      entered,
    );

    expect(preview).toMatchObject({
      ok: true,
      value: {
        from: "2026-06-08",
        daysGone: true,
        balances: [
          {
            bounds: { start: "2026-01-01", end: "2026-12-31" },
            // Pro-rated to 4 days of 5 from 15 June, then from 8 June.
            before: { entitlement: 22.5, takenAndBooked: 9, left: 13.5 },
            after: { entitlement: 22.5, takenAndBooked: 8, left: 14.5 },
          },
        ],
        timeOff: [
          {
            id: gone.id,
            before: { days: 5, minutes: 2400 },
            after: { days: 4, minutes: 1800 },
          },
        ],
      },
    });
    expect(await patterns.patternsOf(ada.id)).toEqual([pattern]);
  });

  it("is refused as saving would be", async () => {
    const ada = await heldWorker();
    const first = await added(ada.id, "2026-04-06", monToThu);
    await added(ada.id, "2026-05-04", tueToSat);

    expect(
      await patterns.previewChange(
        { intent: "edit", ...first, from: "2026-05-04" },
        entered,
      ),
    ).toEqual({ ok: false, failure: "dateTaken" });
    expect(
      await patterns.previewChange(
        {
          intent: "add",
          workerId: ada.id,
          from: "2020-01-01",
          weeks: 1,
          minutes: monToThu,
        },
        entered,
      ),
    ).toEqual({ ok: false, failure: "beforeStartDate" });
    expect(
      await patterns.previewChange(
        { intent: "remove", id: "nothing", workerId: ada.id },
        entered,
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("previewing a removed Working pattern", () => {
  it("counts its days by the Working week, a Balance going below nothing", async () => {
    const ada = await heldWorker();
    const pattern = await added(ada.id, "2026-06-01", monToThu);
    // Six weeks from Monday 29 June: 24 days, or 30 by the Working week.
    const leave = await recorded(ada.id, "2026-06-29", "2026-08-09");
    expect(leave.days).toBe(24);

    const preview = await patterns.previewChange(
      { intent: "remove", id: pattern.id, workerId: ada.id },
      entered,
    );

    expect(preview).toMatchObject({
      ok: true,
      value: {
        from: "2026-06-01",
        balances: [
          {
            // Pro-rated to 4 days of 5 from 1 June, then whole again.
            before: { entitlement: 22.5, takenAndBooked: 24, left: -1.5 },
            after: { entitlement: 25, takenAndBooked: 30, left: -5 },
          },
        ],
        timeOff: [{ id: leave.id, before: { days: 24 }, after: { days: 30 } }],
      },
    });
    expect(await patterns.patternsOf(ada.id)).toEqual([pattern]);
  });
});

describe("a preview's Timesheet days", () => {
  it("says which become Missing and which stop being", async () => {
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

    // Noon on Monday 22 June: Monday 15 to Sunday 21 are gone.
    const preview = await patterns.previewChange(
      {
        intent: "add",
        workerId: ada.id,
        from: "2026-06-15",
        weeks: 1,
        minutes: tueToSat,
      },
      "2026-06-22",
      new Date("2026-06-22T12:00:00Z"),
    );

    expect(preview).toMatchObject({
      ok: true,
      value: { newlyMissing: ["2026-06-20"], noLongerMissing: ["2026-06-15"] },
    });
  });
});
