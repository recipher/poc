// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { TypeSettings } from "../lib/policies.ts";
import type { TimeOffState } from "../lib/time-off.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData, type NewTimeOff } from "./time-off.server.ts";

// A Worker requests Leave and reports Absence (#684): each write, each
// refusal, the exclusion constraint, History and the outbox. Every case
// takes its own Worker or weeks, so none clashes with another's.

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
// Workers no other case gives Time off.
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

/** Adds a Type, offered in the Default as `settings`. */
async function offered(
  name: string,
  family: "leave" | "absence",
  settings: TypeSettings,
) {
  const added = await policies.addType({ name, family });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings);
  return added.value;
}

let annual: { id: string };
let sickness: { id: string };
let unoffered: { id: string };

beforeAll(async () => {
  annual = await offered("Annual leave", "leave", {
    approval: true,
    backdating: "none",
    allowance: 25,
  });
  sickness = await offered("Sickness", "absence", {
    approval: false,
    backdating: 7,
    allowance: null,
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

describe("opening a Worker's Time off", () => {
  it("gives the Worker's own Time off, in any state, with its History newest first", async () => {
    const requested = await added(
      timeOff(sanne.id, annual.id, "2027-03-08", "2027-03-09"),
    );
    await data.cancelOwnTimeOff(
      { id: requested.id, workerId: sanne.id },
      today,
    );

    const opened = await data.ownTimeOff(sanne.id, requested.id);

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

    expect(await data.ownTimeOff(sanne.id, theirs.id)).toBeUndefined();
    expect(await data.ownTimeOff(sanne.id, "nonsense")).toBeUndefined();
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
      })
      .execute();

    expect(
      await data.standingDays(lotte.id, "2026-01-01", "2026-12-31"),
    ).toEqual([
      { typeId: annual.id, state: "requested", date: "2026-12-30", amount: 1 },
      { typeId: annual.id, state: "requested", date: "2026-12-31", amount: 1 },
    ]);
    expect(
      await data.standingDays(lotte.id, "2027-01-01", "2027-12-31"),
    ).toEqual([
      { typeId: annual.id, state: "requested", date: "2027-01-01", amount: 1 },
      { typeId: annual.id, state: "requested", date: "2027-01-04", amount: 1 },
    ]);
    expect(asked.days).toBe(4);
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
        id: "01KH00000000000000000000F1",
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
          timeOffId: "01KH00000000000000000000F1",
          date,
          amount: "1",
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
      timeOffId: "01KH00000000000000000000F1",
      typeName: "Sickness",
      state: "recorded",
    });
  });
});
