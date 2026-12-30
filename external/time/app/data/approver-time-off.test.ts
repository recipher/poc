// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { TimeOffState } from "../lib/time-off.ts";
import { createPoliciesData } from "./policies.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { asWorkforceManager, decideAsShown } from "../../db/decide-as-shown.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;

const policies = createPoliciesData(db, alice, memoryPublisher());
let publisher = memoryPublisher<TimeEvent>();
let data = createTimeOffData(db, tom, publisher);

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
  data = createTimeOffData(db, tom, publisher);
});

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, family, settings] of [
    [
      "Annual leave",
      "leave",
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
    ],
    [
      "Sickness",
      "absence",
      {
        approval: false,
        backdating: 7,
        counting: doesNotCount,
      },
    ],
  ] as const) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings, setUpDay);
    if (name === "Annual leave") annual = added.value;
    else sickness = added.value;
  }
});

const today = "2026-06-15";

/** Time off of `typeId` for `workerId` from `firstDay` to `lastDay`. */
const timeOff = (
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string = firstDay,
  halves: Partial<Pick<NewTimeOff, "startsAfternoon" | "endsMorning">> = {},
): NewTimeOff => ({
  workerId,
  typeId,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...halves,
});

/** Records Time off as an Approver, failing the case if it's refused. */
async function recorded(input: NewTimeOff, on = today) {
  const result = await data.addTimeOff(input, on, {
    recording: { roles: asWorkforceManager },
  });
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The counted days of the Time off with `id`. */
const daysOf = (id: string) =>
  db
    .selectFrom("timeOffDays")
    .select(["date", "amount"])
    .where("timeOffId", "=", id)
    .orderBy("date")
    .execute();

/** Sets the Worker's dates in Time's Copy, as Worker's Events would. */
const employed = (
  workerId: string,
  dates: { startDate?: string; leavingDate?: string | null },
) =>
  owner
    .updateTable("workerCopies")
    .set(dates)
    .where("id", "=", workerId)
    .execute();

/** A `time_off` row and its counted days, written as they are. */
async function written(
  row: {
    id: string;
    workerId: string;
    typeId: string;
    state: TimeOffState;
    firstDay: string;
    lastDay: string | null;
    countedTo?: string;
  },
  days: [date: string, amount: string][],
) {
  await owner
    .insertInto("timeOff")
    .values({ ...row, createdBy: alice, updatedBy: alice })
    .execute();
  if (days.length > 0) {
    await owner
      .insertInto("timeOffDays")
      .values(
        days.map(([date, amount]) => ({
          timeOffId: row.id,
          date,
          amount,
          minutes: Number(amount) * 480,
        })),
      )
      .execute();
  }
}

describe("an Approver recording Time off", () => {
  it("records Leave that needs approval Approved, further back than its Type allows the Worker", async () => {
    const thandiwe = worker("Thandiwe Nkosi");

    const leave = await recorded(
      timeOff(thandiwe.id, annual.id, "2026-06-01", "2026-06-02"),
    );

    expect(leave).toMatchObject({
      state: "approved",
      firstDay: "2026-06-01",
      days: 2,
    });
    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: leave.id }],
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: tom,
        after: expect.objectContaining({ state: "approved" }),
      }),
    ]);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off added",
        detail: expect.objectContaining({
          by: tom,
          typeName: "Annual leave",
          timeOff: expect.objectContaining({ state: "approved" }),
        }),
      }),
    ]);
  });

  it("records Absence Recorded, and Open Absence further back than its Type allows", async () => {
    const farah = worker("Farah Ismail");

    expect(
      await recorded(timeOff(farah.id, sickness.id, "2026-05-04")),
    ).toMatchObject({ state: "recorded", days: 1 });
    expect(
      await data.addOpenAbsence(
        {
          workerId: farah.id,
          typeId: sickness.id,
          firstDay: "2026-06-01",
          startsAfternoon: false,
        },
        today,
        { recording: true },
      ),
    ).toMatchObject({ ok: true, value: { state: "recorded", lastDay: null } });
  });

  it("is still refused for an Archived Worker", async () => {
    const { id } = worker("Thomas Dubois");
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", id)
      .execute();

    expect(
      await data.addTimeOff(timeOff(id, annual.id, "2026-07-06"), today, {
        recording: { roles: asWorkforceManager },
      }),
    ).toEqual({ ok: false, failure: "workerArchived" });
  });
});

describe("an Approver correcting Time off's dates", () => {
  it("moves any days of Standing Time off, days gone included, its state staying", async () => {
    const moussa = worker("Moussa Ndiaye");
    // Approved Leave, Monday 1 to Wednesday 3 June, all gone.
    await written(
      {
        id: "01KH0000000000000000000C01",
        workerId: moussa.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-01",
        lastDay: "2026-06-03",
      },
      [
        ["2026-06-01", "1"],
        // As the calendar counted it then, unlike now.
        ["2026-06-02", "0.5"],
        ["2026-06-03", "1"],
      ],
    );

    const result = await data.correctTimeOff(
      {
        roles: asWorkforceManager,
        id: "01KH0000000000000000000C01",
        workerId: moussa.id,
        firstDay: "2026-06-02",
        lastDay: "2026-06-04",
        startsAfternoon: false,
        endsMorning: true,
      },
      today,
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        state: "approved",
        firstDay: "2026-06-02",
        lastDay: "2026-06-04",
        endsMorning: true,
        days: 2,
      },
    });
    // Tuesday's row kept as it was, Wednesday's too; Thursday's morning
    // counted now; Monday's gone.
    expect(await daysOf("01KH0000000000000000000C01")).toEqual([
      { date: "2026-06-02", amount: "0.5" },
      { date: "2026-06-03", amount: "1.0" },
      { date: "2026-06-04", amount: "0.5" },
    ]);
  });

  it("adds an Edited Change by the Approver and announces Time off changed, whose before holds the old dates", async () => {
    const rosa = worker("Rosa Tzul");
    const leave = await recorded(
      timeOff(rosa.id, annual.id, "2026-07-06", "2026-07-07"),
    );
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, tom, publisher);

    await data.correctTimeOff(
      {
        roles: asWorkforceManager,
        ...timeOff(rosa.id, annual.id, "2026-07-06", "2026-07-08"),
        id: leave.id,
      },
      today,
    );

    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: leave.id }],
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: tom,
      before: { lastDay: "2026-07-07", days: 2 },
      after: { lastDay: "2026-07-08", days: 3 },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: tom,
          typeName: "Annual leave",
          timeOff: expect.objectContaining({ state: "approved", days: 3 }),
          before: expect.not.objectContaining({ state: expect.anything() }),
        }),
      }),
    ]);
  });

  it("corrects a Requested request, which stays Requested", async () => {
    const paolo = worker("Paolo Reyes");
    const requested = await data.addTimeOff(
      timeOff(paolo.id, annual.id, "2026-07-13"),
      today,
    );
    const { id } = (requested as { value: { id: string } }).value;

    expect(
      await data.correctTimeOff(
        {
          roles: asWorkforceManager,
          ...timeOff(paolo.id, annual.id, "2026-07-14"),
          id,
        },
        today,
      ),
    ).toMatchObject({ ok: true, value: { state: "requested", days: 1 } });
  });

  it("refuses Declined Time off, Open Absence, the same dates, overlaps and someone else's", async () => {
    const bikash = worker("Bikash Shrestha");
    const leave = await recorded(
      timeOff(bikash.id, annual.id, "2026-07-20", "2026-07-21"),
    );
    const next = await recorded(
      timeOff(bikash.id, annual.id, "2026-07-23", "2026-07-24"),
    );
    await written(
      {
        id: "01KH0000000000000000000C02",
        workerId: bikash.id,
        typeId: annual.id,
        state: "declined",
        firstDay: "2026-07-27",
        lastDay: "2026-07-27",
      },
      [["2026-07-27", "1"]],
    );
    await written(
      {
        id: "01KH0000000000000000000C03",
        workerId: bikash.id,
        typeId: sickness.id,
        state: "recorded",
        firstDay: "2026-06-10",
        lastDay: null,
        countedTo: today,
      },
      [],
    );
    const correct = (id: string, firstDay: string, lastDay: string) =>
      data.correctTimeOff(
        {
          roles: asWorkforceManager,
          ...timeOff(bikash.id, annual.id, firstDay, lastDay),
          id,
        },
        today,
      );

    expect(
      await correct("01KH0000000000000000000C02", "2026-07-28", "2026-07-28"),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect(
      await correct("01KH0000000000000000000C03", "2026-06-10", "2026-06-12"),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect(await correct(leave.id, "2026-07-20", "2026-07-21")).toEqual({
      ok: false,
      failure: "unchanged",
    });
    expect(await correct(leave.id, "2026-07-20", "2026-07-23")).toMatchObject({
      ok: false,
      failure: "overlaps",
      other: { id: next.id },
    });
    expect(
      await data.correctTimeOff(
        {
          roles: asWorkforceManager,
          ...timeOff(worker("Rosa Tzul").id, annual.id, "2026-07-20"),
          id: leave.id,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("an Approver correcting Open Absence's first day", () => {
  /** Reports Open Absence of Sickness for `workerId` from `firstDay`. */
  async function opened(workerId: string, firstDay: string) {
    const result = await data.addOpenAbsence(
      { workerId, typeId: sickness.id, firstDay, startsAfternoon: false },
      today,
      { recording: true },
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    return result.value;
  }
  /** Moves the Open Absence `id` of `workerId` to start on `firstDay`. */
  const move = (
    workerId: string,
    id: string,
    firstDay: string,
    startsAfternoon = false,
  ) =>
    data.correctOpenAbsence({ id, workerId, firstDay, startsAfternoon }, today);

  it("moves it earlier or later, keeping it open, counting days newly covered and dropping the rest", async () => {
    const callum = worker("Callum Reid");
    // Wednesday 10 June to today, Monday 15th, a Holiday in Scotland, where
    // Callum works: 3 Working days so far.
    const absence = await opened(callum.id, "2026-06-10");

    expect(await move(callum.id, absence.id, "2026-06-08")).toMatchObject({
      ok: true,
      value: {
        state: "recorded",
        firstDay: "2026-06-08",
        lastDay: null,
        days: null,
      },
    });
    expect((await daysOf(absence.id)).map(({ date }) => date)).toEqual(
      ["08", "09", "10", "11", "12"].map((day) => `2026-06-${day}`),
    );

    expect(await move(callum.id, absence.id, "2026-06-11", true)).toMatchObject(
      {
        ok: true,
        value: { firstDay: "2026-06-11", startsAfternoon: true, lastDay: null },
      },
    );
    expect(await daysOf(absence.id)).toEqual([
      { date: "2026-06-11", amount: "0.5" },
      { date: "2026-06-12", amount: "1.0" },
    ]);
    expect(
      (await data.ownTimeOff(callum.id, absence.id, today))?.open?.soFar,
    ).toBe(1.5);
  });

  it("adds an Edited Change by the Approver and announces Time off changed", async () => {
    const oliver = worker("Oliver Bennett");
    const absence = await opened(oliver.id, "2026-06-10");
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, tom, publisher);

    await move(oliver.id, absence.id, "2026-06-09");

    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: absence.id }],
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: tom,
      before: { firstDay: "2026-06-10" },
      after: { firstDay: "2026-06-09" },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          by: tom,
          timeOff: expect.objectContaining({
            firstDay: "2026-06-09",
            lastDay: null,
            days: null,
          }),
        }),
      }),
    ]);
  });

  it("refuses a first day after today, the same one, one another's first half day holds, one before the Start date, and Time off with a last day", async () => {
    const juliana = worker("Juliana Ospina");
    const leave = await recorded(timeOff(juliana.id, annual.id, "2026-06-03"));
    const absence = await opened(juliana.id, "2026-06-09");
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-06-02" })
      .where("id", "=", juliana.id)
      .execute();

    expect(await move(juliana.id, absence.id, "2026-06-16")).toEqual({
      ok: false,
      failure: "notOpenable",
    });
    expect(await move(juliana.id, absence.id, "2026-06-09")).toEqual({
      ok: false,
      failure: "unchanged",
    });
    expect(await move(juliana.id, absence.id, "2026-06-03")).toMatchObject({
      ok: false,
      failure: "overlaps",
      other: { id: leave.id },
    });
    expect(await move(juliana.id, absence.id, "2026-06-01")).toEqual({
      ok: false,
      failure: "beforeStartDate",
      startDate: "2026-06-02",
    });
    expect(await move(juliana.id, leave.id, "2026-06-02")).toEqual({
      ok: false,
      failure: "notAllowed",
    });
    // Starting on the 4th, it runs into nothing.
    expect(await move(juliana.id, absence.id, "2026-06-04")).toMatchObject({
      ok: true,
    });
  });
});

describe("an Approver correcting an Archived Worker's Time off", () => {
  it("cuts their Time off, Open Absence included, but newly covers no day", async () => {
    const aoife = worker("Aoife Byrne");
    const leave = await recorded(
      timeOff(aoife.id, annual.id, "2026-07-06", "2026-07-08"),
    );
    const open = await data.addOpenAbsence(
      {
        workerId: aoife.id,
        typeId: sickness.id,
        firstDay: "2026-06-10",
        startsAfternoon: false,
      },
      today,
      { recording: true },
    );
    const { id: absence } = (open as { value: { id: string } }).value;
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", aoife.id)
      .execute();
    const correct = (firstDay: string, lastDay: string) =>
      data.correctTimeOff(
        {
          roles: asWorkforceManager,
          ...timeOff(aoife.id, annual.id, firstDay, lastDay),
          id: leave.id,
        },
        today,
      );
    const move = (firstDay: string) =>
      data.correctOpenAbsence(
        { id: absence, workerId: aoife.id, firstDay, startsAfternoon: false },
        today,
      );

    expect(await correct("2026-07-06", "2026-07-09")).toEqual({
      ok: false,
      failure: "onlyCutting",
    });
    expect(await correct("2026-07-03", "2026-07-07")).toEqual({
      ok: false,
      failure: "onlyCutting",
    });
    expect(await correct("2026-07-06", "2026-07-07")).toMatchObject({
      ok: true,
      value: { days: 2 },
    });
    expect(await move("2026-06-09")).toEqual({
      ok: false,
      failure: "onlyCutting",
    });
    expect(await move("2026-06-11")).toMatchObject({
      ok: true,
      value: { firstDay: "2026-06-11" },
    });
  });
});

describe("an Approver cancelling Time off", () => {
  it("cancels Approved Leave at any time, with a reason, its counted days frozen, announcing its old state", async () => {
    const robert = worker("Robert Fugui");
    const leave = await recorded(
      timeOff(robert.id, annual.id, "2026-06-01", "2026-06-02"),
    );
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, tom, publisher);

    const result = await data.cancelTimeOff(
      { id: leave.id, workerId: robert.id, reason: "Booked in error" },
      today,
    );

    expect(result).toMatchObject({
      ok: true,
      value: { state: "cancelled", days: 2 },
    });
    expect(await daysOf(leave.id)).toHaveLength(2);
    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: leave.id }],
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: tom,
      reason: "Booked in error",
      before: { state: "approved" },
      after: { state: "cancelled" },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          reason: "Booked in error",
          before: expect.objectContaining({ state: "approved" }),
        }),
      }),
    ]);
  });

  it("cancels Recorded Absence further back than the Worker could, with no reason", async () => {
    const maria = worker("María Zelaya");
    const absence = await recorded(
      timeOff(maria.id, sickness.id, "2026-04-06"),
    );

    expect(
      await data.cancelTimeOff({ id: absence.id, workerId: maria.id }, today),
    ).toMatchObject({ ok: true, value: { state: "cancelled" } });
    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: absence.id }],
    });
    expect(changes[0]!.reason).toBeUndefined();
  });

  it("cancels Open Absence, giving it today as its last day and its days through today", async () => {
    const jon = worker("Jón Einarsson");
    // Written through Wednesday 10 June.
    await written(
      {
        id: "01KH0000000000000000000X01",
        workerId: jon.id,
        typeId: sickness.id,
        state: "recorded",
        firstDay: "2026-06-09",
        lastDay: null,
        countedTo: "2026-06-10",
      },
      [
        ["2026-06-09", "1"],
        ["2026-06-10", "1"],
      ],
    );

    expect(
      await data.cancelTimeOff(
        { id: "01KH0000000000000000000X01", workerId: jon.id },
        today,
      ),
    ).toMatchObject({
      ok: true,
      value: { state: "cancelled", lastDay: today, days: 5 },
    });
    expect(await daysOf("01KH0000000000000000000X01")).toHaveLength(5);
  });

  it("refuses a Requested request, which is declined instead, and Declined or Cancelled Time off", async () => {
    const nimal = worker("Nimal Perera");
    const requested = await data.addTimeOff(
      timeOff(nimal.id, annual.id, "2026-07-06"),
      today,
    );
    const { id } = (requested as { value: { id: string } }).value;

    expect(await data.cancelTimeOff({ id, workerId: nimal.id }, today)).toEqual(
      { ok: false, failure: "notAllowed" },
    );
    const leave = await recorded(timeOff(nimal.id, annual.id, "2026-07-07"));
    await data.cancelTimeOff({ id: leave.id, workerId: nimal.id }, today);
    expect(
      await data.cancelTimeOff({ id: leave.id, workerId: nimal.id }, today),
    ).toEqual({ ok: false, failure: "notAllowed" });
  });

  it("cancels an Archived Worker's existing Time off", async () => {
    const anna = worker("Anna Molisa");
    const leave = await recorded(timeOff(anna.id, annual.id, "2026-07-06"));
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", anna.id)
      .execute();

    expect(
      await data.cancelTimeOff({ id: leave.id, workerId: anna.id }, today),
    ).toMatchObject({ ok: true });
  });
});

describe("an Approver and Open Absence", () => {
  it("cuts Leave it ran into, so it can be ended, counting the days given back to it", async () => {
    const martin = worker("Martín Pereira");
    // Approved Leave, Wednesday 10 to Friday 12 June, booked before the
    // Absence from Monday 8th, which was written through today without it.
    await written(
      {
        id: "01KH0000000000000000000R01",
        workerId: martin.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-10",
        lastDay: "2026-06-12",
      },
      [
        ["2026-06-10", "1"],
        ["2026-06-11", "1"],
        ["2026-06-12", "1"],
      ],
    );
    await written(
      {
        id: "01KH0000000000000000000R02",
        workerId: martin.id,
        typeId: sickness.id,
        state: "recorded",
        firstDay: "2026-06-08",
        lastDay: null,
        countedTo: today,
      },
      [
        ["2026-06-08", "1"],
        ["2026-06-09", "1"],
        ["2026-06-15", "1"],
      ],
    );
    const end = () =>
      data.endOpenAbsence(
        {
          id: "01KH0000000000000000000R02",
          workerId: martin.id,
          lastDay: today,
          endsMorning: false,
        },
        today,
      );
    expect(await end()).toMatchObject({ ok: false, failure: "overlaps" });

    // Cut to Wednesday alone: Thursday and Friday are the Absence's now.
    expect(
      await data.correctTimeOff(
        {
          roles: asWorkforceManager,
          ...timeOff(martin.id, annual.id, "2026-06-10"),
          id: "01KH0000000000000000000R01",
        },
        today,
      ),
    ).toMatchObject({ ok: true, value: { days: 1 } });
    expect(await daysOf("01KH0000000000000000000R02")).toEqual(
      ["08", "09", "11", "12", "15"].map((day) => ({
        date: `2026-06-${day}`,
        amount: "1.0",
      })),
    );
    // Still ran into Wednesday: cancel it, and that's the Absence's too.
    expect(await end()).toMatchObject({ ok: false, failure: "overlaps" });
    await data.cancelTimeOff(
      { id: "01KH0000000000000000000R01", workerId: martin.id },
      today,
    );
    expect(await end()).toMatchObject({ ok: true, value: { days: 6 } });
  });

  /**
   * Leave the Worker named `name` has Requested, from Wednesday 10 June to
   * `lastDay`, and Open Absence they reported on Thursday 11th from Monday
   * 8th, which left the Leave's days out.
   */
  async function ranIntoRequest(name: string, lastDay = "2026-06-10") {
    const { id: workerId } = worker(name);
    const asked = await data.addTimeOff(
      timeOff(workerId, annual.id, "2026-06-10", lastDay),
      "2026-06-01",
    );
    const opened = await data.addOpenAbsence(
      {
        workerId,
        typeId: sickness.id,
        firstDay: "2026-06-08",
        startsAfternoon: false,
      },
      "2026-06-11",
    );
    if (!asked.ok || !opened.ok) throw new Error("Refused");
    return { workerId, request: asked.value.id, open: opened.value.id };
  }

  /** The days of June the Time off with `id` counts, each a whole one. */
  const wholeDaysOf = async (id: string) =>
    (await daysOf(id)).map(({ date, amount }) => {
      expect(amount).toBe("1.0");
      return date.slice(-2);
    });

  it("declines Leave it ran into, giving its days back to it", async () => {
    const { workerId, request, open } = await ranIntoRequest("Jimmy Kalsakau");
    expect(await wholeDaysOf(open)).toEqual(["08", "09", "11"]);

    expect(
      await decideAsShown(
        data,
        { id: request, workerId, decision: "declined" },
        "2026-06-11",
      ),
    ).toMatchObject({ ok: true });

    expect(await wholeDaysOf(open)).toEqual(["08", "09", "10", "11"]);
    // The Declined request's own stay, frozen.
    expect(await wholeDaysOf(request)).toEqual(["10"]);
  });

  it("declines Leave it ran into, giving back none after the Leaving date", async () => {
    const { workerId, request, open } = await ranIntoRequest(
      "Neema Mushi",
      "2026-06-11",
    );
    await employed(workerId, { leavingDate: "2026-06-10" });

    await decideAsShown(
      data,
      { id: request, workerId, decision: "declined" },
      "2026-06-11",
    );

    expect(await wholeDaysOf(open)).toEqual(["08", "09", "10"]);
  });

  it("approves Leave it ran into, which keeps its days", async () => {
    const { workerId, request, open } = await ranIntoRequest("Esther Maetala");

    expect(
      await decideAsShown(
        data,
        { id: request, workerId, decision: "approved" },
        "2026-06-11",
      ),
    ).toMatchObject({ ok: true });

    expect(await wholeDaysOf(open)).toEqual(["08", "09", "11"]);
  });

  it("ends a Worker's Open Absence however far back it began", async () => {
    const gabriela = worker("Gabriela Andrade");
    const open = await data.addOpenAbsence(
      {
        workerId: gabriela.id,
        typeId: sickness.id,
        firstDay: "2026-05-04",
        startsAfternoon: false,
      },
      today,
      { recording: true },
    );
    const { id } = (open as { value: { id: string } }).value;

    expect(
      await data.endOpenAbsence(
        {
          id,
          workerId: gabriela.id,
          lastDay: "2026-05-08",
          endsMorning: false,
        },
        today,
      ),
    ).toMatchObject({ ok: true, value: { lastDay: "2026-05-08", days: 5 } });
  });
});

describe("a Worker cancelling their Open Absence", () => {
  it("gives it today as its last day", async () => {
    const lily = worker("Lily Wale");
    const open = await data.addOpenAbsence(
      {
        workerId: lily.id,
        typeId: sickness.id,
        firstDay: "2026-06-12",
        startsAfternoon: false,
      },
      today,
    );
    const { id } = (open as { value: { id: string } }).value;

    expect(
      await data.cancelOwnTimeOff({ id, workerId: lily.id }, today),
    ).toMatchObject({
      ok: true,
      value: { state: "cancelled", lastDay: today, days: 2 },
    });
  });
});

describe("an Approver and the Start date and the Leaving date", () => {
  it("can't record Time off or Open Absence outside them, however far back", async () => {
    const sita = worker("Sita Gurung");
    await employed(sita.id, {
      startDate: "2026-05-04",
      leavingDate: "2026-06-30",
    });

    expect(
      await data.addTimeOff(
        timeOff(sita.id, annual.id, "2026-06-29", "2026-07-01"),
        today,
        { recording: { roles: asWorkforceManager } },
      ),
    ).toEqual({
      ok: false,
      failure: "afterLeavingDate",
      leavingDate: "2026-06-30",
    });
    expect(
      await data.addOpenAbsence(
        {
          workerId: sita.id,
          typeId: sickness.id,
          firstDay: "2026-05-01",
          startsAfternoon: false,
        },
        today,
        { recording: true },
      ),
    ).toEqual({
      ok: false,
      failure: "beforeStartDate",
      startDate: "2026-05-04",
    });
    expect(
      (await recorded(timeOff(sita.id, annual.id, "2026-05-04", "2026-05-05")))
        .days,
    ).toBe(2);
  });

  it("can't correct Time off to newly cover days outside them, but can keep or give back those it has", async () => {
    const serah = worker("Serah Naupa");
    const leave = await recorded(
      timeOff(serah.id, annual.id, "2026-06-24", "2026-06-26"),
    );
    await employed(serah.id, { leavingDate: "2026-06-24" });
    const correct = (firstDay: string, lastDay: string) =>
      data.correctTimeOff(
        {
          roles: asWorkforceManager,
          ...timeOff(serah.id, annual.id, firstDay, lastDay),
          id: leave.id,
        },
        today,
      );

    expect(await correct("2026-06-24", "2026-06-29")).toEqual({
      ok: false,
      failure: "afterLeavingDate",
      leavingDate: "2026-06-24",
    });
    expect(await correct("2026-06-23", "2026-06-25")).toMatchObject({
      ok: true,
      value: { days: 3 },
    });
  });

  it("gives back to Open Absence the days of Leave cut from it no further than the Leaving date", async () => {
    const carolina = worker("Carolina Peña");
    await written(
      {
        id: "01KH0000000000000000000S01",
        workerId: carolina.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-10",
        lastDay: "2026-06-12",
      },
      [
        ["2026-06-10", "1"],
        ["2026-06-11", "1"],
        ["2026-06-12", "1"],
      ],
    );
    await written(
      {
        id: "01KH0000000000000000000S02",
        workerId: carolina.id,
        typeId: sickness.id,
        state: "recorded",
        firstDay: "2026-06-08",
        lastDay: null,
        countedTo: today,
      },
      [
        ["2026-06-08", "1"],
        ["2026-06-09", "1"],
      ],
    );
    await employed(carolina.id, { leavingDate: "2026-06-11" });

    await data.cancelTimeOff(
      { id: "01KH0000000000000000000S01", workerId: carolina.id },
      today,
    );

    expect(await daysOf("01KH0000000000000000000S02")).toEqual(
      ["08", "09", "10", "11"].map((day) => ({
        date: `2026-06-${day}`,
        amount: "1.0",
      })),
    );
  });
});

describe("a decision on a request that changed since the Approver opened it", () => {
  /** The Worker's request with `id`, as its card is read. */
  const cardOf = async (workerId: string, id: string) =>
    (await data.requestsToDecide(workerId)).find((card) => card.id === id)!;

  /** A request of the Worker's named, from `firstDay` to `lastDay`. */
  async function requested(name: string, firstDay: string, lastDay: string) {
    const { id: workerId } = worker(name);
    const asked = await data.addTimeOff(
      timeOff(workerId, annual.id, firstDay, lastDay),
      today,
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    return { workerId, id: asked.value.id };
  }

  type Span = [firstDay: string, lastDay: string];
  it.each<["approved" | "declined", Span, Span]>([
    ["approved", ["2026-07-06", "2026-07-07"], ["2026-07-08", "2026-07-09"]],
    ["declined", ["2026-07-13", "2026-07-14"], ["2026-07-15", "2026-07-16"]],
  ])(
    "isn't %s once its dates were edited, until the Approver has seen them",
    async (decision, before, after) => {
      const { workerId, id } = await requested("Farah Ismail", ...before);
      const { shown } = await cardOf(workerId, id);
      // As many days, so only its dates tell.
      const edited = await data.changeOwnTimeOff(
        { ...timeOff(workerId, annual.id, ...after), id },
        today,
      );
      expect(edited.ok).toBe(true);
      publisher.published.length = 0;

      expect(
        await data.decideTimeOff(
          { id, workerId, decision, shown, roles: asWorkforceManager },
          today,
        ),
      ).toEqual({ ok: false, failure: "changed" });
      expect(publisher.published).toEqual([]);

      const now = await cardOf(workerId, id);
      expect(now.state).toBe("requested");
      expect(
        await data.decideTimeOff(
          {
            id,
            workerId,
            decision,
            shown: now.shown,
            roles: asWorkforceManager,
          },
          today,
        ),
      ).toMatchObject({ ok: true, value: { state: decision } });
    },
  );

  it("is refused from a page that didn't say what it showed", async () => {
    const { workerId, id } = await requested(
      "Farah Ismail",
      "2026-07-20",
      "2026-07-21",
    );

    expect(
      await data.decideTimeOff(
        {
          id,
          workerId,
          decision: "approved",
          shown: "",
          roles: asWorkforceManager,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "changed" });
  });

  it("refuses only those that changed, of several decided at once", async () => {
    const first = await requested("Farah Ismail", "2026-08-03", "2026-08-04");
    const second = await requested("Farah Ismail", "2026-08-10", "2026-08-11");
    const { workerId } = first;
    const cards = [
      await cardOf(workerId, first.id),
      await cardOf(workerId, second.id),
    ];
    await data.changeOwnTimeOff(
      {
        ...timeOff(workerId, annual.id, "2026-08-03", "2026-08-05"),
        id: first.id,
      },
      today,
    );

    expect(
      await data.decideTimeOffs(
        cards.map(({ id, shown }) => ({
          id,
          workerId,
          decision: "approved" as const,
          shown,
          roles: asWorkforceManager,
        })),
        today,
      ),
    ).toEqual([
      { ok: false, failure: "changed" },
      { ok: true, value: expect.objectContaining({ id: second.id }) },
    ]);
  });
});
