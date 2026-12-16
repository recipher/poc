// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { SnapshotHoliday, TimeEvent, WorkerRecord } from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// A Worker's Working patterns: an Approver adds, edits and removes them,
// each a Change in the pattern's History; they decide the Worker's
// Working days and their lengths in place of the Working week; and each
// change Recounts every counted day from the earliest date it affects,
// days gone included, in its own transaction. Each case takes its own
// Worker, in a Country no seeded Worker shares.

const db = await testDb<DB>();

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
