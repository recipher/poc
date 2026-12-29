// @vitest-environment node
import { describe, expect, it } from "vitest";

import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { resultOf, toolFixtures } from "../test/tool-fixtures.ts";

// A Leave year its Policy gives leavers whole, as the Tools say it.

const team = await toolFixtures();
const today = "2026-06-15";

const yearly = (
  of: Partial<TypeSettings["counting"] & { per: "leaveYear" }> = {},
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver, ...of },
});

const annual = await team.offered(
  "Annual leave",
  "leave",
  yearly({ wholeLastYearFrom: "second" }),
);
const study = await team.offered("Study leave", "leave", yearly());
const worker = await team.aWorker();
await team.owner
  .updateTable("workerCopies")
  .set({ leavingDate: "2026-06-30" })
  .where("id", "=", worker.id)
  .execute();

interface Result {
  balances: { items: ({ typeId: string } & Record<string, unknown>)[] };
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
] as const)("%s, of a leaver", (_, asked) => {
  it("gives the figure the page does, and why the Leaving date doesn't cut it down", async () => {
    const { balances } = await resultOf<Result>(asked());
    const balanceOf = ({ id }: { id: string }) =>
      balances.items.find(({ typeId }) => typeId === id);

    expect(balanceOf(annual)).toMatchObject({
      entitlement: 20,
      left: 20,
      givenWhole:
        "The Policy gives leavers the whole last Leave year, so the Leaving date, 30 Jun 2026, doesn’t cut it down.",
    });
    expect(balanceOf(study)).toMatchObject({ entitlement: 10, left: 10 });
    expect(balanceOf(study)).not.toHaveProperty("givenWhole");
  });
});
