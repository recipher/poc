// @vitest-environment node
import { describe, expect, it } from "vitest";

import { insertYearlyAddition } from "../data/yearly-additions.server.ts";
import { noCarryOver } from "../lib/policies.ts";
import { resultOf, toolFixtures } from "../test/tool-fixtures.ts";

// A Worker's Yearly addition (ADR 0124) in the Tools' figures.

const team = await toolFixtures();
const today = "2026-06-15";

const annual = await team.offered("Annual leave", "leave", {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
});
const worker = await team.aWorker();
await team.db.transaction().execute((trx) =>
  insertYearlyAddition(
    trx,
    {
      workerId: worker.id,
      typeId: annual.id,
      country: "TO",
      days: 5,
      firstYearStart: "2026-01-01",
      lastYearStart: null,
      reason: "Extra days by law",
    },
    team.alice,
  ),
);

interface Result {
  balances: { items: Record<string, unknown>[] };
}

describe.each([
  [
    "get_my_time_off",
    () => team.toolsForOwner(worker, today).run("get_my_time_off", {}),
  ],
  [
    "get_worker_leave",
    () =>
      team
        .toolsFor([worker], today)
        .run("get_worker_leave", { worker: worker.id }),
  ],
] as const)("%s, of a Worker with a Yearly addition", (_, asked) => {
  it("counts it in the Entitlement and in what's left", async () => {
    const { balances } = await resultOf<Result>(asked());
    expect(balances.items).toMatchObject([
      { typeId: annual.id, entitlement: 25, left: 25 },
    ]);
  });
});
