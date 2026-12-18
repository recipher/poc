// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server.ts";
import type { NewTimeOff } from "../data/own-time-off.server.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { createTimeOffData } from "../data/time-off.server.ts";
import { createTimeData } from "../data/workers.server.ts";
import {
  type ArrivalSetting,
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { timeToolsAs } from "../test/tools.ts";

const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const time = createTimeData(db);
const policies = createPoliciesData(db, alice, memoryPublisher());
/** Time off as an Approver writes it. */
const approver = createTimeOffData(db, alice, memoryPublisher());

// Workers on no Account in no Country Policy, employed all of 2026 and
// 2027, each its own case's.
const unused = seededWorkers.filter(
  ({ name, leavingDate, startDate }) =>
    !["Sanne Visser", "Kenji Watanabe"].includes(name) &&
    leavingDate === null &&
    startDate < "2026-01-01",
);
let next = 0;
const aWorker = () => unused[(next += 1)]!;

type Worker = (typeof seededWorkers)[number];

/** Time off as `worker` writes their own. */
const timeOffOf = (worker: Worker) =>
  createTimeOffData(
    db,
    { id: `auth0|${worker.id}`, name: worker.name, email: worker.email },
    memoryPublisher(),
  );

/** What the User who owns `worker`'s Worker holds, with Time's Tools. */
const ownerGrants = (worker: Worker): Grants => ({
  "app:time": ["can_use_tools"],
  [`worker:${worker.id}`]: ["can_view", "owner"],
});

const today = "2026-06-15";

/** `get_my_time_off` as the User who owns `worker`'s Worker. */
const asked = (worker: Worker, input: unknown = {}, on = today) =>
  timeToolsAs(time, {
    email: worker.email,
    grants: ownerGrants(worker),
    policies,
    timeOff: timeOffOf(worker),
    today: on,
  }).run("get_my_time_off", input);

/** The result of a call that gave one. */
async function resultOf(ran: ReturnType<typeof asked>) {
  const answered = await ran;
  if (answered.status !== 200 || !("result" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.result as {
    note?: string;
    types: { total: number; items: Record<string, unknown>[] };
    balances: { total: number; items: Record<string, unknown>[] };
    timeOff: { total: number; items: Record<string, unknown>[] };
  };
}

const maternitySetting: ArrivalSetting = {
  unit: "weeks",
  allowance: 52,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
  mostBlocks: 1,
};

let defaultPolicy: string;
let annual: { id: string };
let sickness: { id: string };
let maternity: { id: string };

/** Adds a Type, offered in the Default as `settings`. */
async function offered(
  name: string,
  family: "leave" | "absence",
  settings: TypeSettings,
) {
  const added = await policies.addType({ name, family });
  if (!added.ok) throw new Error(`${name} was refused`);
  await policies.setPolicyType(defaultPolicy, added.value.id, settings);
  return added.value;
}

/** Adds `worker`'s own Time off, failing the case if it's refused. */
async function added(
  worker: Worker,
  input: Omit<NewTimeOff, "workerId" | "startsAfternoon" | "endsMorning"> &
    Partial<NewTimeOff>,
  on = today,
) {
  const result = await timeOffOf(worker).addTimeOff(
    {
      workerId: worker.id,
      startsAfternoon: false,
      endsMorning: false,
      ...input,
    },
    on,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

beforeAll(async () => {
  defaultPolicy = (await policies.defaultPolicy()).id;
  annual = await offered("Annual leave", "leave", {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  maternity = await offered("Maternity leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: { per: "arrival", ...maternitySetting },
  });
  sickness = await offered("Sickness", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  });
});

describe("get_my_time_off", () => {
  it("returns the User's own Types, Balances and Time off in the Leave year today falls in, Absence included", async () => {
    const worker = aWorker();
    // Monday 6 and Tuesday 7 July 2026, still to be decided; and a day's
    // sickness last Wednesday.
    const leave = await added(worker, {
      typeId: annual.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-07",
    });
    const sick = await added(worker, {
      typeId: sickness.id,
      firstDay: "2026-06-10",
      lastDay: "2026-06-10",
      endsMorning: true,
    });

    expect((await asked(worker)).status).toBe(200);
    expect(await resultOf(asked(worker))).toEqual({
      leaveYear: { year: 2026, firstDay: "2026-01-01", lastDay: "2026-12-31" },
      link: "/time/my-time-off/2026",
      types: {
        total: 3,
        items: [
          {
            id: annual.id,
            name: "Annual leave",
            family: "leave",
            offered: true,
            needsApproval: true,
          },
          {
            id: maternity.id,
            name: "Maternity leave",
            family: "leave",
            offered: true,
            needsApproval: true,
          },
          {
            id: sickness.id,
            name: "Sickness",
            family: "absence",
            offered: true,
            needsApproval: false,
          },
        ],
      },
      balances: {
        total: 1,
        items: [
          {
            typeId: annual.id,
            unit: "working days",
            entitlement: 25,
            taken: 0,
            booked: 0,
            awaiting: 2,
            left: 23,
          },
        ],
      },
      timeOff: {
        total: 2,
        items: [
          {
            typeId: annual.id,
            state: "requested",
            firstDay: "2026-07-06",
            lastDay: "2026-07-07",
            days: 2,
            link: `/time/my-time-off/2026?timeoff=${leave.id}`,
          },
          {
            typeId: sickness.id,
            state: "recorded",
            firstDay: "2026-06-10",
            lastDay: "2026-06-10",
            endsMorning: true,
            days: 0.5,
            link: `/time/my-time-off/2026?timeoff=${sick.id}`,
          },
        ],
      },
    });
  });

  it("returns another Leave year when asked for one by the year it starts in", async () => {
    const worker = aWorker();
    await added(worker, {
      typeId: annual.id,
      firstDay: "2027-02-01",
      lastDay: "2027-02-05",
    });

    const thisYear = await resultOf(asked(worker));
    expect(thisYear.timeOff).toEqual({ total: 0, items: [] });
    expect(thisYear.balances.items).toEqual([
      expect.objectContaining({ awaiting: 0, left: 25 }),
    ]);

    const next = await resultOf(asked(worker, { year: 2027 }));
    expect(next).toMatchObject({
      leaveYear: { year: 2027, firstDay: "2027-01-01", lastDay: "2027-12-31" },
      link: "/time/my-time-off/2027",
    });
    expect(next.timeOff.items).toEqual([
      expect.objectContaining({ firstDay: "2027-02-01", days: 5 }),
    ]);
    expect(next.balances.items).toEqual([
      expect.objectContaining({ awaiting: 5, left: 20 }),
    ]);
  });

  it("says a request was Declined, with its link to My time off, and leaves the reason out", async () => {
    const worker = aWorker();
    const declined = await added(worker, {
      typeId: annual.id,
      firstDay: "2026-08-03",
      lastDay: "2026-08-04",
    });
    const decided = await approver.decideTimeOff(
      {
        id: declined.id,
        workerId: worker.id,
        decision: "declined",
        reason: "The Harbourside handover is that week",
      },
      today,
    );
    expect(decided.ok).toBe(true);
    const withdrawn = await added(worker, {
      typeId: annual.id,
      firstDay: "2026-09-07",
      lastDay: "2026-09-07",
    });
    const cancelled = await timeOffOf(worker).cancelOwnTimeOff(
      { id: withdrawn.id, workerId: worker.id },
      today,
    );
    expect(cancelled.ok).toBe(true);

    const result = await resultOf(asked(worker));

    expect(result.timeOff.items).toEqual([
      expect.objectContaining({
        state: "cancelled",
        firstDay: "2026-09-07",
        link: `/time/my-time-off/2026?timeoff=${withdrawn.id}`,
      }),
      expect.objectContaining({
        state: "declined",
        firstDay: "2026-08-03",
        link: `/time/my-time-off/2026?timeoff=${declined.id}`,
      }),
    ]);
    expect(result.note).toBe(
      "Why Time off was Declined or Cancelled isn't given here: its link opens it in My time off, where the User can read the reason.",
    );
    expect(JSON.stringify(result)).not.toContain("Harbourside");
    // Neither holds its days any more.
    expect(result.balances.items).toEqual([
      expect.objectContaining({ awaiting: 0, left: 25 }),
    ]);
  });

  it("returns their own parental leave, what's left and the Window, but nothing of the Arrival", async () => {
    const worker = aWorker();
    // Monday 8 to Friday 19 February 2027, 12 calendar days of 52 weeks,
    // for a birth due on 10 March 2027: its Window opens 11 weeks before
    // and closes a year after.
    const leave = await added(
      worker,
      {
        typeId: maternity.id,
        firstDay: "2027-02-08",
        lastDay: "2027-02-19",
        newArrival: { kind: "birth", children: 2, expectedDate: "2027-03-10" },
      },
      "2026-12-15",
    );

    const result = await resultOf(asked(worker, { year: 2027 }, "2026-12-15"));

    expect(result.timeOff.items).toEqual([
      {
        typeId: maternity.id,
        state: "requested",
        firstDay: "2027-02-08",
        lastDay: "2027-02-19",
        days: 12,
        inCalendarDays: true,
        forArrival: true,
        link: `/time/my-time-off/2027?timeoff=${leave.id}`,
      },
    ]);
    expect(result.balances.items).toContainEqual({
      typeId: maternity.id,
      unit: "calendar days",
      entitlement: 364,
      taken: 0,
      booked: 0,
      awaiting: 12,
      left: 352,
      window: { firstDay: "2026-12-23", lastDay: "2028-03-09", ended: false },
    });
    const sent = JSON.stringify(result);
    for (const detail of [
      "2027-03-10",
      "birth",
      "Birth",
      "twins",
      "children",
    ]) {
      expect(sent).not.toContain(detail);
    }
    expect(sent).not.toContain(leave.arrivalId);
  });

  it("counts an Adjustment in the Balance without returning it", async () => {
    const worker = aWorker();
    const adjusted = await createEntitlementsData(
      db,
      alice,
      memoryPublisher(),
    ).addAdjustment(
      {
        workerId: worker.id,
        typeId: annual.id,
        days: 2,
        reason: "Long service award",
        leaveYear: "this",
      },
      today,
    );
    expect(adjusted.ok).toBe(true);

    const result = await resultOf(asked(worker));

    expect(result.balances.items).toEqual([
      expect.objectContaining({ entitlement: 27, left: 27 }),
    ]);
    expect(JSON.stringify(result)).not.toContain("Long service");
  });

  it("takes the User's own today over Time's, which is UTC's: in Bogotá on the evening of a Leave year's last day it's still that Leave year, and that day's Leave is still to come", async () => {
    const worker = aWorker();
    // Thursday 31 December 2026, approved.
    const leave = await added(
      worker,
      { typeId: annual.id, firstDay: "2026-12-31", lastDay: "2026-12-31" },
      "2026-12-01",
    );
    const decided = await approver.decideTimeOff(
      { id: leave.id, workerId: worker.id, decision: "approved" },
      "2026-12-01",
    );
    expect(decided.ok).toBe(true);

    // 20:00 on 31 December in Bogotá is 01:00 on 1 January in UTC.
    const theirs = await resultOf(
      asked(worker, { today: "2026-12-31" }, "2027-01-01"),
    );
    expect(theirs).toMatchObject({ leaveYear: { year: 2026 } });
    expect(theirs.balances.items).toEqual([
      expect.objectContaining({ taken: 0, booked: 1 }),
    ]);

    // Left out, today is UTC's: the next Leave year.
    expect(await resultOf(asked(worker, {}, "2027-01-01"))).toMatchObject({
      leaveYear: { year: 2027 },
    });
  });

  it("takes the User's own today in Auckland on the morning of a Leave year's first day: it's the new Leave year, and the day before's Leave is taken", async () => {
    const worker = aWorker();
    const leave = await added(
      worker,
      { typeId: annual.id, firstDay: "2026-12-31", lastDay: "2026-12-31" },
      "2026-12-01",
    );
    const decided = await approver.decideTimeOff(
      { id: leave.id, workerId: worker.id, decision: "approved" },
      "2026-12-01",
    );
    expect(decided.ok).toBe(true);

    // 09:00 on 1 January in Auckland is 20:00 on 31 December in UTC.
    expect(
      await resultOf(asked(worker, { today: "2027-01-01" }, "2026-12-31")),
    ).toMatchObject({ leaveYear: { year: 2027 } });
    const lastYear = await resultOf(
      asked(worker, { today: "2027-01-01", year: 2026 }, "2026-12-31"),
    );
    expect(lastYear.balances.items).toEqual([
      expect.objectContaining({ taken: 1, booked: 0 }),
    ]);
  });

  it("says a Window has ended by the User's own today", async () => {
    const worker = aWorker();
    // A birth due on 10 March 2027: its Window closes on 9 March 2028.
    await added(
      worker,
      {
        typeId: maternity.id,
        firstDay: "2027-02-08",
        lastDay: "2027-02-19",
        newArrival: { kind: "birth", children: 1, expectedDate: "2027-03-10" },
      },
      "2026-12-15",
    );
    const windowOn = async (input: object) =>
      (
        await resultOf(asked(worker, { year: 2027, ...input }, "2028-03-10"))
      ).balances.items.find(({ typeId }) => typeId === maternity.id)?.window;

    // In UTC it's the day after the Window's last; in Bogotá, still its last.
    expect(await windowOn({ today: "2028-03-09" })).toMatchObject({
      lastDay: "2028-03-09",
      ended: false,
    });
    expect(await windowOn({})).toMatchObject({ ended: true });
  });

  it("refuses a today that could be no User's: more than a day either side of today in UTC", async () => {
    const worker = aWorker();
    for (const far of ["2026-06-13", "2026-06-17"]) {
      expect(await asked(worker, { today: far })).toEqual({
        status: 200,
        refusal: {
          reason: "refused",
          message:
            "`today` is the User's today, the date on their latest message, which is never more than a day from 2026-06-15, today in UTC. Give that date, or leave `today` out.",
        },
      });
    }
    for (const near of ["2026-06-14", "2026-06-15", "2026-06-16"]) {
      expect(await asked(worker, { today: near })).toMatchObject({
        status: 200,
        result: { leaveYear: { year: 2026 } },
      });
    }
  });

  it("refuses a User with no Worker of their own, whether no Worker has their email or FGA says it isn't theirs", async () => {
    const refusal = {
      status: 200,
      refusal: {
        reason: "refused",
        message:
          "The User has no Worker of their own, so Time holds no Time off, Balances or Working days for them. Tell them so.",
      },
    };
    const administrator = timeToolsAs(time, {
      email: "alice@example.com",
      policies,
      timeOff: approver,
      today,
    });
    expect(await administrator.run("get_my_time_off", {})).toEqual(refusal);

    const worker = aWorker();
    const notTheirs = timeToolsAs(time, {
      email: worker.email,
      grants: { "app:time": ["can_use_tools"] },
      policies,
      timeOff: timeOffOf(worker),
      today,
    });
    expect(await notTheirs.run("get_my_time_off", {})).toEqual(refusal);
  });

  it("is refused to a User who may not use Time's Tools", async () => {
    const worker = aWorker();
    const ran = await timeToolsAs(time, {
      email: worker.email,
      grants: { [`worker:${worker.id}`]: ["can_view", "owner"] },
      policies,
      timeOff: timeOffOf(worker),
      today,
    }).run("get_my_time_off", {});
    expect(ran).toEqual({ status: 403 });
  });
});

describe("get_my_time_off's size", () => {
  it("stays under 16 KB with every list full, of Types with the longest names", async () => {
    // 22 more Types, to make 25, each with a name as long as one may be.
    for (let index = 0; index < 22; index++) {
      await offered(
        `${String(index).padStart(2, "0")} ${"n".repeat(77)}`,
        "leave",
        {
          approval: true,
          backdating: "none",
          counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
        },
      );
    }
    const worker = aWorker();
    const on = "2026-12-15";
    // Two Arrivals' leave, so 25 Balances: 23 Types' and two Arrivals'.
    await added(
      worker,
      {
        typeId: maternity.id,
        firstDay: "2027-02-08",
        lastDay: "2027-02-19",
        newArrival: { kind: "birth", children: 1, expectedDate: "2027-03-10" },
      },
      on,
    );
    await added(
      worker,
      {
        typeId: maternity.id,
        firstDay: "2027-06-01",
        lastDay: "2027-06-14",
        newArrival: {
          kind: "placement",
          children: 1,
          expectedDate: "2027-06-01",
        },
      },
      on,
    );
    // And 24 half days of Annual leave, on January's and March's Working
    // days, so 26 pieces of Time off.
    let halfDays = 0;
    for (const month of ["01", "03"]) {
      for (let day = 1; day <= 28 && halfDays < 24; day++) {
        const date = `2027-${month}-${String(day).padStart(2, "0")}`;
        const result = await timeOffOf(worker).addTimeOff(
          {
            workerId: worker.id,
            typeId: annual.id,
            firstDay: date,
            lastDay: date,
            startsAfternoon: true,
            endsMorning: false,
          },
          on,
        );
        if (result.ok) halfDays += 1;
      }
    }
    expect(halfDays).toBe(24);

    const ran = await asked(worker, { year: 2027 }, on);
    if (ran.status !== 200 || !("result" in ran)) throw new Error("Refused");
    const result = await resultOf(Promise.resolve(ran));

    expect(result.types).toMatchObject({ total: 25 });
    expect(result.types.items).toHaveLength(25);
    expect(result.balances).toMatchObject({ total: 25 });
    expect(result.balances.items).toHaveLength(25);
    expect(result.timeOff).toMatchObject({ total: 26 });
    expect(result.timeOff.items).toHaveLength(25);
    expect(result.note).toBe(
      "Only the latest 25 of the 26 are listed: the rest are in My time off.",
    );
    expect(ran.bytes).toBeLessThan(resultLimitBytes);
  });
});
