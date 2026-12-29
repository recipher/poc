// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import {
  type Counting,
  noCarryOver,
  type PerLeaveYear,
} from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";

// Where Holidays' Working weeks (ADR 0122) meet Types in calendar days
// (ADR 0119): their Time off counts the same whatever the Working week, and
// amounts kept in Working days convert by how many days it has. Each case
// takes its own Country.

const team = await toolFixtures();
const { db, approver, alice, time } = team;
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const { id: base } = await policies.defaultPolicy();
await policies.setLeaveYear(base, { day: 1, month: 1 });
const today = "2027-03-15";

type Country = "IL" | "MX" | "NP";

/** A Worker of `country`, with no Working pattern. */
async function workerIn(country: Country): Promise<Worker> {
  const worker = await team.aWorker();
  await team.owner
    .updateTable("workerCopies")
    .set({ country })
    .where("id", "=", worker.id)
    .execute();
  return { ...worker, country } as Worker;
}

let received = 0;
/** Holidays announces that `country` works `days`. */
async function announced(country: Country, days: number[]) {
  const count = String((received += 1)).padStart(3, "0");
  const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
  await receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Working week announced",
      detail: {
        id: `01KH00000000000000000WE${count}`,
        by,
        workingWeek: {
          id: `01KH00000000000000000WW${count}`,
          country,
          days,
          removed: false,
          version: received,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    } as Parameters<typeof receive>[1],
    today,
  );
}

const perYear = (of: Partial<PerLeaveYear> = {}): PerLeaveYear => ({
  per: "leaveYear",
  unit: "days",
  allowance: 30,
  carryOver: noCarryOver,
  ...of,
});
const perRolling = (unit: "days" | "calendarDays"): Counting => ({
  per: "rolling",
  unit,
  allowance: 120,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: false,
});

/** Has the Type count by `counting`, since June 2026 unless said. */
async function countsBy(typeId: string, counting: Counting, on = "2026-06-15") {
  const set = await policies.setPolicyType(
    base,
    typeId,
    { approval: false, backdating: "unlimited", counting },
    on,
  );
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
}
async function offered(name: string, counting: Counting) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error("The Type was refused");
  await countsBy(added.value.id, counting);
  return added.value.id;
}

const pageOf = async (worker: Worker) =>
  (
    await workerYearOf(
      contextOf(time, { policies, timeOff: approver, today }),
      new Request("http://time.test/team/x/time-off/2027"),
      { workerId: worker.id, year: "2027", path: "/team/x/time-off" },
    )
  ).view;

describe("a Country's Working week, for a Type in calendar days", () => {
  it.each([
    ["every day", undefined, 7],
    [
      "every day but the rest day, a Working day there or not",
      { days: "exceptHolidaysAndRestDay", restDay: 7 },
      6,
    ],
  ] as const)(
    "leaves Time off that counts %s as it was when it changes",
    async (named, dayCount, days) => {
      const typeId = await offered(
        `Counts ${named}`,
        perYear({ unit: "calendarDays", ...(dayCount && { dayCount }) }),
      );
      await announced("IL", [1, 2, 3, 4, 5]);
      const worker = await workerIn("IL");
      const { id } = await team.added(
        worker,
        { typeId, firstDay: "2027-08-02", lastDay: "2027-08-08" },
        today,
      );

      await announced("IL", [1, 2, 3, 4, 7]);

      const own = await approver.ownTimeOff(worker.id, id, today);
      expect(own!.timeOff.days).toBe(days);
      expect(own!.history).toHaveLength(1);
    },
  );

  it("converts Adjustments and Carry-overs by how many days it has", async () => {
    const carryOver = {
      ...noCarryOver,
      tiers: [{ cap: 5, expiryMonths: null }],
    } satisfies PerLeaveYear["carryOver"];
    const typeId = await offered("Yearly", perYear({ carryOver }));
    const rolling = await offered("Rolling", perRolling("days"));
    const [five, six] = [await workerIn("MX"), await workerIn("NP")];
    await announced("NP", [1, 2, 3, 4, 5, 7]);
    await makeCarryOvers(db, "2027-01-05");
    const reason = "Because";
    for (const { id: workerId } of [five, six]) {
      const made = [
        await entitlements.addAdjustment(
          { workerId, typeId, days: 5, reason, leaveYear: "this" },
          today,
        ),
        await entitlements.addRollingAdjustment({
          workerId,
          typeId: rolling,
          date: today,
          unit: "days",
          amount: 5,
          reason,
        }),
      ];
      expect(made.map(({ ok }) => ok)).toEqual([true, true]);
    }

    await countsBy(typeId, perYear({ unit: "calendarDays", carryOver }), today);
    await countsBy(rolling, perRolling("calendarDays"), today);

    const amounts = async (worker: Worker) => {
      const { balances, rollingCards } = await pageOf(worker);
      const { entitlement } = balances.find(
        ({ type, year }) => type.id === typeId && year === 2027,
      )!;
      return {
        carried: entitlement.carryOvers?.map(({ days }) => days),
        yearly: entitlement.days,
        rolling: rollingCards.find((card) => card.typeId === rolling)!
          .entitlement,
      };
    };
    // Five Working days are a week of five, and 5.8 days, so 6, of six.
    expect(await amounts(five)).toEqual({
      carried: [7],
      yearly: 44,
      rolling: 127,
    });
    expect(await amounts(six)).toEqual({
      carried: [6],
      yearly: 42,
      rolling: 126,
    });
  });
});
