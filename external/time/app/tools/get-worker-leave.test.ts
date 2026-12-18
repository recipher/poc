// @vitest-environment node
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver } from "../lib/policies.ts";
import {
  leaveOnly,
  nobodyToApproveFor,
  resultOf,
  teamFixtures,
} from "../test/team.ts";

const team = await teamFixtures();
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
    const worker = team.aWorker();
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
      leaveYear: { year: 2026, firstDay: "2026-01-01", lastDay: "2026-12-31" },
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
    const worker = team.aWorker();
    await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-07" },
      today,
    );
    const tools = team.toolsFor([worker], today);
    const asked = () => tools.run("get_worker_leave", { worker: worker.id });
    const before = JSON.stringify(await asked());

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

    const after = await asked();
    expect(JSON.stringify(after)).toBe(before);
    const result = await resultOf<Result>(Promise.resolve(after));
    expect(result.note).toBe(leaveOnly);
    expect(result.leave.total).toBe(1);
    expect(result.balances.total).toBe(1);
    for (const name of ["Sickness", "Maternity", sickness.id, maternity.id]) {
      expect(before).not.toContain(name);
    }
  });

  it("returns another Leave year when asked for one, and says Leave was Declined without the reason", async () => {
    const worker = team.aWorker();
    const declined = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2027-02-01", lastDay: "2027-02-05" },
      today,
    );
    const decided = await team.approver.decideTimeOff(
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
      leaveYear: { year: 2027, firstDay: "2027-01-01", lastDay: "2027-12-31" },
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

  it("finds no Worker the User isn't an Approver of, and takes an id, never a name", async () => {
    const [theirs, notTheirs] = [team.aWorker(), team.aWorker()];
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

  it("sends the User to their own Tool for their own Worker: nobody is their own Approver", async () => {
    const [own, other] = [team.aWorker(), team.aWorker()];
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
    const worker = team.aWorker();
    expect(
      await team
        .toolsFor([], today)
        .run("get_worker_leave", { worker: worker.id }),
    ).toEqual(nobodyToApproveFor);
  });

  it("stays under 16 KB with every list full, of Types with the longest names", async () => {
    // 24 more Leave Types, to make 25, each with a name as long as one may be.
    let last = annual;
    for (let index = 0; index < 24; index++) {
      last = await team.offered(
        `${String(index).padStart(2, "0")} ${"n".repeat(77)}`,
        "leave",
        {
          approval: true,
          backdating: "none",
          counting: { per: "leaveYear", allowance: 40, carryOver: noCarryOver },
        },
      );
    }
    const worker = team.aWorker();
    await team.daysAdded(worker, last.id, {
      from: "2026-09-01",
      count: 26,
      on: today,
    });
    await team.longNamed(worker, 100);

    const ran = await team
      .toolsFor([worker], today)
      .run("get_worker_leave", { worker: worker.id });
    const result = await resultOf<Result>(Promise.resolve(ran));

    expect(result.types).toMatchObject({ total: 25 });
    expect(result.types.items).toHaveLength(25);
    expect(result.balances).toMatchObject({ total: 25 });
    expect(result.balances.items).toHaveLength(25);
    expect(result.leave).toMatchObject({ total: 26 });
    expect(result.leave.items).toHaveLength(25);
    if (!("bytes" in ran)) throw new Error("No result");
    expect(ran.bytes).toBeLessThan(resultLimitBytes);
  });
});
