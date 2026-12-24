// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import tools from "./tools.json";

// Leave for an Occasion (ADR 0103) as the Tools give it: by its Type's
// name alone, never what it's for or its date.

const team = await toolFixtures();
const today = "2026-06-15";
const secret = "2026-04-23";
let caring: { id: string };
let worker: Worker;
let occasionId: string;

beforeAll(async () => {
  caring = await team.offered("Caring leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "occasion",
      unit: "weeks",
      proRate: false,
      gives: { allowance: 2, deadline: null, mostBlocks: null },
    },
  });
  worker = await team.aWorker();
  const added = await team.added(
    worker,
    {
      typeId: caring.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-12",
      newOccasion: { date: secret },
    },
    today,
  );
  occasionId = added.occasionId!;
});

/** Fails if `result` says anything of what the leave is for. */
function saysNothing(result: unknown) {
  const said = JSON.stringify(result);
  expect(said).not.toContain(occasionId);
  expect(said).not.toContain(secret);
  expect(said).not.toMatch(/occasion|\bcase\b/i);
}

describe("leave for an Occasion", () => {
  it.each([
    ["find_team_leave", { from: "2026-07-06", to: "2026-07-17" }, "leave"],
    ["find_leave_requests", {}, "requests"],
  ])("is given by %s with its Type's name", async (tool, input, list) => {
    const result = await resultOf(
      team.toolsFor([worker], today).run(tool, input),
    );

    expect(result[list]).toMatchObject([
      { type: "Caring leave", days: 7, inCalendarDays: true },
    ]);
    saysNothing(result);
  });

  it("is given by get_worker_leave with its Type, and no Balance", async () => {
    const result = await resultOf(
      team
        .toolsFor([worker], today)
        .run("get_worker_leave", { worker: worker.id }),
    );

    expect(result).toMatchObject({
      types: { items: [{ id: caring.id, name: "Caring leave" }] },
      balances: { total: 0 },
      leave: { items: [{ typeId: caring.id, days: 7, inCalendarDays: true }] },
    });
    saysNothing(result);
  });

  it("is given by get_my_time_off with no Balance, its Type saying what's left is on the page, with the link", async () => {
    const result = await resultOf(
      team.toolsForOwner(worker, today).run("get_my_time_off", {}),
    );

    expect(result).toMatchObject({
      link: "/time/my-time-off/2026",
      types: {
        items: [{ id: caring.id, name: "Caring leave", leftInMyTimeOff: true }],
      },
      balances: { total: 0 },
      timeOff: { items: [{ typeId: caring.id, days: 7 }] },
    });
    saysNothing(result);
  });

  it("is in calendar days where its Type counts in them", async () => {
    const marriage = await team.offered("Marriage leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "occasion",
        unit: "calendarDays",
        proRate: false,
        gives: { allowance: 15, deadline: null, mostBlocks: null },
      },
    });
    const married = await team.aWorker();
    await team.added(
      married,
      {
        typeId: marriage.id,
        firstDay: "2026-07-10",
        lastDay: "2026-07-24",
        newOccasion: { date: secret },
      },
      today,
    );
    const items = [{ days: 15, inCalendarDays: true }];

    expect(
      await resultOf(
        team
          .toolsFor([married], today)
          .run("get_worker_leave", { worker: married.id }),
      ),
    ).toMatchObject({ leave: { items } });
    expect(
      await resultOf(
        team.toolsForOwner(married, today).run("get_my_time_off", {}),
      ),
    ).toMatchObject({ timeOff: { items } });
  });

  it("isn't named as one in any Tool's description", () => {
    saysNothing(tools);
  });
});
