// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { resultLimitBytes } from "@poc/tools";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { createEntitlementsData } from "../data/entitlements.server.ts";
import {
  anyApprover,
  resultOf as shared,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import { noCarryOver, unlimited } from "../lib/policies.ts";
import { timeToolsAs } from "../test/tools.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { getMyTimeOff } from "./get-my-time-off.ts";
import { expectedNote, forNextYearNote } from "./leave-year-fields.ts";
import { decideAsShown } from "../../db/decide-as-shown.ts";

const accruingNote =
  "Leave on a Type with `accrual` is earned through the Leave year, so Leave asked for may go beyond what will have been earned by its last day. When asked about taking some, say so: that's allowed, with a warning on the request, and never refused.";

const {
  db,
  alice,
  time,
  policies,
  approver,
  timeOffOf,
  aWorker,
  offerTypes,
  offered,
  toolsForOwner,
  ...fixtures
} = await toolFixtures();

const today = "2026-06-15";

const asked = (worker: Worker, input: unknown = {}, on = today) =>
  toolsForOwner(worker, on).run("get_my_time_off", input);

const resultOf = (ran: ReturnType<typeof asked>) =>
  shared<{
    note?: string;
    types: { total: number; items: Record<string, unknown>[] };
    balances: { total: number; items: Record<string, unknown>[] };
    timeOff: { total: number; items: Record<string, unknown>[] };
  }>(ran);

const added = (
  worker: Worker,
  input: Parameters<typeof fixtures.added>[1],
  on = today,
) => fixtures.added(worker, input, on);

let annual: { id: string };
let sickness: { id: string };
let maternity: { id: string };

beforeAll(async () => {
  ({ annual, sickness, maternity } = await offerTypes());
});

describe("get_my_time_off", () => {
  it("returns the User's own Types, Balances and Time off in the Leave year today falls in, Absence included", async () => {
    const worker = await aWorker();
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
      leaveYears: [
        {
          name: "2026",
          year: 2026,
          firstDay: "2026-01-01",
          lastDay: "2026-12-31",
        },
      ],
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
            leaveYear: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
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
            waitsForText: anyApprover,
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
    const worker = await aWorker();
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
      leaveYears: [
        {
          name: "2027",
          year: 2027,
          firstDay: "2027-01-01",
          lastDay: "2027-12-31",
        },
      ],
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
    const worker = await aWorker();
    const declined = await added(worker, {
      typeId: annual.id,
      firstDay: "2026-08-03",
      lastDay: "2026-08-04",
    });
    const decided = await decideAsShown(
      approver,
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
    const worker = await aWorker();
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
        waitsForText: anyApprover,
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
    const worker = await aWorker();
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

  it("cuts a Balance on Accrual by the days a Type pausing it took, rounded as the card is", async () => {
    const type = await policies.addType({
      name: "Danish annual leave",
      family: "leave",
    });
    if (!type.ok) throw new Error("Danish annual leave was refused");
    const danish = type.value;
    const country = await policies.addPolicy({
      country: "DK",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Denmark's Policy was refused");
    await policies.setPolicyType(
      country.value.id,
      danish.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: noCarryOver,
          accrual: "monthly",
          pausedBy: [sickness.id],
        },
      },
      setUpDay,
    );
    const worker = await aWorker();
    await fixtures.owner
      .updateTable("workerCopies")
      .set({ country: "DK" })
      .where("id", "=", worker.id)
      .execute();
    // All of June off sick, weekends included.
    await added(worker, {
      typeId: sickness.id,
      firstDay: "2026-06-01",
      lastDay: "2026-06-30",
    });

    const result = await resultOf(asked(worker));

    expect(result.balances.items).toContainEqual(
      expect.objectContaining({
        typeId: danish.id,
        entitlement: 22.92,
        left: 22.92,
      }),
    );
  });

  describe("on Accrual", () => {
    /**
     * A Type of its own, offered only in `country`'s Policy, counting
     * `counting`, and a Worker of that Country, with their Start date and
     * Leaving date if given.
     */
    async function onAccrual(
      country: Country,
      counting: Record<string, unknown>,
      employed: { startDate?: string; leavingDate?: string } = {},
    ) {
      const type = await policies.addType({
        name: `Annual leave in ${country}`,
        family: "leave",
      });
      if (!type.ok) throw new Error("The Type was refused");
      const policy = await policies.addPolicy({
        country,
        region: null,
        accountId: null,
      });
      if (!policy.ok) throw new Error(`${country}'s Policy was refused`);
      await policies.setPolicyType(
        policy.value.id,
        type.value.id,
        {
          approval: true,
          backdating: "none",
          counting: {
            per: "leaveYear",
            allowance: 25,
            carryOver: noCarryOver,
            ...counting,
          },
        },
        setUpDay,
      );
      const worker = await aWorker();
      await fixtures.owner
        .updateTable("workerCopies")
        .set({ country, ...employed })
        .where("id", "=", worker.id)
        .execute();
      return { type: type.value, worker };
    }

    it("gives what's earned by today and the next share, rounded to two places, beside the whole Leave year's figures, with a note that Leave asked for may go beyond earned", async () => {
      const { type, worker } = await onAccrual("FI", { accrual: "monthly" });

      const result = await resultOf(asked(worker));

      // 25 a year is 2.0833 a month: January to May's by 15 June.
      expect(result.balances.items).toContainEqual({
        typeId: type.id,
        leaveYear: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
        unit: "working days",
        entitlement: 25,
        taken: 0,
        booked: 0,
        awaiting: 0,
        left: 25,
        accrual: { earned: 10.42, next: { on: "2026-06-30", amount: 2.08 } },
      });
      expect(result.note).toBe(accruingNote);
    });

    it("gives each piece of Time off beyond what will have been earned by its last day, with a note that it's allowed with a warning", async () => {
      const { type, worker } = await onAccrual("SE", { accrual: "monthly" });
      // Monday 22 June to Friday 10 July, 15 days, against the 12.5
      // earned by then.
      const beyond = await added(worker, {
        typeId: type.id,
        firstDay: "2026-06-22",
        lastDay: "2026-07-10",
      });
      // And today, Monday 15 June, within it.
      await added(worker, {
        typeId: type.id,
        firstDay: "2026-06-15",
        lastDay: "2026-06-15",
      });

      const result = await resultOf(asked(worker));

      expect(result.balances.items).toContainEqual(
        expect.objectContaining({
          typeId: type.id,
          awaiting: 16,
          left: 9,
          accrual: { earned: 10.42, next: { on: "2026-06-30", amount: 2.08 } },
          beyondEarned: [
            {
              firstDay: "2026-06-22",
              lastDay: "2026-07-10",
              state: "requested",
              more: 3.5,
              link: `/time/my-time-off/2026?timeoff=${beyond.id}`,
            },
          ],
        }),
      );
      expect(result.note).toBe(
        `${accruingNote} Some Time off goes beyond what will have been earned by its last day, or beyond what can be taken by then: each is in its Balance's \`beyondEarned\`, with how much \`more\`. Say so: that's allowed, with a warning, and never refused.`,
      );
    });

    it("gives what can be taken only from the next Leave year apart from what's left now, with a note never to add them", async () => {
      const { type, worker } = await onAccrual("BE", {
        accrual: "monthly",
        canBeTaken: "nextYear",
        carryOver: {
          tiers: [{ cap: unlimited, expiryMonths: 12 }],
          deficitCarries: false,
          protectedBy: [],
        },
      });

      const before = await resultOf(asked(worker));
      expect(before.balances.items).toContainEqual(
        expect.objectContaining({
          typeId: type.id,
          entitlement: 0,
          left: 0,
          forNextYear: {
            earned: 10.42,
            wholeYear: 25,
            next: { on: "2026-06-30", amount: 2.08 },
            usableFrom: "2027-01-01",
          },
        }),
      );
      expect(before.note).toContain(forNextYearNote);

      await added(worker, {
        typeId: type.id,
        firstDay: "2026-06-22",
        lastDay: "2026-06-23",
      });
      const after = await resultOf(asked(worker));
      const balance = after.balances.items.find(
        ({ typeId }) => typeId === type.id,
      );
      expect(balance).toMatchObject({
        left: -2,
        beyondEarned: [{ more: 2 }],
        forNextYear: { wholeYear: 25, usedEarly: 2 },
      });
    });

    it("gives next Leave year's as expected, and says of the one after that it can't be known yet", async () => {
      const { type, worker } = await onAccrual("LU", {
        accrual: "monthly",
        canBeTaken: "nextYear",
        carryOver: {
          ...noCarryOver,
          tiers: [{ cap: unlimited, expiryMonths: 12 }],
        },
      });
      const balanceIn = async (year: number) => {
        const result = await resultOf(
          toolsForOwner(worker, today).run("get_my_time_off", { year }),
        );
        expect(result.note).toContain(expectedNote);
        return result.balances.items.find(({ typeId }) => typeId === type.id);
      };
      const next = await balanceIn(2027);
      expect(next).toMatchObject({
        entitlement: 25,
        left: 25,
        expected: {
          days: 25,
          carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
        },
        forNextYear: { earned: 0, wholeYear: 25 },
      });
      expect(next).not.toHaveProperty("notKnownUntil");

      const far = await balanceIn(2028);
      expect(far).toMatchObject({
        entitlement: null,
        left: null,
        notKnownUntil: "2027-01-01",
      });
      expect(far).not.toHaveProperty("expected");
    });

    it("gives the day a Waiting period ends, and all that's credited then, as the next share", async () => {
      const { type, worker } = await onAccrual(
        "JP",
        {
          allowance: 10,
          proRate: false,
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
        },
        { startDate: "2026-04-01" },
      );

      const result = await resultOf(asked(worker));

      // 10 for the nine months from the Start date is 8, all of it
      // credited on 1 October.
      expect(result.balances.items).toContainEqual(
        expect.objectContaining({
          typeId: type.id,
          entitlement: 8,
          accrual: {
            earned: 0,
            next: { on: "2026-10-01", amount: 8 },
            allYoursOn: "2026-10-01",
          },
        }),
      );
    });

    it("gives a future Leave year nothing earned yet, and leaves Accrual out of a closed one and one after the Leaving date", async () => {
      const { type, worker } = await onAccrual("NO", { accrual: "monthly" });
      const balanceIn = async (input: object, of = worker) =>
        (await resultOf(asked(of, input))).balances.items.find(
          ({ typeId }) => typeId === type.id,
        );

      expect(await balanceIn({ year: 2027 })).toMatchObject({
        accrual: { earned: 0, next: { on: "2027-01-31", amount: 2.08 } },
      });
      const closed = await balanceIn({ year: 2025 });
      expect(closed).toMatchObject({ entitlement: 25 });
      expect(closed).not.toHaveProperty("accrual");
      expect(closed).not.toHaveProperty("beyondEarned");

      // Left on 15 March, three months ago.
      await fixtures.owner
        .updateTable("workerCopies")
        .set({ leavingDate: "2026-03-15" })
        .where("id", "=", worker.id)
        .execute();
      const left = await balanceIn({});
      expect(left).toBeDefined();
      expect(left).not.toHaveProperty("accrual");
      expect(left).not.toHaveProperty("beyondEarned");
    });

    it("says in its description what the Balance's figures are for", () => {
      expect(getMyTimeOff.description).toContain(
        "On a Balance for the Leave year, `entitlement` and `left` are for the whole of it. On a Type with `accrual`, `earned` is what's earned by today and `next` is the next share. Lead with what's left. Leave on a Type with `accrual` may go beyond what will have been earned by its last day: when asked about taking some, say so; that's allowed, with a warning on the request, and never refused.",
      );
    });
  });

  it("takes the User's own today over Time's, which is UTC's: in Bogotá on the evening of a Leave year's last day it's still that Leave year, and that day's Leave is still to come", async () => {
    const worker = await aWorker();
    // Thursday 31 December 2026, approved.
    const leave = await added(
      worker,
      { typeId: annual.id, firstDay: "2026-12-31", lastDay: "2026-12-31" },
      "2026-12-01",
    );
    const decided = await decideAsShown(
      approver,
      { id: leave.id, workerId: worker.id, decision: "approved" },
      "2026-12-01",
    );
    expect(decided.ok).toBe(true);

    // 20:00 on 31 December in Bogotá is 01:00 on 1 January in UTC.
    const theirs = await resultOf(
      asked(worker, { today: "2026-12-31" }, "2027-01-01"),
    );
    expect(theirs).toMatchObject({ leaveYears: [{ year: 2026 }] });
    expect(theirs.balances.items).toEqual([
      expect.objectContaining({ taken: 0, booked: 1 }),
    ]);

    // Left out, today is UTC's: the next Leave year.
    expect(await resultOf(asked(worker, {}, "2027-01-01"))).toMatchObject({
      leaveYears: [{ year: 2027 }],
    });
  });

  it("takes the User's own today in Auckland on the morning of a Leave year's first day: it's the new Leave year, and the day before's Leave is taken", async () => {
    const worker = await aWorker();
    const leave = await added(
      worker,
      { typeId: annual.id, firstDay: "2026-12-31", lastDay: "2026-12-31" },
      "2026-12-01",
    );
    const decided = await decideAsShown(
      approver,
      { id: leave.id, workerId: worker.id, decision: "approved" },
      "2026-12-01",
    );
    expect(decided.ok).toBe(true);

    // 09:00 on 1 January in Auckland is 20:00 on 31 December in UTC.
    expect(
      await resultOf(asked(worker, { today: "2027-01-01" }, "2026-12-31")),
    ).toMatchObject({ leaveYears: [{ year: 2027 }] });
    const lastYear = await resultOf(
      asked(worker, { today: "2027-01-01", year: 2026 }, "2026-12-31"),
    );
    expect(lastYear.balances.items).toEqual([
      expect.objectContaining({ taken: 1, booked: 0 }),
    ]);
  });

  it("says a Window has ended by the User's own today", async () => {
    const worker = await aWorker();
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
    const worker = await aWorker();
    for (const far of ["2026-06-13", "2026-06-17"]) {
      expect(await asked(worker, { today: far })).toEqual({
        status: 200,
        refusal: {
          reason: "refused",
          message:
            "`today` is the User's today, the date on their latest message or, if it has none, their own date as best you know it, which is never more than a day from 2026-06-15, today in UTC. Give that date, or leave `today` out.",
        },
      });
    }
    for (const near of ["2026-06-14", "2026-06-15", "2026-06-16"]) {
      expect(await asked(worker, { today: near })).toMatchObject({
        status: 200,
        result: { leaveYears: [{ year: 2026 }] },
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

    const worker = await aWorker();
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
    const worker = await aWorker();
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
        `${String(index).padStart(2, "0")} ${"字".repeat(77)}`,
        "leave",
        {
          approval: true,
          backdating: "none",
          counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
        },
      );
    }
    const worker = await aWorker();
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
    // All but a few, as each request says who it waits for.
    expect(result.balances.items.length).toBeGreaterThan(18);
    expect(result.timeOff).toMatchObject({ total: 26 });
    expect(result.timeOff.items).toHaveLength(25);
    // The Arrivals' leave is in calendar days, and its note leaves room for all.
    expect(result.note).toMatch(
      /^Say "calendar days".* Only the latest 25 of the 26 are listed: the rest are in My time off\./,
    );
    expect(ran.bytes).toBeLessThan(resultLimitBytes);
  });
});
