// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import type { TimeOffState } from "../lib/time-off.ts";
import type { NewOpenAbsence } from "./open-absence.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { asWorkforceManager, decideAsShown } from "../../db/decide-as-shown.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const sanneUser = {
  id: "auth0|sanne",
  name: "Sanne Visser",
  email: "sannevisser@recipher.co.uk",
};
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");
const kenji = worker("Kenji Watanabe");
const luka = seededWorkers[1]!;
const [other, another] = seededWorkers.filter(
  (worker) =>
    ![sanne.id, kenji.id, luka.id].includes(worker.id) &&
    worker.name !== "Lotte Peeters",
) as [typeof sanne, typeof sanne];

const policies = createPoliciesData(db, alice, memoryPublisher());
let publisher = memoryPublisher<TimeEvent>();
let data = createTimeOffData(db, sanneUser, publisher);

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
  data = createTimeOffData(db, sanneUser, publisher);
});

async function offered(
  name: string,
  family: "leave" | "absence",
  settings: TypeSettings,
) {
  const added = await policies.addType({ name, family });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings, setUpDay);
  return added.value;
}

let annual: { id: string };
let sickness: { id: string };
let unoffered: { id: string };

beforeAll(async () => {
  annual = await offered("Annual leave", "leave", {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  sickness = await offered("Sickness", "absence", {
    approval: false,
    backdating: 7,
    counting: doesNotCount,
  });
  const added = await policies.addType({ name: "Sabbatical", family: "leave" });
  if (!added.ok) throw new Error("Sabbatical was refused");
  unoffered = added.value;
});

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

const today = "2026-06-15";

/** Adds Time off on `on`, today unless given. */
const addOn = (input: NewTimeOff, on = today) => data.addTimeOff(input, on);

/** Adds Time off, failing the case if it's refused. */
async function added(input: NewTimeOff, on = today) {
  const result = await addOn(input, on);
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

describe("adding Time off", () => {
  it("starts Leave that needs approval Requested, counting each Working day", async () => {
    // Monday 22 to Friday 26 June, with a weekend after.
    const added_ = await added(
      timeOff(sanne.id, annual.id, "2026-06-22", "2026-06-28"),
    );

    expect(added_).toMatchObject({
      id: ulid,
      workerId: sanne.id,
      typeId: annual.id,
      typeName: "Annual leave",
      state: "requested",
      firstDay: "2026-06-22",
      lastDay: "2026-06-28",
      days: 5,
    });
    expect(await daysOf(added_.id)).toEqual(
      ["22", "23", "24", "25", "26"].map((day) => ({
        date: `2026-06-${day}`,
        amount: "1.0",
      })),
    );
  });

  it("starts Absence that needs no approval Recorded, backdated as its Type allows", async () => {
    const recorded = await added(
      timeOff(sanne.id, sickness.id, "2026-06-08", "2026-06-09"),
    );

    expect(recorded).toMatchObject({ state: "recorded", days: 2 });
  });

  it("counts Half days as 0.5", async () => {
    const half = await added(
      timeOff(sanne.id, annual.id, "2026-07-06", "2026-07-08", {
        startsAfternoon: true,
        endsMorning: true,
      }),
    );

    expect(half.days).toBe(2);
    expect(await daysOf(half.id)).toEqual([
      { date: "2026-07-06", amount: "0.5" },
      { date: "2026-07-07", amount: "1.0" },
      { date: "2026-07-08", amount: "0.5" },
    ]);
  });

  it("lets a morning and an afternoon of one day be different Time off", async () => {
    await added(
      timeOff(sanne.id, annual.id, "2026-07-13", "2026-07-13", {
        endsMorning: true,
      }),
    );

    const afternoon = await addOn(
      timeOff(sanne.id, sickness.id, "2026-07-13", "2026-07-13", {
        startsAfternoon: true,
      }),
      "2026-07-13",
    );

    expect(afternoon.ok).toBe(true);
  });

  it("adds an Added Change holding its fields and derived days", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2026-07-20", "2026-07-21"),
    );

    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: requested.id }],
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: sanneUser,
        before: null,
        after: {
          typeId: annual.id,
          state: "requested",
          firstDay: "2026-07-20",
          lastDay: "2026-07-21",
          startsAfternoon: false,
          endsMorning: false,
          days: 2,
        },
      }),
    ]);
  });

  it("announces Time off added, whole, with its Type's name, and empties the outbox", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2026-07-27", "2026-07-27"),
    );

    expect(publisher.published).toEqual([
      {
        source: "poc.time",
        detailType: "Time off added",
        detail: {
          id: ulid,
          by: sanneUser,
          typeName: "Annual leave",
          unit: "days",
          workerName: "Sanne Visser",
          approval: {
            waitsFor: [
              "workforce_manager",
              "hr_manager",
              "account_owner",
              "hr_team",
            ],
            passedBy: [],
            reason: "asked",
          },
          timeOff: {
            id: requested.id,
            workerId: sanne.id,
            typeId: annual.id,
            state: "requested",
            firstDay: "2026-07-27",
            lastDay: "2026-07-27",
            startsAfternoon: false,
            endsMorning: false,
            days: 1,
            minutes: 480,
            version: 1,
            updatedAt: iso,
            updatedBy: sanneUser,
          },
        },
      },
    ]);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });
});

describe("refusing Time off", () => {
  it("refuses Time off that overlaps other Standing Time off, naming it", async () => {
    const first = await added(
      timeOff(sanne.id, annual.id, "2026-08-03", "2026-08-07"),
    );

    const result = await addOn(
      timeOff(sanne.id, sickness.id, "2026-08-07", "2026-08-10"),
      "2026-08-07",
    );

    expect(result).toEqual({
      ok: false,
      failure: "overlaps",
      other: {
        id: first.id,
        typeName: "Annual leave",
        state: "requested",
        firstDay: "2026-08-03",
        lastDay: "2026-08-07",
        startsAfternoon: false,
        endsMorning: false,
      },
    });
    expect(publisher.published).toHaveLength(1);
  });

  it("refuses two pieces of Time off on one half day", async () => {
    await added(
      timeOff(sanne.id, annual.id, "2026-08-17", "2026-08-17", {
        endsMorning: true,
      }),
    );

    const result = await addOn(
      timeOff(sanne.id, annual.id, "2026-08-14", "2026-08-17"),
    );

    expect(result).toMatchObject({ ok: false, failure: "overlaps" });
  });

  it("refuses Time off over an Open Absence's days to today", async () => {
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH00000000000000000000A1",
        workerId: luka.id,
        typeId: sickness.id,
        state: "recorded",
        firstDay: "2026-06-10",
        lastDay: null,
        createdBy: alice,
        updatedBy: alice,
      })
      .execute();

    const result = await addOn(
      timeOff(luka.id, annual.id, "2026-06-15", "2026-06-16"),
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "overlaps",
      other: { id: "01KH00000000000000000000A1", lastDay: null },
    });
  });

  it("refuses Time off with no Working days", async () => {
    const result = await addOn(
      timeOff(sanne.id, annual.id, "2026-08-22", "2026-08-23"),
    );

    expect(result).toEqual({ ok: false, failure: "noWorkingDays" });
  });

  it("refuses a Type that can't be backdated starting before today, but not today", async () => {
    expect(
      await addOn(timeOff(sanne.id, annual.id, "2026-06-12", "2026-06-16")),
    ).toEqual({ ok: false, failure: "tooFarBack", earliest: today });
    expect((await addOn(timeOff(sanne.id, annual.id, today, today))).ok).toBe(
      true,
    );
  });

  it("refuses Absence further back than its Type allows", async () => {
    expect(
      await addOn(timeOff(sanne.id, sickness.id, "2026-06-05", "2026-06-05")),
    ).toEqual({ ok: false, failure: "tooFarBack", earliest: "2026-06-08" });
  });

  it("refuses a Type the Worker's Effective Policy doesn't offer", async () => {
    expect(
      await addOn(timeOff(sanne.id, unoffered.id, "2026-09-07", "2026-09-07")),
    ).toEqual({ ok: false, failure: "typeNotOffered" });
  });

  it("refuses a Type counted per Arrival asked for, or recorded, with no Arrival", async () => {
    const paternity = await offered("Arrival-only leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "weeks",
        allowance: 2,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 0, closes: { count: 52, unit: "weeks" } },
        mostBlocks: 2,
      },
    });
    const asked = timeOff(sanne.id, paternity.id, "2026-09-07", "2026-09-11");

    expect(await addOn(asked)).toEqual({
      ok: false,
      failure: "arrivalNeeded",
    });
    expect(
      await data.addTimeOff(asked, today, {
        recording: { roles: asWorkforceManager },
      }),
    ).toEqual({
      ok: false,
      failure: "arrivalNeeded",
    });
  });

  it("refuses new Time off for an Archived Worker", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", kenji.id)
      .execute();

    expect(
      await addOn(timeOff(kenji.id, annual.id, "2026-09-07", "2026-09-07")),
    ).toEqual({ ok: false, failure: "workerArchived" });
  });

  it("refuses a Worker Time doesn't hold", async () => {
    expect(
      await addOn(
        timeOff("01KH0000000000000000000000", annual.id, "2026-09-07"),
      ),
    ).toEqual({ ok: false, failure: "workerNotFound" });
  });

  it("refuses dates that aren't a span", async () => {
    expect(
      await addOn(timeOff(sanne.id, annual.id, "2026-09-08", "2026-09-07")),
    ).toEqual({ ok: false, failure: "notASpan" });
  });
});

describe("the exclusion constraint", () => {
  const row = (
    id: string,
    state: TimeOffState,
    firstDay: string,
    lastDay: string,
  ) =>
    ({
      id,
      workerId: sanne.id,
      typeId: annual.id,
      state,
      firstDay,
      lastDay,
      createdBy: alice,
      updatedBy: alice,
    }) as const;

  it("refuses two Standing pieces of one Worker's Time off sharing a half day, whoever writes", async () => {
    await owner
      .insertInto("timeOff")
      .values(
        row(
          "01KH00000000000000000000C1",
          "approved",
          "2026-10-05",
          "2026-10-06",
        ),
      )
      .execute();

    await expect(
      owner
        .insertInto("timeOff")
        .values(
          row(
            "01KH00000000000000000000C2",
            "recorded",
            "2026-10-06",
            "2026-10-07",
          ),
        )
        .execute(),
    ).rejects.toThrow(/time_off_no_overlap/);
  });

  it("lets Declined and Cancelled Time off share days with Standing", async () => {
    await owner
      .insertInto("timeOff")
      .values([
        row(
          "01KH00000000000000000000C3",
          "declined",
          "2026-10-12",
          "2026-10-13",
        ),
        row(
          "01KH00000000000000000000C4",
          "cancelled",
          "2026-10-12",
          "2026-10-13",
        ),
        row(
          "01KH00000000000000000000C5",
          "requested",
          "2026-10-12",
          "2026-10-13",
        ),
      ])
      .execute();
  });
});

describe("Time off in a Leave year", () => {
  it("lists a Worker's Standing Time off touching the dates, with its Type", async () => {
    const shown = await added(
      timeOff(sanne.id, annual.id, "2026-11-30", "2026-12-02"),
    );
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH00000000000000000000D1",
        workerId: sanne.id,
        typeId: annual.id,
        state: "declined",
        firstDay: "2026-11-30",
        lastDay: "2026-11-30",
        createdBy: alice,
        updatedBy: alice,
      })
      .execute();

    const listed = await data.standingTimeOff(
      sanne.id,
      "2026-12-01",
      "2026-12-31",
    );

    expect(listed.map(({ id }) => id)).toContain(shown.id);
    expect(listed.map(({ id }) => id)).not.toContain(
      "01KH00000000000000000000D1",
    );
    expect(listed.find(({ id }) => id === shown.id)).toMatchObject({
      typeName: "Annual leave",
      family: "leave",
      state: "requested",
      days: 3,
    });
  });
});

/** Puts the Time off with `id` in `state`, as an Approver's decision would. */
const decided = (id: string, state: TimeOffState) =>
  owner.updateTable("timeOff").set({ state }).where("id", "=", id).execute();

describe("a Worker changing their Time off's dates", () => {
  it("moves a Requested request, which stays Requested, and rewrites its counted days", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2027-01-11", "2027-01-13"),
    );
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, sanneUser, publisher);

    const result = await data.changeOwnTimeOff(
      {
        ...timeOff(sanne.id, annual.id, "2027-01-18", "2027-01-19"),
        id: requested.id,
      },
      today,
    );

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        state: "requested",
        firstDay: "2027-01-18",
        lastDay: "2027-01-19",
        days: 2,
      }),
    });
    expect(await daysOf(requested.id)).toEqual([
      { date: "2027-01-18", amount: "1.0" },
      { date: "2027-01-19", amount: "1.0" },
    ]);
  });

  it("adds an Edited Change and announces Time off changed whose before holds the old dates", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2027-01-25", "2027-01-27"),
    );
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, sanneUser, publisher);

    await data.changeOwnTimeOff(
      {
        ...timeOff(sanne.id, annual.id, "2027-01-25", "2027-01-26"),
        id: requested.id,
      },
      today,
    );

    const { changes } = await readHistory(db, {
      record: "time-off",
      id: requested.id,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: sanneUser,
      before: { lastDay: "2027-01-27", days: 3 },
      after: { lastDay: "2027-01-26", days: 2 },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          typeName: "Annual leave",
          before: { lastDay: "2027-01-27", days: 3 },
          timeOff: expect.objectContaining({
            lastDay: "2027-01-26",
            days: 2,
            version: 2,
          }),
        }),
      }),
    ]);
  });

  it("gives back days still to come of begun Approved Leave", async () => {
    const begun = await added(
      timeOff(other.id, annual.id, "2026-06-15", "2026-06-19"),
    );
    await decided(begun.id, "approved");

    const result = await data.changeOwnTimeOff(
      {
        ...timeOff(other.id, annual.id, "2026-06-15", "2026-06-16"),
        id: begun.id,
      },
      "2026-06-16",
    );

    expect(result).toMatchObject({
      ok: true,
      value: { state: "approved", lastDay: "2026-06-16", days: 2 },
    });
  });

  it("refuses moving the days of Approved Leave, or giving back days gone", async () => {
    const approved = await added(
      timeOff(other.id, annual.id, "2026-06-22", "2026-06-26"),
    );
    await decided(approved.id, "approved");

    expect(
      await data.changeOwnTimeOff(
        {
          ...timeOff(other.id, annual.id, "2026-06-22", "2026-06-29"),
          id: approved.id,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "notGivingBack" });
    expect(
      await data.changeOwnTimeOff(
        {
          ...timeOff(other.id, annual.id, "2026-06-22", "2026-06-23"),
          id: approved.id,
        },
        "2026-06-25",
      ),
    ).toEqual({ ok: false, failure: "notGivingBack" });
  });

  it("refuses a Requested request moved before what they could ask fresh", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2027-02-01", "2027-02-02"),
    );

    expect(
      await data.changeOwnTimeOff(
        {
          ...timeOff(sanne.id, annual.id, "2026-06-12", "2026-06-12"),
          id: requested.id,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "tooFarBack", earliest: today });
  });

  it("refuses dates overlapping their other Standing Time off, but not its own", async () => {
    const first = await added(
      timeOff(sanne.id, annual.id, "2027-02-08", "2027-02-10"),
    );
    const second = await added(
      timeOff(sanne.id, annual.id, "2027-02-11", "2027-02-12"),
    );

    expect(
      await data.changeOwnTimeOff(
        {
          ...timeOff(sanne.id, annual.id, "2027-02-09", "2027-02-12"),
          id: second.id,
        },
        today,
      ),
    ).toMatchObject({
      ok: false,
      failure: "overlaps",
      other: { id: first.id },
    });
    expect(
      (
        await data.changeOwnTimeOff(
          {
            ...timeOff(sanne.id, annual.id, "2027-02-08", "2027-02-11"),
            id: first.id,
          },
          today,
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await data.changeOwnTimeOff(
          {
            ...timeOff(sanne.id, annual.id, "2027-02-08", "2027-02-09"),
            id: first.id,
          },
          today,
        )
      ).ok,
    ).toBe(true);
  });

  it("refuses a change to Declined Time off, and Time off of someone else's", async () => {
    const declined = await added(
      timeOff(sanne.id, annual.id, "2027-02-15", "2027-02-16"),
    );
    await decided(declined.id, "declined");

    expect(
      await data.changeOwnTimeOff(
        {
          ...timeOff(sanne.id, annual.id, "2027-02-15", "2027-02-15"),
          id: declined.id,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect(
      await data.changeOwnTimeOff(
        {
          ...timeOff(other.id, annual.id, "2027-02-15", "2027-02-15"),
          id: declined.id,
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("a Worker cancelling their Time off", () => {
  it("withdraws a Requested request, keeping its counted days frozen, and announces its old state", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2027-03-01", "2027-03-02"),
    );
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, sanneUser, publisher);

    const result = await data.cancelOwnTimeOff(
      { id: requested.id, workerId: sanne.id },
      today,
    );

    expect(result).toMatchObject({
      ok: true,
      value: { state: "cancelled", days: 2 },
    });
    expect(await daysOf(requested.id)).toHaveLength(2);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          before: { state: "requested" },
          typeName: "Annual leave",
          timeOff: expect.objectContaining({ state: "cancelled" }),
        }),
      }),
    ]);
    // Its days are free again.
    expect(
      (await addOn(timeOff(sanne.id, annual.id, "2027-03-01", "2027-03-02")))
        .ok,
    ).toBe(true);
  });

  it("cancels Approved Leave that hasn't begun, and not once it has", async () => {
    const booked = await added(
      timeOff(another.id, annual.id, "2026-06-22", "2026-06-23"),
    );
    await decided(booked.id, "approved");
    expect(
      await data.cancelOwnTimeOff(
        { id: booked.id, workerId: another.id },
        "2026-06-22",
      ),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect(
      (
        await data.cancelOwnTimeOff(
          { id: booked.id, workerId: another.id },
          today,
        )
      ).ok,
    ).toBe(true);
  });

  it("cancels Recorded Time off only as far back as it could have been backdated", async () => {
    const recorded = await added(
      timeOff(sanne.id, sickness.id, "2026-06-10", "2026-06-10"),
    );

    expect(
      await data.cancelOwnTimeOff(
        { id: recorded.id, workerId: sanne.id },
        "2026-06-30",
      ),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect(
      (
        await data.cancelOwnTimeOff(
          { id: recorded.id, workerId: sanne.id },
          today,
        )
      ).ok,
    ).toBe(true);
  });
});

describe("an Approver deciding a request", () => {
  const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
  /** Time off's data as tom writes it, announcing to a fresh publisher. */
  const asTom = () => {
    publisher = memoryPublisher<TimeEvent>();
    return createTimeOffData(db, tom, publisher);
  };

  it("approves a Requested request, keeping its counted days, with an Edited Change and Time off changed whose before holds requested", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2028-03-06", "2028-03-07"),
    );

    const result = await decideAsShown(
      asTom(),
      {
        id: requested.id,
        workerId: sanne.id,
        decision: "approved",
      },
      today,
    );

    expect(result).toMatchObject({
      ok: true,
      value: { id: requested.id, state: "approved", days: 2 },
    });
    expect(await daysOf(requested.id)).toHaveLength(2);
    const { changes } = await readHistory(db, {
      record: "time-off",
      id: requested.id,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: tom,
      before: { state: "requested" },
      after: { state: "approved" },
    });
    expect(changes[0]?.reason).toBeUndefined();
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: {
          id: ulid,
          by: tom,
          before: { state: "requested" },
          unit: "days",
          typeName: "Annual leave",
          workerName: "Sanne Visser",
          timeOff: expect.objectContaining({
            id: requested.id,
            state: "approved",
            days: 2,
            version: 2,
          }),
        },
      }),
    ]);
  });

  it("declines with an optional reason, kept in the History's reason and the Event", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2028-03-13", "2028-03-13"),
    );

    const result = await decideAsShown(
      asTom(),
      {
        id: requested.id,
        workerId: sanne.id,
        decision: "declined",
        reason: "We're short that week",
      },
      today,
    );

    expect(result).toMatchObject({ ok: true, value: { state: "declined" } });
    const { changes } = await readHistory(db, {
      record: "time-off",
      id: requested.id,
    });
    expect(changes[0]).toMatchObject({
      before: { state: "requested" },
      after: { state: "declined" },
      reason: "We're short that week",
    });
    expect(publisher.published[0]?.detail).toMatchObject({
      before: { state: "requested" },
      reason: "We're short that week",
    });
  });

  it("decides a request once only", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2028-03-20", "2028-03-20"),
    );
    await decideAsShown(
      asTom(),
      {
        id: requested.id,
        workerId: sanne.id,
        decision: "declined",
      },
      today,
    );

    const again = await decideAsShown(
      asTom(),
      {
        id: requested.id,
        workerId: sanne.id,
        decision: "approved",
      },
      today,
    );

    expect(again).toEqual({ ok: false, failure: "notRequested" });
    expect(publisher.published).toEqual([]);
  });

  it("decides only Requested Time off", async () => {
    const recorded = await added(
      timeOff(another.id, sickness.id, "2026-06-11"),
    );

    expect(
      await decideAsShown(
        asTom(),
        {
          id: recorded.id,
          workerId: another.id,
          decision: "approved",
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "notRequested" });
  });

  it("finds nothing of someone else's, or an id that isn't one", async () => {
    const theirs = await added(
      timeOff(other.id, annual.id, "2028-03-27", "2028-03-27"),
    );

    for (const id of [theirs.id, "nope"]) {
      expect(
        await decideAsShown(
          asTom(),
          {
            id,
            workerId: sanne.id,
            decision: "approved",
          },
          today,
        ),
      ).toEqual({ ok: false, failure: "notFound" });
    }
  });
});

describe("opening a Worker's Time off", () => {
  it("gives the Worker's own Time off, in any state, with its History newest first", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2027-03-08", "2027-03-09"),
    );
    await data.cancelOwnTimeOff(
      { id: requested.id, workerId: sanne.id },
      today,
    );

    const opened = await data.ownTimeOff(sanne.id, requested.id, today);

    expect(opened?.timeOff).toMatchObject({
      id: requested.id,
      typeName: "Annual leave",
      state: "cancelled",
      days: 2,
    });
    expect(
      opened?.history.map(({ kind, after }) => [kind, after.state]),
    ).toEqual([
      ["edited", "cancelled"],
      ["added", "requested"],
    ]);
  });

  it("gives nothing for someone else's Time off, or an id that isn't one", async () => {
    const theirs = await added(
      timeOff(other.id, annual.id, "2027-03-15", "2027-03-15"),
    );

    expect(await data.ownTimeOff(sanne.id, theirs.id, today)).toBeUndefined();
    expect(await data.ownTimeOff(sanne.id, "nonsense", today)).toBeUndefined();
  });

  it("lists a Worker's Declined and Cancelled Time off touching the dates", async () => {
    const declined = await added(
      timeOff(sanne.id, annual.id, "2027-04-05", "2027-04-06"),
    );
    await decided(declined.id, "declined");
    const standing = await added(
      timeOff(sanne.id, annual.id, "2027-04-07", "2027-04-07"),
    );

    const listed = await data.declinedAndCancelled(
      sanne.id,
      "2027-04-01",
      "2027-04-30",
    );

    expect(listed.map(({ id }) => id)).toContain(declined.id);
    expect(listed.map(({ id }) => id)).not.toContain(standing.id);
  });
});

describe("Counted days for Balances", () => {
  const lotte = worker("Lotte Peeters");

  it("gives the Worker's Start date with their Effective Policy", async () => {
    expect(await data.workerPolicy(lotte.id)).toMatchObject({
      worker: { id: lotte.id, startDate: "2020-11-23" },
    });
  });

  it("lists each counted day of a Worker's Standing Time off between the dates, with its Type and state", async () => {
    const asked = await added(
      timeOff(lotte.id, annual.id, "2026-12-30", "2027-01-04"),
    );
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH00000000000000000000E1",
        workerId: lotte.id,
        typeId: annual.id,
        state: "cancelled",
        firstDay: "2026-12-29",
        lastDay: "2026-12-29",
        createdBy: alice,
        updatedBy: alice,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values({
        timeOffId: "01KH00000000000000000000E1",
        date: "2026-12-29",
        amount: "1",
        minutes: 480,
      })
      .execute();

    expect(
      await data.standingDays(lotte.id, "2026-01-01", "2026-12-31", today),
    ).toEqual([
      {
        typeId: annual.id,
        state: "requested",
        date: "2026-12-30",
        amount: 1,
        minutes: 480,
      },
      {
        typeId: annual.id,
        state: "requested",
        date: "2026-12-31",
        amount: 1,
        minutes: 480,
      },
    ]);
    expect(
      await data.standingDays(lotte.id, "2027-01-01", "2027-12-31", today),
    ).toEqual([
      {
        typeId: annual.id,
        state: "requested",
        date: "2027-01-01",
        amount: 1,
        minutes: 480,
      },
      {
        typeId: annual.id,
        state: "requested",
        date: "2027-01-04",
        amount: 1,
        minutes: 480,
      },
    ]);
    expect(asked.days).toBe(4);
  });
});

describe("Open Absence", () => {
  // Workers no other case gives Time off, in Countries Time holds no
  // Holidays for: Monday to Friday.
  const inigo = worker("Íñigo Fernández");
  const andres = worker("Andrés Paredes");
  const sione = worker("Sione Taufa");
  const aminata = worker("Aminata Diop");

  /** Open Absence of Sickness for `workerId` from `firstDay`. */
  const open = (
    workerId: string,
    firstDay: string,
    startsAfternoon = false,
  ): NewOpenAbsence => ({
    workerId,
    typeId: sickness.id,
    firstDay,
    startsAfternoon,
  });

  it("is Recorded at once, its days written up to today and null while Open", async () => {
    // Thursday 11 June, in the afternoon, to Monday 15th, today.
    const result = await data.addOpenAbsence(
      open(inigo.id, "2026-06-11", true),
      today,
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        state: "recorded",
        firstDay: "2026-06-11",
        lastDay: null,
        startsAfternoon: true,
        days: null,
        runsInto: [],
      },
    });
    const { id } = (result as { value: { id: string } }).value;
    expect(await daysOf(id)).toEqual([
      { date: "2026-06-11", amount: "0.5" },
      { date: "2026-06-12", amount: "1.0" },
      { date: "2026-06-15", amount: "1.0" },
    ]);
    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id }],
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ lastDay: null, days: null }),
      }),
    ]);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off added",
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ lastDay: null, days: null }),
        }),
      }),
    ]);
  });

  it("is refused for a Type that needs approval, or starting after today", async () => {
    expect(
      await data.addOpenAbsence(
        { ...open(andres.id, today), typeId: annual.id },
        today,
      ),
    ).toEqual({ ok: false, failure: "notOpenable" });
    expect(
      await data.addOpenAbsence(open(andres.id, "2026-06-16"), today),
    ).toEqual({ ok: false, failure: "notOpenable" });
  });

  it("is refused further back than its Type allows", async () => {
    expect(
      await data.addOpenAbsence(open(andres.id, "2026-06-05"), today),
    ).toEqual({ ok: false, failure: "tooFarBack", earliest: "2026-06-08" });
  });

  it("is refused when its first half day is held", async () => {
    const held = await added(
      timeOff(andres.id, sickness.id, "2026-06-10", "2026-06-10", {
        endsMorning: true,
      }),
    );

    expect(
      await data.addOpenAbsence(open(andres.id, "2026-06-10"), today),
    ).toMatchObject({ ok: false, failure: "overlaps", other: { id: held.id } });
    expect(
      (await data.addOpenAbsence(open(andres.id, "2026-06-10", true), today))
        .ok,
    ).toBe(true);
  });

  it("allows one Open Absence per Worker, under the lock, whoever asks at once", async () => {
    const results = await Promise.all([
      data.addOpenAbsence(open(sione.id, "2026-06-12"), today),
      data.addOpenAbsence(open(sione.id, "2026-06-15"), today),
    ]);

    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.find(({ ok }) => !ok)).toMatchObject({
      ok: false,
      failure: "alreadyOpen",
    });
  });

  it("is kept to one per Worker by the partial unique index, whoever writes", async () => {
    const row = (id: string, firstDay: string) => ({
      id,
      workerId: worker("Valentina Rodríguez").id,
      typeId: sickness.id,
      state: "recorded" as const,
      firstDay,
      lastDay: null,
      createdBy: alice,
      updatedBy: alice,
    });
    await owner
      .insertInto("timeOff")
      .values(row("01KH00000000000000000000F1", "2026-05-04"))
      .execute();

    await expect(
      owner
        .insertInto("timeOff")
        .values(row("01KH00000000000000000000F2", "2026-05-11"))
        .execute(),
    ).rejects.toThrow(/time_off_open_key/);
  });

  it("runs into Leave booked earlier, which keeps its days, and says so", async () => {
    // Leave on Wednesday 10 June and the morning of Friday 12th.
    await owner
      .insertInto("timeOff")
      .values([
        {
          id: "01KH00000000000000000000G1",
          workerId: aminata.id,
          typeId: annual.id,
          state: "approved",
          firstDay: "2026-06-10",
          lastDay: "2026-06-10",
          createdBy: alice,
          updatedBy: alice,
        },
        {
          id: "01KH00000000000000000000G2",
          workerId: aminata.id,
          typeId: annual.id,
          state: "approved",
          firstDay: "2026-06-12",
          lastDay: "2026-06-12",
          endsMorning: true,
          createdBy: alice,
          updatedBy: alice,
        },
      ])
      .execute();

    const result = await data.addOpenAbsence(
      open(aminata.id, "2026-06-09"),
      today,
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        runsInto: [
          { id: "01KH00000000000000000000G1", typeName: "Annual leave" },
          { id: "01KH00000000000000000000G2", typeName: "Annual leave" },
        ],
      },
    });
    const { id } = (result as { value: { id: string } }).value;
    expect(await daysOf(id)).toEqual([
      { date: "2026-06-09", amount: "1.0" },
      { date: "2026-06-11", amount: "1.0" },
      { date: "2026-06-12", amount: "0.5" },
      { date: "2026-06-15", amount: "1.0" },
    ]);
  });

  /** Inserts Time off with its counted days, as an earlier write left them. */
  async function written(
    row: {
      id: string;
      workerId: string;
      typeId: string;
      state: TimeOffState;
      firstDay: string;
      lastDay: string | null;
      endsMorning?: boolean;
      countedTo?: string;
    },
    days: [date: string, amount: string][],
  ) {
    await owner
      .insertInto("timeOff")
      .values({ ...row, createdBy: alice, updatedBy: alice })
      .execute();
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

  it("counts its days since its last write on read, by the calendar now, less the Leave it runs into", async () => {
    const catalina = worker("Catalina Muñoz");
    // Written through Wednesday 3 June, its last half a day as it was then.
    await written(
      {
        id: "01KH00000000000000000000H1",
        workerId: catalina.id,
        typeId: sickness.id,
        state: "recorded",
        firstDay: "2026-06-01",
        lastDay: null,
        countedTo: "2026-06-03",
      },
      [
        ["2026-06-01", "1"],
        ["2026-06-02", "1"],
        ["2026-06-03", "0.5"],
      ],
    );
    await written(
      {
        id: "01KH00000000000000000000H2",
        workerId: catalina.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-09",
        lastDay: "2026-06-10",
      },
      [
        ["2026-06-09", "1"],
        ["2026-06-10", "1"],
      ],
    );

    const sick = (date: string, amount = 1) => ({
      typeId: sickness.id,
      state: "recorded",
      date,
      amount,
      minutes: amount * 480,
    });
    const leave = (date: string) => ({
      typeId: annual.id,
      state: "approved",
      date,
      amount: 1,
      minutes: 480,
    });
    expect(
      await data.standingDays(catalina.id, "2026-06-02", "2026-06-30", today),
    ).toEqual([
      sick("2026-06-02"),
      sick("2026-06-03", 0.5),
      sick("2026-06-04"),
      sick("2026-06-05"),
      sick("2026-06-08"),
      leave("2026-06-09"),
      leave("2026-06-10"),
      sick("2026-06-11"),
      sick("2026-06-12"),
      sick("2026-06-15"),
    ]);
    expect(
      await data.ownTimeOff(catalina.id, "01KH00000000000000000000H1", today),
    ).toMatchObject({
      timeOff: { lastDay: null, days: null },
      open: {
        soFar: 8.5,
        runsInto: [{ id: "01KH00000000000000000000H2" }],
      },
    });
  });

  it("is ended by its Worker: its written days kept, the rest counted, with its Change and Event", async () => {
    const sefo = worker("Sefo Tuilagi");
    // Reported on Wednesday 10 June, so written through that day.
    const result = await data.addOpenAbsence(
      open(sefo.id, "2026-06-09"),
      "2026-06-10",
    );
    const { id } = (result as { value: { id: string } }).value;
    // As the calendar counted it then, unlike now.
    await owner
      .updateTable("timeOffDays")
      .set({ amount: "0.5" })
      .where("timeOffId", "=", id)
      .where("date", "=", "2026-06-10")
      .execute();
    publisher = memoryPublisher<TimeEvent>();
    data = createTimeOffData(db, sanneUser, publisher);

    const ended = await data.endOpenAbsence(
      { id, workerId: sefo.id, lastDay: "2026-06-12", endsMorning: true },
      today,
    );

    expect(ended).toMatchObject({
      ok: true,
      value: { lastDay: "2026-06-12", endsMorning: true, days: 3 },
    });
    expect(await daysOf(id)).toEqual([
      { date: "2026-06-09", amount: "1.0" },
      { date: "2026-06-10", amount: "0.5" },
      { date: "2026-06-11", amount: "1.0" },
      { date: "2026-06-12", amount: "0.5" },
    ]);
    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id }],
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      before: { lastDay: null, endsMorning: false, days: null },
      after: { lastDay: "2026-06-12", endsMorning: true, days: 3 },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ lastDay: "2026-06-12", days: 3 }),
          before: expect.objectContaining({ lastDay: null, days: null }),
        }),
      }),
    ]);
    // Ended, it's no longer Open: another may be reported.
    expect((await data.addOpenAbsence(open(sefo.id, today), today)).ok).toBe(
      true,
    );
  });

  it("can't be ended inside or past Leave it runs into, but can before it", async () => {
    const grace = worker("Grace Nakato");
    await written(
      {
        id: "01KH00000000000000000000J1",
        workerId: grace.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-17",
        lastDay: "2026-06-19",
      },
      [
        ["2026-06-17", "1"],
        ["2026-06-18", "1"],
        ["2026-06-19", "1"],
      ],
    );
    const result = await data.addOpenAbsence(
      open(grace.id, "2026-06-10"),
      today,
    );
    const { id } = (result as { value: { id: string } }).value;
    const end = (lastDay: string) =>
      data.endOpenAbsence(
        { id, workerId: grace.id, lastDay, endsMorning: false },
        today,
      );

    for (const lastDay of ["2026-06-17", "2026-06-24"]) {
      expect(await end(lastDay)).toMatchObject({
        ok: false,
        failure: "overlaps",
        other: { id: "01KH00000000000000000000J1" },
      });
    }
    expect(await end("2026-06-16")).toMatchObject({
      ok: true,
      value: { days: 5 },
    });
  });

  it("is refused a last day before its first, or for Time off that isn't Open or isn't theirs", async () => {
    const youssef = worker("Youssef Mansour");
    const result = await data.addOpenAbsence(
      open(youssef.id, "2026-06-12"),
      today,
    );
    const { id } = (result as { value: { id: string } }).value;
    const closed = await added(
      timeOff(youssef.id, sickness.id, "2026-06-10", "2026-06-10"),
    );
    const end = (input: { id: string; workerId: string }, lastDay: string) =>
      data.endOpenAbsence({ ...input, lastDay, endsMorning: false }, today);

    expect(await end({ id, workerId: youssef.id }, "2026-06-11")).toEqual({
      ok: false,
      failure: "notASpan",
    });
    expect(
      await end({ id: closed.id, workerId: youssef.id }, "2026-06-11"),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect(await end({ id, workerId: sanne.id }, "2026-06-12")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("the Start date and the Leaving date", () => {
  // Workers no other case gives Time off, in Countries Time holds no
  // Holidays for: Monday to Friday.
  const paolo = worker("Paolo Reyes");
  const bikash = worker("Bikash Shrestha");
  const rosa = worker("Rosa Tzul");
  const robert = worker("Robert Fugui");
  const juliana = worker("Juliana Ospina");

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

  const open = (workerId: string, firstDay: string): NewOpenAbsence => ({
    workerId,
    typeId: sickness.id,
    firstDay,
    startsAfternoon: false,
  });

  it("gives the Worker's Leaving date with their Effective Policy", async () => {
    await employed(paolo.id, { leavingDate: "2026-06-30" });

    expect(await data.workerPolicy(paolo.id)).toMatchObject({
      worker: { id: paolo.id, leavingDate: "2026-06-30" },
    });
  });

  it("refuses new Time off with any day after the Leaving date, for Leave and Absence alike", async () => {
    await employed(paolo.id, { leavingDate: "2026-06-30" });

    for (const typeId of [annual.id, sickness.id]) {
      expect(
        await addOn(timeOff(paolo.id, typeId, "2026-06-29", "2026-07-01")),
      ).toEqual({
        ok: false,
        failure: "afterLeavingDate",
        leavingDate: "2026-06-30",
      });
    }
    expect(
      (await addOn(timeOff(paolo.id, annual.id, "2026-06-29", "2026-06-30")))
        .ok,
    ).toBe(true);
  });

  it("refuses new Time off with any day before the Start date, and Open Absence from before it or after the Leaving date", async () => {
    await employed(bikash.id, { startDate: "2026-06-12" });
    await employed(robert.id, { leavingDate: "2026-06-12" });

    expect(
      await addOn(timeOff(bikash.id, sickness.id, "2026-06-11", "2026-06-12")),
    ).toEqual({
      ok: false,
      failure: "beforeStartDate",
      startDate: "2026-06-12",
    });
    expect(
      await data.addOpenAbsence(open(bikash.id, "2026-06-11"), today),
    ).toEqual({
      ok: false,
      failure: "beforeStartDate",
      startDate: "2026-06-12",
    });
    expect(await data.addOpenAbsence(open(robert.id, today), today)).toEqual({
      ok: false,
      failure: "afterLeavingDate",
      leavingDate: "2026-06-12",
    });
  });

  it("keeps Time off standing past a Leaving date set since, counting it, but refuses a change that newly covers days past it", async () => {
    const booked = await added(
      timeOff(juliana.id, annual.id, "2026-06-22", "2026-06-24"),
    );
    await employed(juliana.id, { leavingDate: "2026-06-22" });

    expect(
      await data.standingDays(juliana.id, "2026-06-01", "2026-06-30", today),
    ).toHaveLength(3);
    const change = (firstDay: string, lastDay: string) =>
      data.changeOwnTimeOff(
        {
          id: booked.id,
          workerId: juliana.id,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
        },
        today,
      );
    expect(await change("2026-06-22", "2026-06-25")).toEqual({
      ok: false,
      failure: "afterLeavingDate",
      leavingDate: "2026-06-22",
    });
    expect(await change("2026-06-23", "2026-06-24")).toMatchObject({
      ok: true,
      value: { days: 2 },
    });
  });

  it("counts Open Absence through the Leaving date and no further, and ends it past that only as far as today", async () => {
    // Leaving on Thursday 11 June, off sick from Wednesday 10th.
    await employed(rosa.id, { leavingDate: "2026-06-11" });
    const result = await data.addOpenAbsence(
      open(rosa.id, "2026-06-10"),
      today,
    );
    const { id } = (result as { value: { id: string } }).value;

    expect(await daysOf(id)).toEqual([
      { date: "2026-06-10", amount: "1.0" },
      { date: "2026-06-11", amount: "1.0" },
    ]);
    expect(
      await data.standingDays(
        rosa.id,
        "2026-06-01",
        "2026-06-30",
        "2026-06-19",
      ),
    ).toHaveLength(2);
    expect(await data.ownTimeOff(rosa.id, id, "2026-06-19")).toMatchObject({
      open: { soFar: 2 },
    });
    const end = (lastDay: string) =>
      data.endOpenAbsence(
        { id, workerId: rosa.id, lastDay, endsMorning: false },
        today,
      );
    expect(await end("2026-06-16")).toEqual({
      ok: false,
      failure: "afterLeavingDate",
      leavingDate: "2026-06-11",
    });
    expect(await end("2026-06-12")).toMatchObject({
      ok: true,
      value: { lastDay: "2026-06-12", days: 2 },
    });
    expect(await daysOf(id)).toHaveLength(2);
  });
});

describe("who's off among Workers", () => {
  const hector = worker("Héctor Cifuentes");
  const thandiwe = worker("Thandiwe Nkosi");
  const anna = worker("Anna Molisa");
  const among = [hector.id, thandiwe.id, anna.id];

  it("gives each day Standing Time off counts between the dates, by Worker, with its Type, state and half", async () => {
    // Wednesday 1 July to the morning of Thursday 2 July.
    const leave = await added(
      timeOff(hector.id, annual.id, "2026-07-01", "2026-07-02", {
        endsMorning: true,
      }),
    );
    const sick = await added(
      timeOff(thandiwe.id, sickness.id, "2026-06-30", "2026-07-01", {
        startsAfternoon: true,
      }),
    );
    // Declined Time off is nobody off.
    const declined = await added(
      timeOff(anna.id, annual.id, "2026-07-01", "2026-07-01"),
    );
    await owner
      .updateTable("timeOff")
      .set({ state: "declined" })
      .where("id", "=", declined.id)
      .execute();

    expect(
      await data.offAmong(among, "2026-07-01", "2026-07-03", today),
    ).toEqual([
      {
        date: "2026-07-01",
        workerId: hector.id,
        workerName: hector.name,
        timeOffId: leave.id,
        typeId: annual.id,
        typeName: "Annual leave",
        state: "requested",
        half: null,
      },
      {
        date: "2026-07-01",
        workerId: thandiwe.id,
        workerName: thandiwe.name,
        timeOffId: sick.id,
        typeId: sickness.id,
        typeName: "Sickness",
        state: "recorded",
        half: null,
      },
      {
        date: "2026-07-02",
        workerId: hector.id,
        workerName: hector.name,
        timeOffId: leave.id,
        typeId: annual.id,
        typeName: "Annual leave",
        state: "requested",
        half: "morning",
      },
    ]);
    expect(
      (await data.offAmong(among, "2026-06-30", "2026-06-30", today)).map(
        ({ workerId, half }) => [workerId, half],
      ),
    ).toEqual([[thandiwe.id, "afternoon"]]);
  });

  it("leaves out Workers not among those given, and Archived Workers, but not for an Administrator's every Worker", async () => {
    await added(timeOff(anna.id, annual.id, "2026-07-06", "2026-07-06"));

    expect(
      await data.offAmong([hector.id], "2026-07-06", "2026-07-06", today),
    ).toEqual([]);
    expect(
      (await data.offAmong("all", "2026-07-06", "2026-07-06", today)).map(
        ({ workerId }) => workerId,
      ),
    ).toContain(anna.id);

    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", anna.id)
      .execute();
    try {
      expect(
        (await data.offAmong("all", "2026-07-06", "2026-07-06", today)).map(
          ({ workerId }) => workerId,
        ),
      ).not.toContain(anna.id);
    } finally {
      await owner
        .updateTable("workerCopies")
        .set({ archived: false })
        .where("id", "=", anna.id)
        .execute();
    }
  });

  it("counts an Open Absence's Working days to today, beyond the days it has written", async () => {
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH00000000000000000000K1",
        workerId: hector.id,
        typeId: sickness.id,
        state: "recorded",
        // Thursday 11 June, written up to Friday 12 June.
        firstDay: "2026-06-11",
        lastDay: null,
        createdBy: alice,
        updatedBy: alice,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values(
        ["2026-06-11", "2026-06-12"].map((date) => ({
          timeOffId: "01KH00000000000000000000K1",
          date,
          amount: "1",
          minutes: 480,
        })),
      )
      .execute();

    const off = await data.offAmong(
      [hector.id],
      "2026-06-12",
      "2026-06-19",
      "2026-06-16",
    );

    // The weekend passed over, and nothing after today.
    expect(off.map(({ date, half }) => [date, half])).toEqual([
      ["2026-06-12", null],
      ["2026-06-15", null],
      ["2026-06-16", null],
    ]);
    expect(off[0]).toMatchObject({
      timeOffId: "01KH00000000000000000000K1",
      typeName: "Sickness",
      state: "recorded",
    });
  });
});

describe("the minutes each counted day holds", () => {
  /** The counted days of the Time off with `id`, with both figures. */
  const figuresOf = (id: string) =>
    db
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute();

  it("gives each whole Working day its length, 8h with no Working pattern", async () => {
    const hannah = worker("Hannah Price");
    // Monday 3 to Wednesday 5 August.
    const { id } = await added(
      timeOff(hannah.id, annual.id, "2026-08-03", "2026-08-05"),
    );

    expect(await figuresOf(id)).toEqual([
      { date: "2026-08-03", amount: "1.0", minutes: 480 },
      { date: "2026-08-04", amount: "1.0", minutes: 480 },
      { date: "2026-08-05", amount: "1.0", minutes: 480 },
    ]);
  });

  it("gives a Half day half the day's length", async () => {
    const hannah = worker("Hannah Price");
    // Monday 10 in the afternoon to Tuesday 11 August in the morning.
    const { id } = await added(
      timeOff(hannah.id, annual.id, "2026-08-10", "2026-08-11", {
        startsAfternoon: true,
        endsMorning: true,
      }),
    );

    expect(await figuresOf(id)).toEqual([
      { date: "2026-08-10", amount: "0.5", minutes: 240 },
      { date: "2026-08-11", amount: "0.5", minutes: 240 },
    ]);
  });

  it("rewrites both figures when Time off's dates change", async () => {
    const hannah = worker("Hannah Price");
    const { id } = await added(
      timeOff(hannah.id, annual.id, "2026-08-17", "2026-08-17"),
    );

    const changed = await data.changeOwnTimeOff(
      {
        ...timeOff(hannah.id, annual.id, "2026-08-17", "2026-08-18", {
          endsMorning: true,
        }),
        id,
      },
      today,
    );

    expect(changed.ok).toBe(true);
    expect(await figuresOf(id)).toEqual([
      { date: "2026-08-17", amount: "1.0", minutes: 480 },
      { date: "2026-08-18", amount: "0.5", minutes: 240 },
    ]);
  });

  it("counts Open Absence's minutes the same way as it grows, and when it ends", async () => {
    const emily = worker("Emily Carter");
    // Reported on Thursday 11 June, from that afternoon.
    const result = await data.addOpenAbsence(
      {
        workerId: emily.id,
        typeId: sickness.id,
        firstDay: "2026-06-11",
        startsAfternoon: true,
      },
      "2026-06-11",
    );
    const { id } = (result as { value: { id: string } }).value;

    const ended = await data.endOpenAbsence(
      { id, workerId: emily.id, lastDay: "2026-06-15", endsMorning: true },
      today,
    );

    expect(ended.ok).toBe(true);
    expect(await figuresOf(id)).toEqual([
      { date: "2026-06-11", amount: "0.5", minutes: 240 },
      { date: "2026-06-12", amount: "1.0", minutes: 480 },
      { date: "2026-06-15", amount: "0.5", minutes: 240 },
    ]);
  });

  /** The `timeOff` of each Time off Event published, its days and minutes. */
  const announcedFigures = () =>
    publisher.published.flatMap((event) =>
      "timeOff" in event.detail
        ? [
            {
              detailType: event.detailType,
              days: event.detail.timeOff.days,
              minutes: event.detail.timeOff.minutes,
            },
          ]
        : [],
    );

  it("announces Time off added with the sum of its counted days' minutes", async () => {
    const hannah = worker("Hannah Price");
    // Monday 24 in the afternoon to Wednesday 26 August in the morning.
    await added(
      timeOff(hannah.id, annual.id, "2026-08-24", "2026-08-26", {
        startsAfternoon: true,
        endsMorning: true,
      }),
    );

    expect(announcedFigures()).toEqual([
      { detailType: "Time off added", days: 2, minutes: 960 },
    ]);
  });

  it("announces Time off changed with its minutes as they now are", async () => {
    const hannah = worker("Hannah Price");
    const { id } = await added(
      timeOff(hannah.id, annual.id, "2026-09-07", "2026-09-07"),
    );

    await data.changeOwnTimeOff(
      {
        ...timeOff(hannah.id, annual.id, "2026-09-07", "2026-09-08", {
          endsMorning: true,
        }),
        id,
      },
      today,
    );

    expect(announcedFigures()).toEqual([
      { detailType: "Time off added", days: 1, minutes: 480 },
      { detailType: "Time off changed", days: 1.5, minutes: 720 },
    ]);
  });

  it("announces Open Absence with no minutes, then its minutes once it ends", async () => {
    const emily = worker("Emily Carter");
    // Reported on Thursday 18 June, from that afternoon.
    const result = await data.addOpenAbsence(
      {
        workerId: emily.id,
        typeId: sickness.id,
        firstDay: "2026-06-18",
        startsAfternoon: true,
      },
      "2026-06-18",
    );
    const { id } = (result as { value: { id: string } }).value;

    await data.endOpenAbsence(
      { id, workerId: emily.id, lastDay: "2026-06-22", endsMorning: true },
      "2026-06-22",
    );

    expect(announcedFigures()).toEqual([
      { detailType: "Time off added", days: null, minutes: null },
      { detailType: "Time off changed", days: 2, minutes: 960 },
    ]);
  });
});
