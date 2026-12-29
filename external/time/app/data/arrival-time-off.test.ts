// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  type ArrivalSetting,
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { recount } from "./recount.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Leave for an Arrival (ADRs 0083, 0084): asked for against an Arrival,
// made in the same write if it's new, counted in weeks of calendar days
// or in Working days, within the Window its fixed setting gives it, and
// never moving a Balance or a Recount. Each case takes its own Worker.

const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const priya = { id: "auth0|priya", name: "Priya", email: "priya@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);

const policies = createPoliciesData(db, alice, memoryPublisher());
let publisher = memoryPublisher<TimeEvent>();
/** Each case's Worker, writing as themself. */
const asWorker = (name: string) =>
  createTimeOffData(
    db,
    { id: `auth0|${name}`, name, email: `${name}@example.com` },
    publisher,
  );

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});

// Workers on no Account in no Country Policy, each its own case's.
const unused = seededWorkers.filter(
  ({ name, leavingDate, startDate }) =>
    !["Sanne Visser", "Kenji Watanabe"].includes(name) &&
    leavingDate === null &&
    startDate < "2026-01-01",
);
let next = 0;
const aWorker = () => unused[(next += 1) + 10]!;

const maternitySetting: ArrivalSetting = {
  unit: "weeks",
  allowance: 52,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
  mostBlocks: 1,
};
const perArrival = (setting: ArrivalSetting): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "arrival", ...setting },
});

let defaultPolicy: string;
let annual: { id: string };
let maternity: { id: string };
let parental: { id: string };

/** Adds a Type, offered in the Default as `settings`. */
async function offered(name: string, settings: TypeSettings) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  await policies.setPolicyType(
    defaultPolicy,
    added.value.id,
    settings,
    setUpDay,
  );
  return added.value;
}

beforeAll(async () => {
  defaultPolicy = (await policies.defaultPolicy()).id;
  annual = await offered("Annual leave", {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  maternity = await offered("Maternity leave", perArrival(maternitySetting));
  parental = await offered(
    "Shared parental leave",
    perArrival({
      unit: "days",
      allowance: 10,
      allowanceForSeveral: 15,
      window: { opensWeeksBefore: 0, closes: { count: 18, unit: "months" } },
      mostBlocks: null,
    }),
  );
});

const today = "2026-12-15";
const birth = {
  kind: "birth" as const,
  children: 1,
  expectedDate: "2027-03-10",
};

const ask = (
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
  arrival: Pick<NewTimeOff, "arrivalId" | "newArrival">,
  halves: Partial<Pick<NewTimeOff, "startsAfternoon" | "endsMorning">> = {},
): NewTimeOff => ({
  workerId,
  typeId,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...arrival,
  ...halves,
});

const daysOf = (id: string) =>
  db
    .selectFrom("timeOffDays")
    .select(["date", "amount"])
    .where("timeOffId", "=", id)
    .orderBy("date")
    .execute();

/** Adds Time off, failing the case if it's refused. */
async function added(
  data: ReturnType<typeof asWorker>,
  input: NewTimeOff,
  on = today,
) {
  const result = await data.addTimeOff(input, on);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

describe("asking for leave for a new Arrival", () => {
  it("makes the Arrival in the same write, with its own Change, and counts every calendar day in weeks", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    // Monday 8 February to Friday 19 February 2027: 1 week 5 days.
    const leave = await added(
      data,
      ask(robin.id, maternity.id, "2027-02-08", "2027-02-19", {
        newArrival: birth,
      }),
    );

    expect(leave).toMatchObject({
      state: "requested",
      days: 12,
      unit: "weeks",
      arrivalId: ulid,
    });
    expect(await daysOf(leave.id)).toHaveLength(12);
    expect(await data.arrivals(robin.id, today)).toEqual([
      expect.objectContaining({
        id: leave.arrivalId,
        workerId: robin.id,
        ...birth,
        actualDate: null,
        shown: true,
        types: [
          {
            typeId: maternity.id,
            setting: maternitySetting,
            counted: 12,
            taken: 0,
            booked: 0,
            awaiting: 12,
            standing: [
              {
                firstDay: "2027-02-08",
                lastDay: "2027-02-19",
                startsAfternoon: false,
                endsMorning: false,
              },
            ],
            adjustments: [],
          },
        ],
      }),
    ]);
    const arrivalHistory = await readHistory(db, {
      record: "arrival",
      id: leave.arrivalId!,
    });
    expect(arrivalHistory.changes).toEqual([
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ ...birth, actualDate: null }),
      }),
    ]);
    const timeOffHistory = await readHistory(db, {
      record: "time-off",
      id: leave.id,
    });
    expect(timeOffHistory.changes[0]!.after).toMatchObject({
      arrivalId: leave.arrivalId,
      unit: "weeks",
      days: 12,
    });
  });

  it("carries the unit on its Event, and nothing of the Arrival", async () => {
    const robin = aWorker();
    const leave = await added(
      asWorker("robin"),
      ask(robin.id, maternity.id, "2027-02-08", "2027-02-19", {
        newArrival: birth,
      }),
    );

    expect(publisher.published).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({ unit: "weeks" }),
      }),
    ]);
    const sent = JSON.stringify(publisher.published);
    expect(sent).not.toContain(leave.arrivalId);
    expect(sent).not.toContain("2027-03-10");
    expect(sent).not.toContain("birth");
  });

  it("makes no Arrival when the Time off is refused", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    await added(
      data,
      ask(robin.id, annual.id, "2027-02-08", "2027-02-08", {}),
      "2027-02-01",
    );

    expect(
      await data.addTimeOff(
        ask(robin.id, maternity.id, "2027-02-08", "2027-02-19", {
          newArrival: birth,
        }),
        today,
      ),
    ).toMatchObject({ ok: false, failure: "overlaps" });
    expect(await data.arrivals(robin.id, today)).toEqual([]);
  });

  it("allows leave in weeks over only a weekend, and refuses Half days in it", async () => {
    const robin = aWorker();
    const data = asWorker("robin");

    expect(
      await data.addTimeOff(
        ask(
          robin.id,
          maternity.id,
          "2027-02-12",
          "2027-02-14",
          { newArrival: birth },
          { endsMorning: true },
        ),
        today,
      ),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    const weekend = await added(
      data,
      ask(robin.id, maternity.id, "2027-02-13", "2027-02-14", {
        newArrival: birth,
      }),
    );
    expect(weekend.days).toBe(2);
  });

  it("counts Working days, Half days included, for a Type counted per Arrival in days", async () => {
    const robin = aWorker();
    // Monday 15 to Sunday 21 March 2027, ending at midday on the Friday.
    const leave = await added(
      asWorker("robin"),
      ask(
        robin.id,
        parental.id,
        "2027-03-15",
        "2027-03-19",
        { newArrival: birth },
        { endsMorning: true },
      ),
    );

    expect(leave).toMatchObject({ days: 4.5, unit: "days" });
  });
});

describe("the Window", () => {
  it("refuses days outside it, saying its dates, from the expected date", async () => {
    const robin = aWorker();

    // 11 weeks before 10 March 2027 is 23 December 2026.
    expect(
      await asWorker("robin").addTimeOff(
        ask(robin.id, maternity.id, "2026-12-21", "2027-01-08", {
          newArrival: birth,
        }),
        today,
      ),
    ).toEqual({
      ok: false,
      failure: "outsideWindow",
      window: { first: "2026-12-23", last: "2028-03-09" },
      early: true,
      late: false,
    });
  });

  it("lets days gone inside it be asked for", async () => {
    const robin = aWorker();
    const leave = await added(
      asWorker("robin"),
      ask(robin.id, maternity.id, "2027-03-01", "2027-03-28", {
        newArrival: birth,
      }),
      "2027-04-20",
    );

    expect(leave).toMatchObject({ state: "requested", days: 28 });
  });

  it("refuses newly covered days outside it when the dates change, keeping those already covered", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const leave = await added(
      data,
      ask(robin.id, maternity.id, "2027-01-04", "2027-01-17", {
        newArrival: birth,
      }),
    );

    expect(
      await data.changeOwnTimeOff(
        {
          id: leave.id,
          workerId: robin.id,
          firstDay: "2026-12-21",
          lastDay: "2027-01-17",
          startsAfternoon: false,
          endsMorning: false,
        },
        today,
      ),
    ).toMatchObject({ ok: false, failure: "outsideWindow" });
    const changed = await data.changeOwnTimeOff(
      {
        id: leave.id,
        workerId: robin.id,
        firstDay: "2027-01-04",
        lastDay: "2027-01-24",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(changed).toMatchObject({
      ok: true,
      value: { days: 21, unit: "weeks", arrivalId: leave.arrivalId },
    });
    expect(await daysOf(leave.id)).toHaveLength(21);
  });
});

describe("the setting an Arrival fixes", () => {
  it("is fixed at a Type's first Time off against it, and no later Policy edit or Decline reaches it", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const adoption = await offered(
      "Adoption leave",
      perArrival({ ...maternitySetting, allowance: 26 }),
    );
    const first = await added(
      data,
      ask(robin.id, adoption.id, "2027-03-08", "2027-03-14", {
        newArrival: { ...birth, kind: "placement" },
      }),
    );
    await createTimeOffData(db, priya, publisher).decideTimeOff(
      {
        id: first.id,
        workerId: robin.id,
        decision: "declined",
      },
      today,
    );
    await policies.setPolicyType(
      defaultPolicy,
      adoption.id,
      perArrival({
        unit: "days",
        allowance: 10,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 0, closes: { count: 4, unit: "weeks" } },
        mostBlocks: null,
      }),
      setUpDay,
    );

    // Still in weeks, and still allowed 11 weeks before the date.
    const second = await added(
      data,
      ask(robin.id, adoption.id, "2027-01-04", "2027-01-10", {
        arrivalId: first.arrivalId!,
      }),
    );
    expect(second).toMatchObject({ days: 7, unit: "weeks" });
    const [arrival] = await data.arrivals(robin.id, today);
    expect(arrival!.types).toEqual([
      expect.objectContaining({
        typeId: adoption.id,
        setting: { ...maternitySetting, allowance: 26 },
      }),
    ]);
  });

  it("is fixed for each Type on its own, so a second Type joins the same Arrival", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const first = await added(
      data,
      ask(robin.id, maternity.id, "2027-02-08", "2027-02-14", {
        newArrival: birth,
      }),
    );
    await added(
      data,
      ask(robin.id, parental.id, "2027-06-07", "2027-06-11", {
        arrivalId: first.arrivalId!,
      }),
    );

    const arrivals = await data.arrivals(robin.id, today);
    expect(arrivals).toHaveLength(1);
    expect(arrivals[0]!.types.map(({ typeId }) => typeId).sort()).toEqual(
      [maternity.id, parental.id].sort(),
    );
  });
});

describe("refusing an Arrival", () => {
  it("refuses a per-Arrival Type without one", async () => {
    const robin = aWorker();
    expect(
      await asWorker("robin").addTimeOff(
        ask(robin.id, maternity.id, "2027-02-08", "2027-02-14", {}),
        today,
      ),
    ).toEqual({ ok: false, failure: "arrivalNeeded" });
  });

  it("refuses another Worker's Arrival, or one for a Type that doesn't count per Arrival", async () => {
    const robin = aWorker();
    const sam = aWorker();
    const theirs = await added(
      asWorker("sam"),
      ask(sam.id, maternity.id, "2027-02-08", "2027-02-14", {
        newArrival: birth,
      }),
    );

    expect(
      await asWorker("robin").addTimeOff(
        ask(robin.id, maternity.id, "2027-02-08", "2027-02-14", {
          arrivalId: theirs.arrivalId!,
        }),
        today,
      ),
    ).toEqual({ ok: false, failure: "arrivalNotFound" });
    expect(
      await asWorker("sam").addTimeOff(
        ask(sam.id, annual.id, "2027-05-03", "2027-05-04", {
          arrivalId: theirs.arrivalId!,
        }),
        today,
      ),
    ).toEqual({ ok: false, failure: "notPerArrival" });
  });
});

describe("the two units kept apart", () => {
  it("moves no Balance with leave for an Arrival", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    await added(
      data,
      ask(robin.id, maternity.id, "2027-02-08", "2027-02-19", {
        newArrival: birth,
      }),
    );
    await added(
      data,
      ask(robin.id, parental.id, "2027-03-15", "2027-03-19", {
        newArrival: birth,
      }),
    );

    expect(
      await data.standingDays(robin.id, "2027-01-01", "2027-12-31", today),
    ).toEqual([]);
  });

  it("leaves leave in weeks out of a Recount", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const leave = await added(
      data,
      ask(robin.id, maternity.id, "2027-02-08", "2027-02-21", {
        newArrival: birth,
      }),
    );

    const announced = await db
      .transaction()
      .execute((trx) => recount(trx, [robin.id], today, "Holiday changed"));

    expect(announced).toBe(0);
    expect(await daysOf(leave.id)).toHaveLength(14);
  });

  it("keeps Time off entered before its Type counted per Arrival counting Working days, with no Arrival", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const study = await offered("Study leave", {
      approval: true,
      backdating: "unlimited",
      counting: doesNotCount,
    });
    const before = await added(
      data,
      ask(robin.id, study.id, "2027-02-08", "2027-02-14", {}),
    );
    await policies.setPolicyType(
      defaultPolicy,
      study.id,
      perArrival(maternitySetting),
      setUpDay,
    );

    const changed = await data.changeOwnTimeOff(
      {
        id: before.id,
        workerId: robin.id,
        firstDay: "2027-02-08",
        lastDay: "2027-02-21",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(changed).toMatchObject({
      ok: true,
      value: { days: 10, unit: "days", arrivalId: null },
    });
  });
});

describe("cancelling leave for an Arrival", () => {
  it("works as for any Leave, and the Arrival is no longer shown", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const leave = await added(
      data,
      ask(robin.id, maternity.id, "2027-02-08", "2027-02-14", {
        newArrival: birth,
      }),
    );

    expect(
      await data.cancelOwnTimeOff({ id: leave.id, workerId: robin.id }, today),
    ).toMatchObject({ ok: true, value: { state: "cancelled" } });
    expect(await data.arrivals(robin.id, today)).toEqual([
      expect.objectContaining({ id: leave.arrivalId, shown: false }),
    ]);
    expect(publisher.published.at(-1)).toMatchObject({
      detail: { unit: "weeks" },
    });
  });
});

describe("what's left for an Arrival", () => {
  it("splits its Standing Time off of each Type into taken, booked and awaiting a decision, by today", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const approver = createTimeOffData(db, priya, publisher);
    // Approved from Monday 1 to Sunday 14 March 2027; Requested from
    // Monday 15 to Sunday 21; Declined from Monday 22 to Sunday 28.
    const approved = await added(
      data,
      ask(robin.id, maternity.id, "2027-03-01", "2027-03-14", {
        newArrival: birth,
      }),
    );
    const arrivalId = approved.arrivalId!;
    await approver.decideTimeOff(
      { id: approved.id, workerId: robin.id, decision: "approved" },
      today,
    );
    await added(
      data,
      ask(robin.id, maternity.id, "2027-03-15", "2027-03-21", { arrivalId }),
    );
    const declined = await added(
      data,
      ask(robin.id, maternity.id, "2027-03-22", "2027-03-28", { arrivalId }),
    );
    await approver.decideTimeOff(
      { id: declined.id, workerId: robin.id, decision: "declined" },
      today,
    );

    // On Monday 8 March, a week of the Approved is gone.
    const [arrival] = await data.arrivals(robin.id, "2027-03-08");
    expect(arrival!.types).toEqual([
      expect.objectContaining({
        counted: 21,
        taken: 7,
        booked: 7,
        awaiting: 7,
        standing: [
          {
            firstDay: "2027-03-01",
            lastDay: "2027-03-14",
            startsAfternoon: false,
            endsMorning: false,
          },
          {
            firstDay: "2027-03-15",
            lastDay: "2027-03-21",
            startsAfternoon: false,
            endsMorning: false,
          },
        ],
      }),
    ]);
  });
});

describe("deciding everything asked for an Arrival at once", () => {
  it("decides each as its own Time off, with its own Change and Event, and leaves one withdrawn meanwhile undecided", async () => {
    const robin = aWorker();
    const data = asWorker("robin");
    const maternityLeave = await added(
      data,
      ask(robin.id, maternity.id, "2027-03-01", "2027-03-14", {
        newArrival: birth,
      }),
    );
    const arrivalId = maternityLeave.arrivalId!;
    const parentalLeave = await added(
      data,
      ask(robin.id, parental.id, "2027-04-05", "2027-04-09", { arrivalId }),
    );
    const withdrawn = await added(
      data,
      ask(robin.id, parental.id, "2027-04-19", "2027-04-20", { arrivalId }),
    );
    await data.cancelOwnTimeOff(
      { id: withdrawn.id, workerId: robin.id },
      today,
    );
    publisher = memoryPublisher<TimeEvent>();
    const deciding = createTimeOffData(db, priya, publisher);

    const results = await deciding.decideTimeOffs(
      [maternityLeave, withdrawn, parentalLeave].map(({ id }) => ({
        id,
        workerId: robin.id,
        decision: "declined" as const,
        reason: "Send the certificate first",
      })),
      today,
    );

    expect(results).toEqual([
      {
        ok: true,
        value: expect.objectContaining({
          id: maternityLeave.id,
          state: "declined",
        }),
      },
      { ok: false, failure: "notRequested" },
      {
        ok: true,
        value: expect.objectContaining({
          id: parentalLeave.id,
          state: "declined",
        }),
      },
    ]);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ firstDay: "2027-03-01" }),
          reason: "Send the certificate first",
          unit: "weeks",
        }),
      }),
      expect.objectContaining({
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ firstDay: "2027-04-05" }),
          reason: "Send the certificate first",
          unit: "days",
        }),
      }),
    ]);
    for (const { id } of [maternityLeave, parentalLeave]) {
      const { changes } = await readHistory(db, { record: "time-off", id });
      expect(changes[0]).toMatchObject({
        kind: "edited",
        reason: "Send the certificate first",
        after: expect.objectContaining({ state: "declined" }),
      });
    }
  });
});

describe("leave for an Arrival counted in hours", () => {
  it("fixes its setting in minutes, counts Working days by their length, and what it counts is minutes", async () => {
    const hourly = await offered(
      "Hourly parental leave",
      perArrival({
        unit: "hours",
        allowance: 75 * 60,
        allowanceForSeveral: 90 * 60,
        window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      }),
    );
    const robin = aWorker();
    const data = asWorker("robin");

    // Monday 15 to Tuesday 16 March 2027, in the morning only on the 16th.
    const leave = await added(
      data,
      ask(
        robin.id,
        hourly.id,
        "2027-03-15",
        "2027-03-16",
        { newArrival: birth },
        { endsMorning: true },
      ),
    );

    expect(leave).toMatchObject({ days: 1.5, unit: "hours" });
    expect(publisher.published.at(-1)?.detail).toMatchObject({
      unit: "hours",
      timeOff: { days: 1.5, minutes: 720 },
    });
    const [arrival] = await data.arrivals(robin.id, today);
    expect(arrival?.types).toEqual([
      expect.objectContaining({
        typeId: hourly.id,
        setting: expect.objectContaining({
          unit: "hours",
          allowance: 4500,
          allowanceForSeveral: 5400,
        }),
        counted: 720,
        awaiting: 720,
      }),
    ]);
  });
});
