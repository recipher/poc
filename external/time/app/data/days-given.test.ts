// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { SYSTEM } from "@poc/db";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { readDaysGiven } from "./days-given.server.ts";
import { recount } from "./recount.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// The day each day of Time off was given (ADR 0100): set from Time's
// today on asking and recording, given to the days a change adds, kept
// for the days it still covers, and untouched by Recounts and decisions.
// Every case takes its own Worker, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };

const policies = createPoliciesData(db, alice, memoryPublisher());
const data = createTimeOffData(db, tom, memoryPublisher<TimeEvent>());

// Workers employed throughout, with no Leaving date.
const employed = seededWorkers.filter(
  ({ startDate, leavingDate }) => startDate < "2026-01-01" && !leavingDate,
);
let next = 0;
/** A seeded Worker no other case here uses. */
const aWorker = () => employed[next++]!;

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  const offer = async (
    name: string,
    family: "leave" | "absence",
    settings: Parameters<typeof policies.setPolicyType>[2],
  ) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings, setUpDay);
    return added.value;
  };
  annual = await offer("Annual leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  sickness = await offer("Sickness", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  });
});

/** Time off of `typeId` for `workerId` from `firstDay` to `lastDay`. */
const timeOff = (
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
): NewTimeOff => ({
  workerId,
  typeId,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
});

/** Adds Time off on `today`, failing the case if it's refused. */
async function added(
  input: NewTimeOff,
  today: string,
  options: { recording?: boolean } = {},
) {
  const result = await data.addTimeOff(input, today, options);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The days given of the Time off with `id`, as runs of dates. */
const givenOf = async (id: string) =>
  (await readDaysGiven(db, [id])).map(({ firstDay, lastDay, givenOn }) => ({
    firstDay,
    lastDay,
    givenOn,
  }));

describe("asking for and recording Time off", () => {
  it("gives every day a request covers on Time's today, weekend included", async () => {
    const worker = aWorker();
    // Thursday 2 to Tuesday 7 July, over a weekend.
    const asked = await added(
      timeOff(worker.id, annual.id, "2026-07-02", "2026-07-07"),
      "2026-03-10",
    );

    expect(await givenOf(asked.id)).toEqual([
      { firstDay: "2026-07-02", lastDay: "2026-07-07", givenOn: "2026-03-10" },
    ]);
  });

  it("gives the days an Approver records, backdated, on the day they record them", async () => {
    const worker = aWorker();
    const recorded = await added(
      timeOff(worker.id, annual.id, "2026-02-02", "2026-02-06"),
      "2026-03-10",
      { recording: true },
    );

    expect(await givenOf(recorded.id)).toEqual([
      { firstDay: "2026-02-02", lastDay: "2026-02-06", givenOn: "2026-03-10" },
    ]);
  });

  it("gives Open Absence's days, those still to come included, on the day it's reported", async () => {
    const worker = aWorker();
    const result = await data.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: sickness.id,
        firstDay: "2026-03-09",
        startsAfternoon: false,
      },
      "2026-03-10",
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);

    expect(await givenOf(result.value.id)).toEqual([
      { firstDay: "2026-03-09", lastDay: null, givenOn: "2026-03-10" },
    ]);
  });
});

describe("changing Time off's dates", () => {
  it("gives the days a change adds on the day of the change, the days still covered keeping theirs", async () => {
    const worker = aWorker();
    const asked = await added(
      timeOff(worker.id, annual.id, "2026-07-06", "2026-07-10"),
      "2026-03-10",
    );

    // A day earlier and three days later.
    const changed = await data.changeOwnTimeOff(
      {
        ...timeOff(worker.id, annual.id, "2026-07-03", "2026-07-13"),
        id: asked.id,
      },
      "2026-04-01",
    );

    expect(changed.ok).toBe(true);
    expect(await givenOf(asked.id)).toEqual([
      { firstDay: "2026-07-03", lastDay: "2026-07-05", givenOn: "2026-04-01" },
      { firstDay: "2026-07-06", lastDay: "2026-07-10", givenOn: "2026-03-10" },
      { firstDay: "2026-07-11", lastDay: "2026-07-13", givenOn: "2026-04-01" },
    ]);
  });

  it("drops the days a change gives back, and gives the days of a move all on the day of the move", async () => {
    const worker = aWorker();
    const asked = await added(
      timeOff(worker.id, annual.id, "2026-07-06", "2026-07-17"),
      "2026-03-10",
    );
    await data.changeOwnTimeOff(
      {
        ...timeOff(worker.id, annual.id, "2026-07-08", "2026-07-10"),
        id: asked.id,
      },
      "2026-04-01",
    );
    expect(await givenOf(asked.id)).toEqual([
      { firstDay: "2026-07-08", lastDay: "2026-07-10", givenOn: "2026-03-10" },
    ]);

    await data.changeOwnTimeOff(
      {
        ...timeOff(worker.id, annual.id, "2026-08-03", "2026-08-07"),
        id: asked.id,
      },
      "2026-04-02",
    );

    expect(await givenOf(asked.id)).toEqual([
      { firstDay: "2026-08-03", lastDay: "2026-08-07", givenOn: "2026-04-02" },
    ]);
  });

  it("gives the days an Approver's correction adds on the day of the correction", async () => {
    const worker = aWorker();
    const recorded = await added(
      timeOff(worker.id, annual.id, "2026-07-06", "2026-07-10"),
      "2026-03-10",
      { recording: true },
    );

    const corrected = await data.correctTimeOff(
      {
        ...timeOff(worker.id, annual.id, "2026-07-06", "2026-07-14"),
        id: recorded.id,
      },
      "2026-05-05",
    );

    expect(corrected.ok).toBe(true);
    expect(await givenOf(recorded.id)).toEqual([
      { firstDay: "2026-07-06", lastDay: "2026-07-10", givenOn: "2026-03-10" },
      { firstDay: "2026-07-11", lastDay: "2026-07-14", givenOn: "2026-05-05" },
    ]);
  });

  it("gives Open Absence's days its start is moved back over on the day of the correction, and drops those after its end", async () => {
    const worker = aWorker();
    const opened = await data.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: sickness.id,
        firstDay: "2026-03-09",
        startsAfternoon: false,
      },
      "2026-03-10",
    );
    if (!opened.ok) throw new Error(`Refused: ${JSON.stringify(opened)}`);
    const { id } = opened.value;

    expect(
      await data.correctOpenAbsence(
        {
          id,
          workerId: worker.id,
          firstDay: "2026-03-05",
          startsAfternoon: false,
        },
        "2026-03-11",
      ),
    ).toMatchObject({ ok: true });
    expect(
      await data.endOpenAbsence(
        { id, workerId: worker.id, lastDay: "2026-03-13", endsMorning: false },
        "2026-03-12",
      ),
    ).toMatchObject({ ok: true });

    expect(await givenOf(id)).toEqual([
      { firstDay: "2026-03-05", lastDay: "2026-03-08", givenOn: "2026-03-11" },
      { firstDay: "2026-03-09", lastDay: "2026-03-13", givenOn: "2026-03-10" },
    ]);
  });
});

describe("what leaves the day given as it was", () => {
  it("is approving, declining or cancelling", async () => {
    const worker = aWorker();
    const approved = await added(
      timeOff(worker.id, annual.id, "2026-07-06", "2026-07-10"),
      "2026-03-10",
    );
    const declined = await added(
      timeOff(worker.id, annual.id, "2026-08-03", "2026-08-07"),
      "2026-03-10",
    );
    const cancelled = await added(
      timeOff(worker.id, annual.id, "2026-09-07", "2026-09-11"),
      "2026-03-10",
    );

    await data.decideTimeOff(
      { id: approved.id, workerId: worker.id, decision: "approved" },
      "2026-04-01",
    );
    await data.decideTimeOff(
      { id: declined.id, workerId: worker.id, decision: "declined" },
      "2026-04-01",
    );
    await data.cancelOwnTimeOff(
      { id: cancelled.id, workerId: worker.id },
      "2026-04-01",
    );

    expect(await givenOf(approved.id)).toEqual([
      { firstDay: "2026-07-06", lastDay: "2026-07-10", givenOn: "2026-03-10" },
    ]);
    expect(await givenOf(declined.id)).toEqual([
      { firstDay: "2026-08-03", lastDay: "2026-08-07", givenOn: "2026-03-10" },
    ]);
    expect(await givenOf(cancelled.id)).toEqual([
      { firstDay: "2026-09-07", lastDay: "2026-09-11", givenOn: "2026-03-10" },
    ]);
  });

  it("is a Recount", async () => {
    const worker = aWorker();
    const asked = await added(
      timeOff(worker.id, annual.id, "2026-07-06", "2026-07-10"),
      "2026-03-10",
    );

    await db
      .transaction()
      .execute((trx) =>
        recount(trx, [worker.id], "2026-04-01", "Holiday changed"),
      );

    expect(await givenOf(asked.id)).toEqual([
      { firstDay: "2026-07-06", lastDay: "2026-07-10", givenOn: "2026-03-10" },
    ]);
  });
});

describe("Time off the server a deploy behind wrote", () => {
  it("reads as wholly given on the UTC date of its created_at, and keeps it for the days a change still covers", async () => {
    const worker = aWorker();
    const id = "01KH00000000000000000000D1";
    // Written with no days given, as the old server writes it.
    await owner
      .insertInto("timeOff")
      .values({
        id,
        workerId: worker.id,
        typeId: annual.id,
        state: "requested",
        firstDay: "2026-07-06",
        lastDay: "2026-07-10",
        createdAt: new Date("2026-03-10T09:00:00Z"),
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values(
        ["06", "07", "08", "09", "10"].map((day) => ({
          timeOffId: id,
          date: `2026-07-${day}`,
          amount: "1",
          minutes: 480,
        })),
      )
      .execute();
    expect(await givenOf(id)).toEqual([
      { firstDay: "2026-07-06", lastDay: "2026-07-10", givenOn: "2026-03-10" },
    ]);

    const changed = await data.changeOwnTimeOff(
      { ...timeOff(worker.id, annual.id, "2026-07-08", "2026-07-14"), id },
      "2026-04-01",
    );

    expect(changed.ok).toBe(true);
    expect(await givenOf(id)).toEqual([
      { firstDay: "2026-07-08", lastDay: "2026-07-10", givenOn: "2026-03-10" },
      { firstDay: "2026-07-11", lastDay: "2026-07-14", givenOn: "2026-04-01" },
    ]);
  });
});
