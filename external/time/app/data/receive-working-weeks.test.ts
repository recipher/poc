// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  TimeEvent,
  WorkerRecord,
  WorkingWeekAnnouncedEvent,
  WorkingWeekEvent,
  WorkingWeekRecord,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, describe, expect, it } from "vitest";

import { migrations } from "../../db/migrations/index.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";

// Time's Copy of Holidays' Working weeks (ADR 0122): kept by
// `Working week added`, `changed` and `announced` by version, read as the
// Country's `days` whether or not removed, else Monday to Friday. A change
// Recounts the Standing Time off of the Country's Workers (ADR 0066). Each
// case takes its own Country, which no seeded Worker shares.

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const sanne = {
  id: "auth0|sanne",
  name: "Sanne Visser",
  email: "sannevisser@recipher.co.uk",
};
const system = { id: "system", name: "System", email: "" };

/** The day Time off is entered on, a Monday. */
const entered = "2026-06-15";

const sundayToThursday = [1, 2, 3, 4, 7];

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
    await policies.setPolicyType(defaultPolicy, added.value.id, {
      approval,
      backdating: approval ? "none" : "unlimited",
      counting: approval
        ? { per: "leaveYear", allowance: 25, carryOver: noCarryOver }
        : doesNotCount,
    });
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

/** A Working week of `country`, as its App publishes it. */
const workingWeek = (
  country: string,
  days: number[],
  overrides: Partial<WorkingWeekRecord> = {},
): WorkingWeekRecord => ({
  id: idOf("K"),
  country,
  days,
  removed: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
  ...overrides,
});

/** Receives a Working week Event from Holidays carrying `week`, on `today`. */
const receiveWeek = (
  week: WorkingWeekRecord,
  today = entered,
  detailType:
    | WorkingWeekEvent["detailType"]
    | WorkingWeekAnnouncedEvent["detailType"] = "Working week changed",
  source: WorkingWeekEvent["source"] = "poc.holidays",
) =>
  receive(
    db,
    {
      source,
      detailType,
      detail: { id: eventId(), by, workingWeek: week },
    } as WorkingWeekEvent | WorkingWeekAnnouncedEvent,
    today,
  );

/** A Worker of `country` Time holds, with no Time off yet. */
async function heldWorker(country: string) {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Ada Lovelace",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `ada${ids}@example.com`,
    country,
    region: null,
    startDate: "2020-01-06",
    accountId: null,
    payGroupId: null,
    archived: false,
    version: 1,
    updatedAt: "2026-12-05T10:00:00.000Z",
    updatedBy: by,
  };
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker added",
      detail: { id: eventId(), by, worker },
    },
    entered,
  );
  return worker;
}

/** Adds Time off the Worker asks for, on `entered`, failing if refused. */
async function asked(
  workerId: string,
  firstDay: string,
  lastDay: string,
  typeId = annual.id,
) {
  const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());
  const result = await data.addTimeOff(
    {
      workerId,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    entered,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

const held = (id: string) =>
  db
    .selectFrom("workingWeekCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

/** The Working week a Worker's calendar reads. */
const weekOf = async (workerId: string) =>
  (await createTimeData(db).workingCalendarInput(workerId, [2026]))
    ?.workingWeek;

/** The counted days of the Time off with `id`, as numbers. */
const daysOf = async (id: string) =>
  (
    await db
      .selectFrom("timeOffDays")
      .select(["date", "amount"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date, amount }) => [date, Number(amount)]);

/** The Changes in the History of the Time off with `id`, oldest first. */
const changesOf = async (id: string) =>
  (
    await readHistory(db, { records: [{ record: "time-off", id }] })
  ).changes.reverse();

/** The Events the receiver left in the outbox, drained. */
async function announced() {
  const publisher = memoryPublisher<TimeEvent>();
  await drainOutbox(db, publisher);
  return publisher.published;
}

describe("receiving Holidays' Working weeks into Time's Copy", () => {
  it("holds a Working week it hasn't seen, from added, changed or announced", async () => {
    const added = workingWeek("AD", sundayToThursday);
    const changed = workingWeek("LI", [1, 2, 3, 4], { version: 2 });
    const announcedWeek = workingWeek("MC", [1, 2, 3, 4, 5, 6], {
      version: 3,
    });

    await receiveWeek(added, entered, "Working week added");
    await receiveWeek(changed);
    await receiveWeek(announcedWeek, entered, "Working week announced");

    expect(await held(added.id)).toEqual({
      id: added.id,
      country: "AD",
      days: sundayToThursday,
      removed: false,
      version: 1,
    });
    expect(await held(changed.id)).toMatchObject({ days: [1, 2, 3, 4] });
    expect(await held(announcedWeek.id)).toMatchObject({ version: 3 });
  });

  it("applies a higher version, and ignores an older one or a repeat", async () => {
    const week = workingWeek("SM", sundayToThursday);
    await receiveWeek(week, entered, "Working week added");
    await receiveWeek({ ...week, days: [1, 2, 3], version: 3 });

    await receiveWeek({ ...week, days: [1, 2, 3, 4, 5], version: 2 });
    await receiveWeek({ ...week, days: [1], version: 3 });

    expect(await held(week.id)).toMatchObject({ days: [1, 2, 3], version: 3 });
  });

  it("keeps a removed Working week, and its re-adding under the same id", async () => {
    const week = workingWeek("MT", sundayToThursday);
    await receiveWeek(week, entered, "Working week added");

    await receiveWeek({
      ...week,
      days: [1, 2, 3, 4, 5],
      removed: true,
      version: 2,
    });
    expect(await held(week.id)).toMatchObject({ removed: true, version: 2 });

    await receiveWeek(
      { ...week, days: [1, 2, 3, 4, 7], version: 3 },
      entered,
      "Working week added",
    );
    expect(await held(week.id)).toMatchObject({
      days: [1, 2, 3, 4, 7],
      removed: false,
      version: 3,
    });
  });
});

describe("counting by a Country's Working week", () => {
  it("reads Monday to Friday for a Country Time holds no Working week of", async () => {
    const ada = await heldWorker("LU");

    expect(await weekOf(ada.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("reads the Country's days, removed or not", async () => {
    const ada = await heldWorker("FI");
    const week = workingWeek("FI", sundayToThursday);
    await receiveWeek(week, entered, "Working week added");
    expect(await weekOf(ada.id)).toEqual(sundayToThursday);

    // Removed, as Holidays would never send it, with days of its own.
    await receiveWeek({ ...week, days: [2, 3], removed: true, version: 2 });
    expect(await weekOf(ada.id)).toEqual([2, 3]);
  });

  it("reads the Copy at the highest version when the local seed's sits beside Holidays'", async () => {
    const ada = await heldWorker("CY");
    await db
      .insertInto("workingWeekCopies")
      .values({
        id: idOf("S"),
        country: "CY",
        days: [1, 2, 3, 4, 5, 6],
        removed: false,
        version: 0,
      })
      .execute();
    expect(await weekOf(ada.id)).toEqual([1, 2, 3, 4, 5, 6]);

    await receiveWeek(
      workingWeek("CY", sundayToThursday),
      entered,
      "Working week announced",
    );

    expect(await weekOf(ada.id)).toEqual(sundayToThursday);
  });

  it("counts Time off by it: Sunday to Thursday skips Friday and Saturday", async () => {
    const ada = await heldWorker("EE");
    await receiveWeek(
      workingWeek("EE", sundayToThursday),
      entered,
      "Working week added",
    );

    // Sunday 5 to Saturday 11 July.
    const leave = await asked(ada.id, "2026-07-05", "2026-07-11");

    expect(await daysOf(leave.id)).toEqual(
      ["05", "06", "07", "08", "09"].map((day) => [`2026-07-${day}`, 1]),
    );
  });
});

describe("a changed Working week Recounts", () => {
  it("the Standing Time off of the Country's Workers, with the cause Working week changed", async () => {
    const ada = await heldWorker("LV");
    const other = await heldWorker("LT");
    const week = workingWeek("LV", [1, 2, 3, 4, 5]);
    await receiveWeek(week, entered, "Working week added");
    // Monday 6 to Friday 10 July: 5 days.
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    const elsewhere = await asked(other.id, "2026-07-06", "2026-07-10");
    await announced();

    await receiveWeek({ ...week, days: [1, 2, 3, 4], version: 2 });

    expect(await daysOf(leave.id)).toEqual(
      ["06", "07", "08", "09"].map((day) => [`2026-07-${day}`, 1]),
    );
    const [, recount] = await changesOf(leave.id);
    expect(recount).toMatchObject({
      kind: "edited",
      by: system,
      reason: "Working week changed",
      before: { days: 5, minutes: 2400 },
      after: { days: 4, minutes: 1920 },
    });
    expect(await announced()).toEqual([
      {
        source: "poc.time",
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: system,
          reason: "Working week changed",
          before: { days: 5, minutes: 2400 },
          timeOff: expect.objectContaining({
            id: leave.id,
            days: 4,
            version: 2,
          }),
        }),
      },
    ]);
    expect(await changesOf(elsewhere.id)).toHaveLength(1);
  });

  it("when newly announced for a Country counted Monday to Friday until then", async () => {
    const ada = await heldWorker("SK");
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    await receiveWeek(
      workingWeek("SK", sundayToThursday, { version: 4 }),
      entered,
      "Working week announced",
    );

    expect(await changesOf(leave.id)).toEqual([
      expect.anything(),
      expect.objectContaining({
        reason: "Working week changed",
        after: { days: 4, minutes: 1920 },
      }),
    ]);
  });

  it("only the days after today: days gone keep their count", async () => {
    const ada = await heldWorker("SI");
    const week = workingWeek("SI", [1, 2, 3, 4, 5]);
    await receiveWeek(week, entered, "Working week added");
    const leave = await asked(ada.id, "2026-07-06", "2026-07-17");

    // On Wednesday 8 July, Tuesdays stop being worked.
    await receiveWeek(
      { ...week, days: [1, 3, 4, 5], version: 2 },
      "2026-07-08",
    );

    expect((await daysOf(leave.id)).map(([date]) => date)).toEqual([
      "2026-07-06",
      "2026-07-07",
      "2026-07-08",
      "2026-07-09",
      "2026-07-10",
      "2026-07-13",
      "2026-07-15",
      "2026-07-16",
      "2026-07-17",
    ]);
  });

  it("nothing when it changes no day, and nothing for a repeat or an older version", async () => {
    const ada = await heldWorker("HR");
    const week = workingWeek("HR", sundayToThursday);
    await receiveWeek(week, entered, "Working week added");
    const leave = await asked(ada.id, "2026-07-05", "2026-07-11");
    await announced();

    // Announced again at a higher version, its days the same.
    await receiveWeek(
      { ...week, version: 2 },
      entered,
      "Working week announced",
    );
    // A repeat, and an older version late.
    await receiveWeek({ ...week, days: [1], version: 2 });
    await receiveWeek({ ...week, days: [1], version: 1 });

    expect(await changesOf(leave.id)).toHaveLength(1);
    expect(await daysOf(leave.id)).toHaveLength(5);
    expect(await announced()).toEqual([]);
  });

  it("nothing when Monday to Friday arrives for a Country already counted by it", async () => {
    const ada = await heldWorker("BG");
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");

    await receiveWeek(
      workingWeek("BG", [1, 2, 3, 4, 5], { removed: true, version: 2 }),
    );

    expect(await changesOf(leave.id)).toHaveLength(1);
    expect(await announced()).toEqual([]);
  });

  it("after writing Open Absence up to today by the Working week as it was", async () => {
    const ada = await heldWorker("RO");
    const week = workingWeek("RO", [1, 2, 3, 4, 5]);
    await receiveWeek(week, entered, "Working week added");
    const data = createTimeOffData(db, sanne, memoryPublisher<TimeEvent>());
    // Sick since Monday 1 June, reported on the 3rd.
    const opened = await data.addOpenAbsence(
      {
        workerId: ada.id,
        typeId: sickness.id,
        firstDay: "2026-06-01",
        startsAfternoon: false,
      },
      "2026-06-03",
    );
    if (!opened.ok) throw new Error("Refused");
    const { id } = opened.value;

    // On Wednesday 10 June, Fridays stop being worked.
    await receiveWeek(
      { ...week, days: [1, 2, 3, 4], version: 2 },
      "2026-06-10",
    );

    // Written through the 10th, Friday 5th counted as it was then.
    expect(await daysOf(id)).toEqual(
      ["01", "02", "03", "04", "05", "08", "09", "10"].map((day) => [
        `2026-06-${day}`,
        1,
      ]),
    );
    // The days since go by the Working week now: no Friday 12th.
    expect(
      (
        await data.standingDays(
          ada.id,
          "2026-06-11",
          "2026-06-15",
          "2026-06-15",
        )
      ).map(({ date }) => date),
    ).toEqual(["2026-06-11", "2026-06-15"]);
  });
});

describe("Holidays' Working weeks, once Entities' are at version 0", () => {
  /** Holds a Working week as Entities announced it before Holidays did. */
  const heldFromEntities = async (country: string, days: number[]) => {
    const { id } = workingWeek(country, days);
    await db
      .insertInto("workingWeekCopies")
      .values({ id, country, days, removed: false, version: 7 })
      .execute();
    return id;
  };
  const fromHolidays = (week: WorkingWeekRecord) =>
    receiveWeek(week, entered, "Working week announced");
  const migrateToZero = () =>
    migrations["2026123585_let_holidays_working_weeks_win"]!.up(db);

  it("replace what was held from Entities, whatever its version, and Recount", async () => {
    const ada = await heldWorker("GR");
    await heldFromEntities("GR", [1, 2, 3, 4, 5]);
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    await migrateToZero();

    await fromHolidays(workingWeek("GR", sundayToThursday));

    expect(await weekOf(ada.id)).toEqual(sundayToThursday);
    expect(await changesOf(leave.id)).toEqual([
      expect.anything(),
      expect.objectContaining({
        reason: "Working week changed",
        after: { days: 4, minutes: 1920 },
      }),
    ]);
  });

  it("Recount nobody when they move no day", async () => {
    const ada = await heldWorker("HU");
    await heldFromEntities("HU", sundayToThursday);
    const leave = await asked(ada.id, "2026-07-05", "2026-07-11");
    await migrateToZero();
    await announced();

    await fromHolidays(workingWeek("HU", sundayToThursday));

    expect(await weekOf(ada.id)).toEqual(sundayToThursday);
    expect(await changesOf(leave.id)).toHaveLength(1);
    expect(await announced()).toEqual([]);
  });

  it("leave a Country not yet announced its Working week", async () => {
    const ada = await heldWorker("IS");
    const id = await heldFromEntities("IS", sundayToThursday);

    await migrateToZero();

    expect(await held(id)).toMatchObject({ version: 0 });
    expect(await weekOf(ada.id)).toEqual(sundayToThursday);
  });
});

describe("a Working week from Entities, which no longer keeps them", () => {
  /** Receives each of Entities' Events for `week`, at versions 1 and up. */
  const fromEntities = async (week: WorkingWeekRecord) => {
    for (const [detailType, version] of [
      ["Working week added", 1],
      ["Working week changed", 2],
      ["Working week announced", 9],
    ] as const) {
      await receiveWeek(
        { ...week, version },
        entered,
        detailType,
        "poc.entities",
      );
    }
  };

  it("changes nothing and Recounts nobody before Holidays announces its Country", async () => {
    const ada = await heldWorker("NO");
    const leave = await asked(ada.id, "2026-07-06", "2026-07-10");
    await announced();
    const week = workingWeek("NO", sundayToThursday);

    await fromEntities(week);

    expect(await held(week.id)).toBeUndefined();
    expect(await weekOf(ada.id)).toEqual([1, 2, 3, 4, 5]);
    expect(await changesOf(leave.id)).toHaveLength(1);
    expect(await announced()).toEqual([]);
  });

  it("changes nothing and Recounts nobody once Holidays has", async () => {
    const ada = await heldWorker("DK");
    await receiveWeek(workingWeek("DK", sundayToThursday));
    const leave = await asked(ada.id, "2026-07-05", "2026-07-11");
    await announced();
    const week = workingWeek("DK", [1, 2, 3]);

    await fromEntities(week);

    expect(await held(week.id)).toBeUndefined();
    expect(await weekOf(ada.id)).toEqual(sundayToThursday);
    expect(await changesOf(leave.id)).toHaveLength(1);
    expect(await announced()).toEqual([]);
  });
});
