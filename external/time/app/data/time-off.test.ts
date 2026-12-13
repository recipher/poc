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
