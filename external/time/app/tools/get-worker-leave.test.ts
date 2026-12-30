// @vitest-environment node
import { resultLimitBytes } from "@poc/tools";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver, type PerLeaveYear, unlimited } from "../lib/policies.ts";
import {
  anyApprover,
  leaveOnly,
  nobodyToApproveFor,
  resultOf,
  toolFixtures,
} from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { getWorkerLeave } from "./get-worker-leave.ts";
import { expectedNote, forNextYearNote } from "./leave-year-fields.ts";
import { decideAsShown } from "../../db/decide-as-shown.ts";

const accruingNote =
  "Leave on a Type with `accrual` is earned through the Leave year, so Leave asked for may go beyond what will have been earned by its last day. When asked about taking some, say so: that's allowed, with a warning on the request, and never refused.";

const team = await toolFixtures();
const today = "2026-06-15";

let annual: { id: string };
let sickness: { id: string };
let maternity: { id: string };

beforeAll(async () => {
  ({ annual, sickness, maternity } = await team.offerTypes());
});

interface Result {
  note: string;
  types: { total: number; items: Record<string, unknown>[] };
  balances: { total: number; items: Record<string, unknown>[] };
  leave: { total: number; items: Record<string, unknown>[] };
}

describe("get_worker_leave", () => {
  it("returns one Worker's Leave and Leave Balances in the Leave year today falls in, for their Approver", async () => {
    const worker = await team.aWorker();
    // Monday 6 and Tuesday 7 July 2026, still to be decided; and
    // Monday 1 June, approved and gone.
    const requested = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-07" },
      today,
    );
    const taken = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-06-01", lastDay: "2026-06-01" },
      "2026-05-20",
    );
    await team.approved(worker, taken.id, "2026-05-20");

    const tools = team.toolsFor([worker], today);

    expect(
      await resultOf(tools.run("get_worker_leave", { worker: worker.id })),
    ).toEqual({
      note: leaveOnly,
      worker: {
        id: worker.id,
        name: worker.name,
        link: `/time/team/${worker.id}`,
      },
      leaveYears: [
        {
          name: "2026",
          year: 2026,
          firstDay: "2026-01-01",
          lastDay: "2026-12-31",
        },
      ],
      link: `/time/team/${worker.id}/time-off/2026`,
      types: {
        total: 1,
        items: [{ id: annual.id, name: "Annual leave", needsApproval: true }],
      },
      balances: {
        total: 1,
        items: [
          {
            typeId: annual.id,
            leaveYear: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
            unit: "working days",
            entitlement: 25,
            taken: 1,
            booked: 0,
            awaiting: 2,
            left: 22,
          },
        ],
      },
      leave: {
        total: 2,
        items: [
          {
            typeId: annual.id,
            state: "requested",
            firstDay: "2026-07-06",
            lastDay: "2026-07-07",
            days: 2,
            waitsForText: anyApprover,
            canDecide: true,
            link: `/time/team/${worker.id}/time-off/2026?timeoff=${requested.id}`,
          },
          {
            typeId: annual.id,
            state: "approved",
            firstDay: "2026-06-01",
            lastDay: "2026-06-01",
            days: 1,
            link: `/time/team/${worker.id}/time-off/2026?timeoff=${taken.id}`,
          },
        ],
      },
    });
  });

  it("leaves the Worker's Absence and their Leave for an Arrival out completely, Types and Balances too: the result is what it would be had they never existed", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-07" },
      today,
    );
    const tools = team.toolsFor([worker], today);
    const asked = (input = {}) =>
      tools.run("get_worker_leave", { worker: worker.id, ...input });
    const before = JSON.stringify(await asked());
    // Whatever today the model gives: a User's own may be a day either side.
    const theirs = ["2026-06-14", "2026-06-15", "2026-06-16"];
    const beforeOn = await Promise.all(
      theirs.map(async (today) => JSON.stringify(await asked({ today }))),
    );

    await team.added(
      worker,
      { typeId: sickness.id, firstDay: "2026-06-11", lastDay: "2026-06-12" },
      today,
    );
    await team.added(
      worker,
      {
        typeId: maternity.id,
        firstDay: "2026-07-13",
        lastDay: "2026-07-17",
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-07-20" },
      },
      today,
    );
    // Sickness that was called off, too.
    const calledOff = await team.added(
      worker,
      { typeId: sickness.id, firstDay: "2026-06-08", lastDay: "2026-06-08" },
      today,
    );
    const cancelled = await team.approver.cancelTimeOff(
      { id: calledOff.id, workerId: worker.id, reason: "Recorded in error" },
      today,
    );
    expect(cancelled.ok).toBe(true);
    // And Open Absence, which reaches as far as today.
    const open = await team.approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: sickness.id,
        firstDay: "2026-06-15",
        startsAfternoon: false,
      },
      today,
    );
    expect(open.ok).toBe(true);

    const after = await asked();
    expect(JSON.stringify(after)).toBe(before);
    for (const [index, today] of theirs.entries()) {
      expect(JSON.stringify(await asked({ today }))).toBe(beforeOn[index]);
    }
    const result = await resultOf<Result>(Promise.resolve(after));
    expect(result.note).toBe(leaveOnly);
    expect(result.leave.total).toBe(1);
    expect(result.balances.total).toBe(1);
    for (const name of ["Sickness", "Maternity", sickness.id, maternity.id]) {
      expect(before).not.toContain(name);
    }
  });

  it("works out the last day a total could start as if the Worker's Absence and their Leave for an Arrival had never existed", async () => {
    const type = await team.policies.addType({
      name: "Annual leave in the Netherlands",
      family: "leave",
    });
    if (!type.ok) throw new Error("The Type was refused");
    const policy = await team.policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!policy.ok) throw new Error("The Netherlands' Policy was refused");
    await team.policies.setPolicyType(
      policy.value.id,
      type.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: noCarryOver,
          schedulingRules: [
            {
              kind: "total",
              id: "four-weeks",
              length: { amount: 4, unit: "weeks" },
            },
          ],
        },
      },
      setUpDay,
    );
    const inNetherlands = async () => {
      const worker = await team.aWorker();
      await team.owner
        .updateTable("workerCopies")
        .set({ country: "NL" })
        .where("id", "=", worker.id)
        .execute();
      return worker;
    };
    const on = "2026-11-16";
    // The last 20 Working days of 2026, Christmas Day none, start on
    // Thursday 3 December, so the note is there from 5 November.
    const note =
      "4 weeks in the Leave year is not all booked: 4 weeks is still to book, in however many pieces, and the last day it could start and still fit is 2026-12-03. Say how much is still to book, never whose rule it is, and propose no dates.";

    for (const absent of [
      // It would move the day to November.
      { typeId: sickness.id, firstDay: "2026-12-21", lastDay: "2026-12-31" },
      // And these to before today, so that the note would vanish.
      { typeId: sickness.id, firstDay: "2026-12-01", lastDay: "2026-12-31" },
      {
        typeId: maternity.id,
        firstDay: "2026-12-01",
        lastDay: "2026-12-31",
        newArrival: {
          kind: "birth" as const,
          children: 1,
          expectedDate: "2026-12-14",
        },
      },
    ]) {
      const worker = await inNetherlands();
      const asked = () =>
        team.toolsFor([worker], on).run("get_worker_leave", {
          worker: worker.id,
        });
      const before = await asked();
      expect((await resultOf<Result>(Promise.resolve(before))).note).toBe(
        `${leaveOnly} ${note}`,
      );

      await team.added(worker, absent, on);

      expect(JSON.stringify(await asked())).toBe(JSON.stringify(before));
    }
  });

  describe("on Accrual", () => {
    /** A Type of its own on Accrual, offered only in `country`'s Policy, and a Worker of that Country. */
    async function onAccrual(
      country: Country,
      counting: Partial<PerLeaveYear> = {},
    ) {
      const type = await team.policies.addType({
        name: `Annual leave in ${country}`,
        family: "leave",
      });
      if (!type.ok) throw new Error("The Type was refused");
      const policy = await team.policies.addPolicy({
        country,
        region: null,
        accountId: null,
      });
      if (!policy.ok) throw new Error(`${country}'s Policy was refused`);
      await team.policies.setPolicyType(
        policy.value.id,
        type.value.id,
        {
          approval: true,
          backdating: "none",
          counting: {
            per: "leaveYear",
            allowance: 25,
            carryOver: noCarryOver,
            accrual: "monthly",
            pausedBy: [sickness.id],
            ...counting,
          },
        },
        setUpDay,
      );
      const worker = await team.aWorker();
      await team.owner
        .updateTable("workerCopies")
        .set({ country })
        .where("id", "=", worker.id)
        .execute();
      return { type: type.value, worker };
    }

    const twoWeeksAndOneDay = async (
      worker: Awaited<ReturnType<typeof team.aWorker>>,
      typeId: string,
    ) =>
      // Monday 22 June to Friday 10 July, 15 days, against the 12.5
      // earned by then.
      team.added(
        worker,
        { typeId, firstDay: "2026-06-22", lastDay: "2026-07-10" },
        today,
      );

    it("gives what can be taken only from the next Leave year apart from what's left now", async () => {
      const { type, worker } = await onAccrual("BE", {
        canBeTaken: "nextYear",
        carryOver: {
          ...noCarryOver,
          tiers: [{ cap: unlimited, expiryMonths: 12 }],
        },
      });
      const result = await resultOf<Result>(
        team.toolsFor([worker], today).run("get_worker_leave", {
          worker: worker.id,
        }),
      );
      expect(result.balances.items).toContainEqual(
        expect.objectContaining({
          typeId: type.id,
          left: 0,
          forNextYear: {
            earned: 10.42,
            wholeYear: 25,
            next: { on: "2026-06-30", amount: 2.08 },
            usableFrom: "2027-01-01",
          },
        }),
      );
      expect(result.note).toContain(forNextYearNote);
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
        const result = await resultOf<Result>(
          team.toolsFor([worker], today).run("get_worker_leave", {
            worker: worker.id,
            year,
          }),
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

    it("gives what's earned and each piece beyond it, and, for one awaiting a decision, that approving it is the agreement to take it early, decided in Time", async () => {
      const { type, worker } = await onAccrual("FI");
      const requested = await twoWeeksAndOneDay(worker, type.id);

      const result = await resultOf<Result>(
        team.toolsFor([worker], today).run("get_worker_leave", {
          worker: worker.id,
        }),
      );

      expect(result.balances.items).toContainEqual({
        typeId: type.id,
        leaveYear: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
        unit: "working days",
        entitlement: 25,
        taken: 0,
        booked: 0,
        awaiting: 15,
        left: 10,
        accrual: { earned: 10.42, next: { on: "2026-06-30", amount: 2.08 } },
        beyondEarned: [
          {
            firstDay: "2026-06-22",
            lastDay: "2026-07-10",
            state: "requested",
            more: 2.5,
            link: `/time/team/${worker.id}/time-off/2026?timeoff=${requested.id}`,
          },
        ],
      });
      expect(result.note).toBe(
        `${leaveOnly} ${accruingNote} Some Time off goes beyond what will have been earned by its last day, or beyond what can be taken by then: each is in its Balance's \`beyondEarned\`, with how much \`more\`. Say so: that's allowed, with a warning, and never refused. Approving a request of it that's awaiting a decision is the agreement to take it early, and it's decided in Time, at its link, never by you.`,
      );
    });

    it("says nothing of approving when nothing beyond what's earned awaits a decision", async () => {
      const { type, worker } = await onAccrual("SE");
      const booked = await twoWeeksAndOneDay(worker, type.id);
      await team.approved(worker, booked.id, today);

      const result = await resultOf<Result>(
        team.toolsFor([worker], today).run("get_worker_leave", {
          worker: worker.id,
        }),
      );

      expect(result.balances.items).toContainEqual(
        expect.objectContaining({
          typeId: type.id,
          beyondEarned: [expect.objectContaining({ state: "approved" })],
        }),
      );
      expect(result.note).toBe(
        `${leaveOnly} ${accruingNote} Some Time off goes beyond what will have been earned by its last day, or beyond what can be taken by then: each is in its Balance's \`beyondEarned\`, with how much \`more\`. Say so: that's allowed, with a warning, and never refused.`,
      );
    });

    it("gives a Balance cut by a pausing Absence as its card does, naming nothing of the Absence", async () => {
      const { type, worker } = await onAccrual("NO");
      // All of March off sick, weekends included.
      const sick = await team.added(
        worker,
        { typeId: sickness.id, firstDay: "2026-03-01", lastDay: "2026-03-31" },
        today,
      );

      const result = await resultOf<Result>(
        team.toolsFor([worker], today).run("get_worker_leave", {
          worker: worker.id,
        }),
      );

      expect(result.balances.items).toContainEqual(
        expect.objectContaining({
          typeId: type.id,
          entitlement: 22.92,
          accrual: { earned: 8.33, next: { on: "2026-06-30", amount: 2.08 } },
        }),
      );
      expect(result.note).toBe(`${leaveOnly} ${accruingNote}`);
      const sent = JSON.stringify(result);
      for (const detail of [sick.id, sickness.id, "2026-03-01", "2026-03-31"]) {
        expect(sent).not.toContain(detail);
      }
    });

    it("leaves Accrual out of an upfront Type's Balance and says in its description what the figures are for", async () => {
      const worker = await team.aWorker();
      const result = await resultOf<Result>(
        team.toolsFor([worker], today).run("get_worker_leave", {
          worker: worker.id,
        }),
      );
      expect(result.balances.items).toEqual([
        {
          typeId: annual.id,
          leaveYear: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
          unit: "working days",
          entitlement: 25,
          taken: 0,
          booked: 0,
          awaiting: 0,
          left: 25,
        },
      ]);
      expect(getWorkerLeave.description).toContain(
        "On a Balance for the Leave year, `entitlement` and `left` are for the whole of it. On a Type with `accrual`, `earned` is what's earned by today and `next` is the next share. Lead with what's left. Leave on a Type with `accrual` may go beyond what will have been earned by its last day: when asked about taking some, say so; that's allowed, with a warning on the request, and never refused.",
      );
    });
  });

  it("returns another Leave year when asked for one, and says Leave was Declined without the reason", async () => {
    const worker = await team.aWorker();
    const declined = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2027-02-01", lastDay: "2027-02-05" },
      today,
    );
    const decided = await decideAsShown(
      team.approver,
      {
        id: declined.id,
        workerId: worker.id,
        decision: "declined",
        reason: "The Harbourside handover is that week",
      },
      today,
    );
    expect(decided.ok).toBe(true);
    const tools = team.toolsFor([worker], today);

    const thisYear = await resultOf<Result>(
      tools.run("get_worker_leave", { worker: worker.id }),
    );
    expect(thisYear.leave).toEqual({ total: 0, items: [] });

    const next = await resultOf<Result>(
      tools.run("get_worker_leave", { worker: worker.id, year: 2027 }),
    );
    expect(next).toMatchObject({
      note: leaveOnly,
      leaveYears: [
        {
          name: "2027",
          year: 2027,
          firstDay: "2027-01-01",
          lastDay: "2027-12-31",
        },
      ],
      link: `/time/team/${worker.id}/time-off/2027`,
    });
    expect(next.leave.items).toEqual([
      {
        typeId: annual.id,
        state: "declined",
        firstDay: "2027-02-01",
        lastDay: "2027-02-05",
        days: 5,
        link: `/time/team/${worker.id}/time-off/2027?timeoff=${declined.id}`,
      },
    ]);
    expect(next.balances.items).toEqual([
      expect.objectContaining({ awaiting: 0, left: 25 }),
    ]);
    expect(JSON.stringify(next)).not.toContain("Harbourside");
  });

  it("takes the User's own today over Time's, which is UTC's: in Bogotá on the evening of a Leave year's last day it's still that Leave year, and in Auckland on the morning of the next's first, the day before's Leave is taken", async () => {
    const worker = await team.aWorker();
    // Thursday 31 December 2026, approved.
    const leave = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-12-31", lastDay: "2026-12-31" },
      "2026-12-01",
    );
    await team.approved(worker, leave.id, "2026-12-01");
    const asked = (input: { today?: string; year?: number }, utc: string) =>
      resultOf<Result>(
        team
          .toolsFor([worker], utc)
          .run("get_worker_leave", { worker: worker.id, ...input }),
      );

    // 20:00 on 31 December in Bogotá is 01:00 on 1 January in UTC.
    const bogota = await asked({ today: "2026-12-31" }, "2027-01-01");
    expect(bogota).toMatchObject({ leaveYears: [{ year: 2026 }] });
    expect(bogota.balances.items).toEqual([
      expect.objectContaining({ taken: 0, booked: 1 }),
    ]);
    // Left out, today is UTC's: the next Leave year.
    expect(await asked({}, "2027-01-01")).toMatchObject({
      leaveYears: [{ year: 2027 }],
    });

    // 09:00 on 1 January in Auckland is 20:00 on 31 December in UTC.
    expect(await asked({ today: "2027-01-01" }, "2026-12-31")).toMatchObject({
      leaveYears: [{ year: 2027 }],
    });
    const auckland = await asked(
      { today: "2027-01-01", year: 2026 },
      "2026-12-31",
    );
    expect(auckland.balances.items).toEqual([
      expect.objectContaining({ taken: 1, booked: 0 }),
    ]);
  });

  it("refuses a today that could be no User's, the same whoever the Worker is", async () => {
    const [theirs, notTheirs] = [await team.aWorker(), await team.aWorker()];
    const tools = team.toolsFor([theirs], today);
    for (const worker of [theirs, notTheirs]) {
      for (const far of ["2026-06-13", "2026-06-17"]) {
        expect(
          await tools.run("get_worker_leave", {
            worker: worker.id,
            today: far,
          }),
        ).toEqual({
          status: 200,
          refusal: {
            reason: "refused",
            message:
              "`today` is the User's today, the date on their latest message or, if it has none, their own date as best you know it, which is never more than a day from 2026-06-15, today in UTC. Give that date, or leave `today` out.",
          },
        });
      }
    }
  });

  it("finds no Worker the User isn't an Approver of, and takes an id, never a name", async () => {
    const [theirs, notTheirs] = [await team.aWorker(), await team.aWorker()];
    const tools = team.toolsFor([theirs], today);
    const noSuchWorker = {
      status: 200,
      refusal: {
        reason: "not_found",
        message: "No such Worker among those the User can see.",
      },
    };

    expect(
      await tools.run("get_worker_leave", { worker: notTheirs.id }),
    ).toEqual(noSuchWorker);
    expect(
      await tools.run("get_worker_leave", {
        worker: "01KE5Q8600NOSUCHWORKER0000",
      }),
    ).toEqual(noSuchWorker);
    expect(
      await tools.run("get_worker_leave", { worker: theirs.name }),
    ).toEqual({
      status: 200,
      refusal: {
        reason: "invalid_input",
        message: expect.stringContaining("The input doesn't fit"),
      },
    });
  });

  it("answers for an Archived Worker, saying they're Archived", async () => {
    const worker = await team.aWorker();
    await team.archived(worker);

    const found = await resultOf<{ worker: unknown }>(
      team
        .toolsFor([worker], today)
        .run("get_worker_leave", { worker: worker.id }),
    );
    expect(found.worker).toEqual({
      id: worker.id,
      name: worker.name,
      archived: true,
      link: `/time/team/${worker.id}`,
    });
  });

  it("sends the User to their own Tool for their own Worker: nobody is their own Approver", async () => {
    const [own, other] = [await team.aWorker(), await team.aWorker()];
    const answered = await team
      .toolsFor([other], today, own)
      .run("get_worker_leave", { worker: own.id });
    expect(answered).toEqual({
      status: 200,
      refusal: {
        reason: "refused",
        message:
          "That is the User's own Worker, and nobody is their own Approver. Use get_my_time_off for their own Time off.",
      },
    });
  });

  it("refuses a User with nobody to approve for", async () => {
    const worker = await team.aWorker();
    expect(
      await team
        .toolsFor([], today)
        .run("get_worker_leave", { worker: worker.id }),
    ).toEqual(nobodyToApproveFor);
  });

  it("says of a request waiting for another who it waits for, who approved it so far, and that the User couldn't decide it", async () => {
    const worker = await team.aWorker();
    await team.onAccountWith(worker, [
      { approvers: [{ kind: "workforce_manager" }] },
      { approvers: [{ kind: "hr_manager" }] },
    ]);
    const { id } = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-06" },
      today,
    );
    await team.approved(worker, id, today);
    const leaveFor = async (tools: ReturnType<typeof team.toolsFor>) =>
      (
        await resultOf<Result>(
          tools.run("get_worker_leave", { worker: worker.id }),
        )
      ).leave.items;
    const itsApprovals = {
      state: "requested",
      waitsForText: "an HR manager",
      approvedBy: { total: 1, items: [{ name: "Alice" }] },
    };

    expect(await leaveFor(team.toolsFor([worker], today))).toEqual([
      expect.objectContaining({ ...itsApprovals, canDecide: false }),
    ]);
    expect(
      await leaveFor(team.toolsAsApprover(worker, "hr_manager", today)),
    ).toEqual([expect.objectContaining({ ...itsApprovals, canDecide: true })]);
  });

  it("stays under 16 KB with every list full, of Types with the longest names", async () => {
    // 24 more Leave Types, to make 25, each with a name as long as one may be.
    let last = annual;
    for (let index = 0; index < 24; index++) {
      last = await team.offered(
        `${String(index).padStart(2, "0")} ${"字".repeat(77)}`,
        "leave",
        {
          approval: true,
          backdating: "none",
          counting: { per: "leaveYear", allowance: 40, carryOver: noCarryOver },
        },
      );
    }
    const worker = await team.aWorker();
    await team.daysAdded(worker, last.id, {
      from: "2026-09-01",
      count: 26,
      on: today,
    });
    await team.longNamed(worker, 400);

    const ran = await team
      .toolsFor([worker], today)
      .run("get_worker_leave", { worker: worker.id });
    const result = await resultOf<Result>(Promise.resolve(ran));

    expect(result.types).toMatchObject({ total: 25 });
    expect(result.types.items).toHaveLength(25);
    // All but a few, as each request says who it waits for.
    expect(result.balances).toMatchObject({ total: 25 });
    expect(result.balances.items.length).toBeGreaterThan(18);
    expect(result.leave).toMatchObject({ total: 26 });
    expect(result.leave.items).toHaveLength(25);
    if (!("bytes" in ran)) throw new Error("No result");
    expect(ran.bytes).toBeLessThan(resultLimitBytes);
  });
});
