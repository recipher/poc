// @vitest-environment node
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver } from "../lib/policies.ts";
import {
  anyApprover,
  leaveOnly,
  nobodyToApproveFor,
  resultOf,
  toolFixtures,
} from "../test/tool-fixtures.ts";

const team = await toolFixtures();
const today = "2026-06-15";

let annual: { id: string };
let sickness: { id: string };
let maternity: { id: string };

beforeAll(async () => {
  ({ annual, sickness, maternity } = await team.offerTypes());
});

interface Found {
  total: number;
  workers: number;
  leave: { worker: { id: string } }[];
}

const inJuly = { from: "2026-07-06", to: "2026-07-17" };

describe("find_team_leave", () => {
  it("returns who's on Leave between two dates among the Workers the User is an Approver of, by first day", async () => {
    const [first, second, notTheirs] = [
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
    ];
    // Requested: Wednesday 8 from the afternoon to Friday 10 July.
    const requested = await team.added(
      first,
      {
        typeId: annual.id,
        firstDay: "2026-07-08",
        lastDay: "2026-07-10",
        startsAfternoon: true,
      },
      today,
    );
    // Approved: Friday 3 to Tuesday 7 July, which starts before `from`.
    const approved = await team.added(
      second,
      { typeId: annual.id, firstDay: "2026-07-03", lastDay: "2026-07-07" },
      today,
    );
    await team.approved(second, approved.id, today);
    // After `to`, and another's the User isn't an Approver of.
    await team.added(
      first,
      { typeId: annual.id, firstDay: "2026-07-20", lastDay: "2026-07-20" },
      today,
    );
    await team.added(
      notTheirs,
      { typeId: annual.id, firstDay: "2026-07-08", lastDay: "2026-07-08" },
      today,
    );

    const tools = team.toolsFor([first, second], today);

    expect(await resultOf(tools.run("find_team_leave", inJuly))).toEqual({
      note: leaveOnly,
      total: 2,
      page: 1,
      pages: 1,
      workers: 2,
      leave: [
        {
          worker: {
            id: second.id,
            name: second.name,
            link: `/time/team/${second.id}`,
          },
          type: "Annual leave",
          state: "approved",
          firstDay: "2026-07-03",
          lastDay: "2026-07-07",
          days: 3,
          link: `/time/team/${second.id}/time-off?timeoff=${approved.id}`,
        },
        {
          worker: {
            id: first.id,
            name: first.name,
            link: `/time/team/${first.id}`,
          },
          type: "Annual leave",
          state: "requested",
          firstDay: "2026-07-08",
          lastDay: "2026-07-10",
          startsAfternoon: true,
          days: 2.5,
          waitsForText: anyApprover,
          canDecide: true,
          link: `/time/team/${first.id}/time-off?timeoff=${requested.id}`,
        },
      ],
    });
  });

  it("leaves a Worker's Absence and Leave for an Arrival out completely: the result is what it would be had they never existed", async () => {
    const [worker, onlyOff] = [await team.aWorker(), await team.aWorker()];
    await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-07" },
      today,
    );
    const tools = team.toolsFor([worker, onlyOff], today);
    const before = JSON.stringify(await tools.run("find_team_leave", inJuly));

    // Sickness, Open Absence and maternity leave, each in the dates asked.
    await team.added(
      worker,
      { typeId: sickness.id, firstDay: "2026-07-09", lastDay: "2026-07-10" },
      "2026-07-10",
    );
    const open = await team.approver.addOpenAbsence(
      {
        workerId: onlyOff.id,
        typeId: sickness.id,
        firstDay: "2026-06-12",
        startsAfternoon: false,
      },
      today,
    );
    expect(open.ok).toBe(true);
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

    const after = await tools.run("find_team_leave", inJuly);
    expect(JSON.stringify(after)).toBe(before);
    expect(await resultOf(Promise.resolve(after))).toMatchObject({
      note: leaveOnly,
      total: 1,
      workers: 1,
    });
  });

  it("carries the same note when nobody is on Leave", async () => {
    const tools = team.toolsFor([await team.aWorker()], today);
    expect(await resultOf(tools.run("find_team_leave", inJuly))).toEqual({
      note: leaveOnly,
      total: 0,
      page: 1,
      pages: 1,
      workers: 0,
      leave: [],
    });
  });

  it("never returns the User's own Leave: nobody is their own Approver, an Administrator neither", async () => {
    const [own, other] = [await team.aWorker(), await team.aWorker()];
    await team.added(
      own,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-06" },
      today,
    );
    await team.added(
      other,
      { typeId: annual.id, firstDay: "2026-07-07", lastDay: "2026-07-07" },
      today,
    );

    const approver = await resultOf<{ leave: { worker: { id: string } }[] }>(
      team.toolsFor([other], today, own).run("find_team_leave", {
        from: "2026-07-06",
        to: "2026-07-07",
      }),
    );
    expect(approver.leave.map(({ worker }) => worker.id)).toEqual([other.id]);

    const administrator = await resultOf<{
      leave: { worker: { id: string } }[];
    }>(
      team.toolsForAdministrator(today, own).run("find_team_leave", {
        from: "2026-07-06",
        to: "2026-07-07",
      }),
    );
    const found = administrator.leave.map(({ worker }) => worker.id);
    expect(found).toContain(other.id);
    expect(found).not.toContain(own.id);
  });

  it("never returns or counts the User's own Leave while Time's Copy still holds their Worker's email before: FGA says whose the Worker is", async () => {
    const [own, other] = [await team.aWorker(), await team.aWorker()];
    await team.added(
      own,
      { typeId: annual.id, firstDay: "2026-08-03", lastDay: "2026-08-03" },
      today,
    );
    await team.added(
      other,
      { typeId: annual.id, firstDay: "2026-08-04", lastDay: "2026-08-04" },
      today,
    );
    await team.emailLags(own);
    const inAugust = { from: "2026-08-03", to: "2026-08-04" };

    const approver = await resultOf<Found>(
      team.toolsFor([other], today, own).run("find_team_leave", inAugust),
    );
    expect(approver).toMatchObject({ total: 1, workers: 1 });
    expect(approver.leave.map(({ worker }) => worker.id)).toEqual([other.id]);

    const administrator = await resultOf<Found>(
      team.toolsForAdministrator(today, own).run("find_team_leave", inAugust),
    );
    expect(administrator).toMatchObject({ total: 1, workers: 1 });
    expect(administrator.leave.map(({ worker }) => worker.id)).toEqual([
      other.id,
    ]);
  });

  it("leaves an Archived Worker's Leave out, as Team's who's off does", async () => {
    const [archived, other] = [await team.aWorker(), await team.aWorker()];
    await team.added(
      archived,
      { typeId: annual.id, firstDay: "2026-09-07", lastDay: "2026-09-07" },
      today,
    );
    await team.added(
      other,
      { typeId: annual.id, firstDay: "2026-09-08", lastDay: "2026-09-08" },
      today,
    );
    await team.archived(archived);

    const found = await resultOf<Found>(
      team
        .toolsFor([archived, other], today)
        .run("find_team_leave", { from: "2026-09-07", to: "2026-09-08" }),
    );
    expect(found).toMatchObject({ total: 1, workers: 1 });
    expect(found.leave.map(({ worker }) => worker)).toEqual([
      { id: other.id, name: other.name, link: `/time/team/${other.id}` },
    ]);
  });

  it("says who each request waits for, who approved it so far, an override as one, and whether the User could decide it", async () => {
    const worker = await team.aWorker();
    await team.onAccountWith(worker, [
      { approvers: [{ kind: "hr_team" }] },
      { approvers: [{ kind: "workforce_manager" }] },
      { approvers: [{ kind: "hr_manager" }, { kind: "account_owner" }] },
    ]);
    const { id } = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-10-05", lastDay: "2026-10-05" },
      today,
    );
    await team.overridden(worker, id, "Nobody covers them yet.", today);
    const october = { from: "2026-10-05", to: "2026-10-05" };
    const whereItIs = async (tools: ReturnType<typeof team.toolsFor>) => {
      const ran = await tools.run("find_team_leave", october);
      expect(JSON.stringify(ran)).not.toContain("Nobody covers");
      const { leave } = await resultOf<Found>(Promise.resolve(ran));
      const { waitsForText, approvedBy, canDecide } =
        leave[0] as unknown as Record<string, unknown>;
      return { waitsForText, approvedBy, canDecide };
    };
    const approvedBy = { total: 1, items: [{ name: "Alice", override: true }] };

    expect(await whereItIs(team.toolsFor([worker], today))).toEqual({
      waitsForText: "a Workforce manager",
      approvedBy,
      canDecide: true,
    });
    expect(await whereItIs(team.toolsForAdministrator(today))).toEqual({
      waitsForText: "a Workforce manager",
      approvedBy,
      canDecide: false,
    });
  });

  it("refuses a User with nobody to approve for, their own Worker's manager or not", async () => {
    const own = await team.aWorker();
    expect(
      await team.toolsFor([], today).run("find_team_leave", inJuly),
    ).toEqual(nobodyToApproveFor);
    expect(
      await team.toolsFor([], today, own).run("find_team_leave", inJuly),
    ).toEqual(nobodyToApproveFor);
  });

  it("refuses dates the wrong way round, and more than a year of them", async () => {
    const tools = team.toolsFor([await team.aWorker()], today);
    const invalid = {
      status: 200,
      refusal: {
        reason: "invalid_input",
        message: expect.stringContaining("The input doesn't fit"),
      },
    };
    expect(
      await tools.run("find_team_leave", {
        from: "2026-07-17",
        to: "2026-07-06",
      }),
    ).toEqual(invalid);
    expect(
      await tools.run("find_team_leave", {
        from: "2026-01-01",
        to: "2027-01-02",
      }),
    ).toEqual(invalid);
  });

  it("returns 25 a page with the exact total, under 16 KB with the longest Type name and a long Worker's name", async () => {
    const worker = await team.aWorker();
    const long = await team.offered("字".repeat(80), "leave", {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 40, carryOver: noCarryOver },
    });
    await team.daysAdded(worker, long.id, {
      from: "2026-09-01",
      count: 26,
      on: today,
    });
    await team.longNamed(worker, 400);
    const tools = team.toolsFor([worker], today);
    const autumn = { from: "2026-09-01", to: "2026-12-31" };

    const first = await tools.run("find_team_leave", autumn);
    expect(first).toMatchObject({
      status: 200,
      result: { total: 26, page: 1, pages: 2, workers: 1 },
    });
    if (!("bytes" in first)) throw new Error("No result");
    expect(first.bytes).toBeLessThan(resultLimitBytes);
    expect(
      (await resultOf<{ leave: unknown[] }>(Promise.resolve(first))).leave,
    ).toHaveLength(25);

    const second = await resultOf<{ leave: unknown[] }>(
      tools.run("find_team_leave", { ...autumn, page: 2 }),
    );
    expect(second).toMatchObject({ total: 26, page: 2, pages: 2 });
    expect(second.leave).toHaveLength(1);
  });
});
