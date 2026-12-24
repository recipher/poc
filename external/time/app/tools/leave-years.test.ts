// @vitest-environment node
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { makeCarryOvers } from "../data/carry-overs.server.ts";
import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";

// Leave years as the Tools name them: by their dates, each Balance saying
// which it belongs to, where one `year` names two (ADR 0106). 2026, from 1
// January, closed; then the Leave year moved to 1 April, so the one from 1
// April 2026 counts only from 1 January to 31 March 2027.

const team = await toolFixtures();
const today = "2027-02-01";

/** A Leave Type of `allowance` days, 5 carrying for 3 months, since 2026. */
async function offered(name: string, allowance: number) {
  const added = await team.policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  const { id } = await team.policies.defaultPolicy();
  await team.policies.setPolicyType(
    id,
    added.value.id,
    {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        allowance,
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    "2026-01-01",
  );
  return added.value;
}

let worker: Worker;
let annual: { id: string };
let study: { id: string };

const movesTo = async (month: number) => {
  const { id } = await team.policies.defaultPolicy();
  await team.policies.setLeaveYear(id, { day: 1, month });
};

beforeAll(async () => {
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    team.owner,
  );
  annual = await offered("Annual leave", 25);
  study = await offered("Study leave", 5);
  worker = await team.aWorker();
  await makeCarryOvers(team.db, "2027-01-05");
  await movesTo(4);
});

interface Result {
  leaveYears: Record<string, unknown>[];
  balances: { items: Record<string, unknown>[] };
}

const mine = (input = {}, on = today) =>
  resultOf<Result>(
    team.toolsForOwner(worker, on).run("get_my_time_off", input),
  );
const theirs = (input = {}, on = today) =>
  resultOf<Result>(
    team
      .toolsFor([worker], on)
      .run("get_worker_leave", { worker: worker.id, ...input }),
  );

const closed = { firstDay: "2026-01-01", lastDay: "2026-12-31" };
const cutDown = { firstDay: "2027-01-01", lastDay: "2027-03-31" };
const why = (whose: string) =>
  `When the start of ${whose} Leave year moved, this Leave year was cut down to start the day after the last one that had ended, 1 Jan 2027. That leaves part of the Allowance.`;

describe.each([
  ["get_my_time_off", mine, "your"],
  ["get_worker_leave", theirs, "their"],
] as const)("%s, where one `year` names two Leave years", (_, asked, whose) => {
  it("lists both by their dates, the cut-down one saying why", async () => {
    expect((await asked()).leaveYears).toEqual([
      { name: "2026", year: 2026, ...closed },
      {
        name: "1 Jan 2027 – 31 Mar 2027",
        year: 2026,
        ...cutDown,
        cutDown: why(whose),
      },
    ]);
  });

  it("gives each Balance the Leave year it belongs to", async () => {
    const { items } = (await asked()).balances;
    expect(
      items
        .filter(({ typeId }) => typeId === annual.id)
        .map(({ leaveYear, entitlement }) => ({ leaveYear, entitlement })),
    ).toEqual([
      { leaveYear: closed, entitlement: 25 },
      // 90 of 365 days, 6.5, and the 5 carried into it.
      { leaveYear: cutDown, entitlement: 11.5 },
    ]);
    expect(items.filter(({ typeId }) => typeId === study.id)).toHaveLength(2);
  });

  it("names a Leave year of its own by its dates, however whole", async () => {
    expect((await asked({ year: 2027 })).leaveYears).toEqual([
      {
        name: "1 Apr 2027 – 31 Mar 2028",
        year: 2027,
        firstDay: "2027-04-01",
        lastDay: "2028-03-31",
      },
    ]);
  });
});

// Last: it moves the Leave year again.
describe("request_leave's card", () => {
  it("names the Leave year carried days were left in by its last day", async () => {
    await makeCarryOvers(team.db, "2027-04-05");
    await movesTo(1);
    await makeCarryOvers(team.db, "2028-01-05");
    const answered = await team.toolsForOwner(worker, "2028-02-01").run(
      "request_leave",
      {
        typeId: annual.id,
        firstDay: "2028-02-07",
        lastDay: "2028-02-08",
      },
      { step: "propose" },
    );
    // The 6.5 of 1 January to 31 March 2027 passed through the next.
    expect(answered).toMatchObject({
      proposal: {
        summary: expect.stringContaining(
          "2 from carried from the year to 31 Mar 2027 (use by 31 Mar): 6.5 → 4.5 left",
        ) as string,
      },
    });
  });
});
