// @vitest-environment node
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver } from "../lib/policies.ts";
import {
  requestsLeaveOnly,
  nobodyToApproveFor,
  resultOf,
  toolFixtures,
} from "../test/tool-fixtures.ts";

const team = await toolFixtures();
const today = "2026-06-15";

const byManagerThenHr = [
  { approvers: [{ kind: "workforce_manager" }] },
  { approvers: [{ kind: "hr_manager" }] },
];

let annual: { id: string };
let sickness: { id: string };
let maternity: { id: string };

beforeAll(async () => {
  ({ annual, sickness, maternity } = await team.offerTypes());
});

describe("find_leave_requests", () => {
  it("returns the requests waiting for the User to decide, by first day, each with its link into Team", async () => {
    const [first, second, notTheirs] = [
      await team.aWorker(),
      await team.aWorker(),
      await team.aWorker(),
    ];
    const later = await team.added(
      first,
      { typeId: annual.id, firstDay: "2026-08-03", lastDay: "2026-08-07" },
      today,
    );
    const sooner = await team.added(
      second,
      {
        typeId: annual.id,
        firstDay: "2026-07-06",
        lastDay: "2026-07-06",
        endsMorning: true,
      },
      today,
    );
    // Already decided, and another's the User isn't an Approver of.
    const decided = await team.added(
      first,
      { typeId: annual.id, firstDay: "2026-09-07", lastDay: "2026-09-07" },
      today,
    );
    await team.approved(first, decided.id, today);
    await team.added(
      notTheirs,
      { typeId: annual.id, firstDay: "2026-07-08", lastDay: "2026-07-08" },
      today,
    );

    const tools = team.toolsFor([first, second], today);

    expect(await resultOf(tools.run("find_leave_requests", {}))).toEqual({
      note: requestsLeaveOnly,
      total: 2,
      page: 1,
      pages: 1,
      link: "/time/team?list=requests",
      requests: [
        {
          worker: {
            id: second.id,
            name: second.name,
            link: `/time/team/${second.id}`,
          },
          type: "Annual leave",
          firstDay: "2026-07-06",
          lastDay: "2026-07-06",
          endsMorning: true,
          days: 0.5,
          link: `/time/team/${second.id}/time-off?timeoff=${sooner.id}`,
        },
        {
          worker: {
            id: first.id,
            name: first.name,
            link: `/time/team/${first.id}`,
          },
          type: "Annual leave",
          firstDay: "2026-08-03",
          lastDay: "2026-08-07",
          days: 5,
          link: `/time/team/${first.id}/time-off?timeoff=${later.id}`,
        },
      ],
    });
  });

  it("leaves a request for an Arrival's Leave, and Absence, out completely: the result is what it would be had they never existed", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-07" },
      today,
    );
    const tools = team.toolsFor([worker], today);
    const before = JSON.stringify(await tools.run("find_leave_requests", {}));

    // Maternity leave awaits a decision too; sickness is only recorded.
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
    await team.added(
      worker,
      { typeId: sickness.id, firstDay: "2026-06-11", lastDay: "2026-06-12" },
      today,
    );

    const after = await tools.run("find_leave_requests", {});
    expect(JSON.stringify(after)).toBe(before);
    expect(await resultOf(Promise.resolve(after))).toMatchObject({
      note: requestsLeaveOnly,
      total: 1,
    });
  });

  it("carries the same note when nothing is waiting", async () => {
    const tools = team.toolsFor([await team.aWorker()], today);
    expect(await resultOf(tools.run("find_leave_requests", {}))).toEqual({
      note: requestsLeaveOnly,
      total: 0,
      page: 1,
      pages: 1,
      link: "/time/team?list=requests",
      requests: [],
    });
  });

  it("never returns the User's own request, which isn't theirs to decide", async () => {
    const [own, other] = [await team.aWorker(), await team.aWorker()];
    await team.added(
      own,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-06" },
      today,
    );
    const theirs = await team.added(
      other,
      { typeId: annual.id, firstDay: "2026-07-07", lastDay: "2026-07-07" },
      today,
    );

    const found = await resultOf<{ total: number; requests: unknown[] }>(
      team.toolsFor([other], today, own).run("find_leave_requests", {}),
    );
    expect(found.total).toBe(1);
    expect(found.requests).toEqual([
      expect.objectContaining({
        link: `/time/team/${other.id}/time-off?timeoff=${theirs.id}`,
      }),
    ]);
  });

  it("never returns or counts the User's own request while Time's Copy still holds their Worker's email before: FGA says whose the Worker is", async () => {
    const [own, other] = [await team.aWorker(), await team.aWorker()];
    await team.added(
      own,
      { typeId: annual.id, firstDay: "2026-08-03", lastDay: "2026-08-03" },
      today,
    );
    const theirs = await team.added(
      other,
      { typeId: annual.id, firstDay: "2026-08-04", lastDay: "2026-08-04" },
      today,
    );
    await team.emailLags(own);

    const found = await resultOf<{ total: number; requests: unknown[] }>(
      team.toolsFor([other], today, own).run("find_leave_requests", {}),
    );
    expect(found.total).toBe(1);
    expect(found.requests).toEqual([
      expect.objectContaining({
        link: `/time/team/${other.id}/time-off?timeoff=${theirs.id}`,
      }),
    ]);
  });

  it("says a request is an Archived Worker's, where one is still waiting, as Team counts it", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-09-07", lastDay: "2026-09-07" },
      today,
    );
    await team.archived(worker);

    const found = await resultOf<{ total: number; requests: unknown[] }>(
      team.toolsFor([worker], today).run("find_leave_requests", {}),
    );
    expect(found.total).toBe(1);
    expect(found.requests).toEqual([
      expect.objectContaining({
        worker: {
          id: worker.id,
          name: worker.name,
          archived: true,
          link: `/time/team/${worker.id}`,
        },
      }),
    ]);
  });

  it("lists only what the User could decide now, saying who has approved it so far", async () => {
    const worker = await team.aWorker();
    await team.onAccountWith(worker, byManagerThenHr);
    const waiting = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-06" },
      today,
    );
    const others = await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-07", lastDay: "2026-07-07" },
      today,
    );
    await team.approved(worker, waiting.id, today);
    const found = (tools: ReturnType<typeof team.toolsFor>) =>
      resultOf<{ total: number; requests: { link: string }[] }>(
        tools.run("find_leave_requests", {}),
      );

    // An HR manager alone, who isn't Alice.
    const hr = await found(team.toolsAsApprover(worker, "hr_manager", today));
    expect(hr).toMatchObject({
      total: 1,
      requests: [
        {
          approvedBy: { total: 1, items: [{ name: "Alice" }] },
          link: expect.stringContaining(waiting.id),
        },
      ],
    });
    // As it's theirs to decide, the roles it waits for go unsaid.
    expect(hr.requests[0]).not.toHaveProperty("waitsForText");
    const manager = await found(team.toolsFor([worker], today));
    expect(manager.total).toBe(1);
    expect(manager.requests[0]!.link).toContain(others.id);
  });

  it("counts none that an Administrator could only override, and says where Team lists those nobody else can decide, with no number", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: annual.id, firstDay: "2026-07-06", lastDay: "2026-07-06" },
      today,
    );

    const found = await resultOf<{ note: string }>(
      team.toolsForAdministrator(today).run("find_leave_requests", {}),
    );

    expect(found).toMatchObject({
      total: 0,
      link: "/time/team?list=requests",
      requests: [],
    });
    expect(found.note).toBe(
      `${requestsLeaveOnly} Requests that nobody else can decide aren't counted here: Team's Requests lists them for an Administrator under “Nobody else can decide”, at this result's \`link\`. Say both that they aren't counted and where they're listed, and never that nothing needs an Administrator.`,
    );
  });

  it("refuses a User with nobody to approve for", async () => {
    expect(
      await team.toolsFor([], today).run("find_leave_requests", {}),
    ).toEqual(nobodyToApproveFor);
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

    const first = await tools.run("find_leave_requests", {});
    expect(first).toMatchObject({
      status: 200,
      result: { total: 26, page: 1, pages: 2 },
    });
    if (!("bytes" in first)) throw new Error("No result");
    expect(first.bytes).toBeLessThan(resultLimitBytes);
    expect(
      (await resultOf<{ requests: unknown[] }>(Promise.resolve(first)))
        .requests,
    ).toHaveLength(25);

    const second = await resultOf<{ requests: unknown[] }>(
      tools.run("find_leave_requests", { page: 2 }),
    );
    expect(second).toMatchObject({ total: 26, page: 2, pages: 2 });
    expect(second.requests).toHaveLength(1);
  });

  it("only reads: Time offers the Assistant nothing that decides a request", async () => {
    const listed = await team.toolsFor([await team.aWorker()], today).list();
    if (listed.status !== 200) throw new Error(`Answered ${listed.status}.`);
    expect(
      listed.tools.find(({ name }) => name === "find_leave_requests"),
    ).toMatchObject({ kind: "reads" });
    expect(
      listed.tools.filter(({ name }) => /decide|approve|decline/.test(name)),
    ).toEqual([]);
  });
});
