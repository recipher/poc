// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";

// Leave years that start 6 months after each Worker's Start date with a
// Waiting period as long, as Japan's (ADR 0104): a first part year that
// gives nothing, as the Tools say it.

const team = await toolFixtures();
const today = "2026-06-15";

/** 10 days a Leave year after 6 months' wait, but for what `counting` sets. */
const waiting = (counting: Record<string, unknown> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 10,
    carryOver: noCarryOver,
    waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
    ...counting,
  },
});

let annual: { id: string };
let monthly: { id: string };
let inHours: { id: string };
let farOff: { id: string };
let worker: Worker;

/** A Worker who started on `startDate`. */
async function startedOn(startDate: string) {
  const made = await team.aWorker();
  await team.owner
    .updateTable("workerCopies")
    .set({ startDate })
    .where("id", "=", made.id)
    .execute();
  return made;
}

beforeAll(async () => {
  const { id } = await team.policies.defaultPolicy();
  await team.policies.setLeaveYear(id, { from: "startDate", months: 6 });
  annual = await team.offered("Annual leave", "leave", waiting());
  monthly = await team.offered(
    "Earned leave",
    "leave",
    waiting({ allowance: 12, accrual: "monthly" }),
  );
  inHours = await team.offered(
    "Study leave",
    "leave",
    waiting({ unit: "hours", allowance: 2400 }),
  );
  // Two years' wait, past a Step each year: the third's is after the next.
  farOff = await team.offered(
    "Long leave",
    "leave",
    waiting({
      allowance: 101,
      waitingPeriod: { length: 24, unit: "months", variant: "nothingUntilEnd" },
      steps: {
        countFrom: "reachedIn",
        list: [
          { months: 12, allowance: 102 },
          { months: 24, allowance: 103 },
          { months: 36, allowance: 104 },
        ],
      },
    }),
  );
  worker = await startedOn("2026-05-01");
});

interface Result {
  note?: string;
  balances: { items: ({ typeId: string } & Record<string, unknown>)[] };
}

const mine = (of: Worker, input = {}, on = today) =>
  resultOf<Result>(team.toolsForOwner(of, on).run("get_my_time_off", input));
const theirs = (of: Worker, input = {}, on = today) =>
  resultOf<Result>(
    team
      .toolsFor([of], on)
      .run("get_worker_leave", { worker: of.id, ...input }),
  );
const balanceOf = ({ balances }: Result, { id }: { id: string }) =>
  balances.items.find(({ typeId }) => typeId === id);

/** What `request_leave`'s card says to `worker`. */
async function cardOf(input: Record<string, unknown>) {
  const answered = await team
    .toolsForOwner(worker, today)
    .run("request_leave", input, { step: "propose" });
  if (answered.status !== 200 || !("proposal" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.proposal.summary;
}

describe.each([
  ["get_my_time_off", mine],
  ["get_worker_leave", theirs],
] as const)("%s, of a Leave year that gives nothing yet", (_, asked) => {
  it("gives when the first days are theirs and how many, in a field of its own, and says so in the note", async () => {
    const result = await asked(worker);

    expect(balanceOf(result, annual)).toMatchObject({
      leaveYear: { firstDay: "2025-11-01", lastDay: "2026-10-31" },
      entitlement: 0,
      left: 0,
      noneYet: { until: "2026-11-01", amount: 10 },
    });
    expect(result.note).toContain("`noneYet`");
  });

  it("marks one earned month by month from then, and says nothing of Accrual, as the card does", async () => {
    const balance = balanceOf(await asked(worker), monthly);

    expect(balance).toMatchObject({
      noneYet: { until: "2026-11-01", amount: 12, earnedMonthly: true },
    });
    expect(balance).not.toHaveProperty("accrual");
  });

  it("gives the amount in the Balance's own unit", async () => {
    expect(balanceOf(await asked(worker), inHours)).toMatchObject({
      unit: "minutes",
      noneYet: { until: "2026-11-01", amount: 2400 },
    });
  });

  it("gives only the date where the amount rests on a Step after the next", async () => {
    const result = await asked(worker);

    expect(balanceOf(result, farOff)).toMatchObject({
      noneYet: { until: "2028-05-01" },
    });
    expect(JSON.stringify(result)).not.toMatch(/\b10[34]\b/);
  });

  it("leaves it out once the days are theirs", async () => {
    const result = await asked(worker, {}, "2026-11-01");

    expect(balanceOf(result, annual)).toMatchObject({ left: 10 });
    expect(balanceOf(result, annual)).not.toHaveProperty("noneYet");
  });
});

describe("request_leave's card", () => {
  it("says when a part year's first days are theirs, still warning", async () => {
    expect(
      await cardOf({
        typeId: annual.id,
        firstDay: "2026-10-05",
        lastDay: "2026-10-06",
      }),
    ).toBe(
      "Annual leave, Mon 5 to Tue 6 Oct, 2 days. Goes to an Approver to approve or decline. No Annual leave until 1 Nov 2026, when 10 days are yours. That’s 2 days more Annual leave than will have been earned by 6 Oct. That’s 2 days more Annual leave than is left.",
    );
  });

  it("has a sentence for each Leave year a request crosses", async () => {
    expect(
      await cardOf({
        typeId: annual.id,
        firstDay: "2026-10-29",
        lastDay: "2026-11-03",
      }),
    ).toContain(
      "No Annual leave until 1 Nov 2026, when 10 days are yours. Leaves 8 days of Annual leave in the Leave year to 31 Oct 2027. That’s 2 days more Annual leave than will have been earned by 30 Oct. That’s 2 days more Annual leave than is left in the Leave year to 31 Oct 2026.",
    );
  });

  it("never says days earned month by month are all theirs on the first", async () => {
    expect(
      await cardOf({
        typeId: monthly.id,
        firstDay: "2026-10-05",
        lastDay: "2026-10-05",
      }),
    ).toContain(
      "No Earned leave until 1 Nov 2026, when 12 days start to be earned month by month.",
    );
  });
});
