// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { KyselyPlugin } from "kysely";
import { beforeAll, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { doesNotCount, noCarryOver, type Counting } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// The first Balance of each Worker on a page of Team, on Monday 15 June
// 2026: read together, in no more queries for many than for one.

const today = "2026-06-15";
const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

let queries = 0;
const counter: KyselyPlugin = {
  transformQuery: ({ node }) => {
    queries += 1;
    return node;
  },
  transformResult: ({ result }) => Promise.resolve(result),
};
const counted = createTimeOffData(
  db.withPlugin(counter),
  alice,
  memoryPublisher(),
);
/** The first Balances of `ids`, and how many queries they took. */
async function read(ids: readonly string[]) {
  queries = 0;
  const balances = await counted.firstBalances(ids, today);
  return { balances, queries };
}

// Britain's, as each Country's Working week is read on its own.
const page = seededWorkers
  .filter(({ country }) => country === "GB")
  .map(({ id }) => id);
const [taking, open, both] = page as [string, string, string];

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const offered = async (
    name: string,
    family: "leave" | "absence",
    counting: Counting,
  ) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    const set = await policies.setPolicyType(id, added.value.id, {
      approval: family === "leave",
      backdating: "unlimited",
      counting,
    });
    if (!set.ok) throw new Error(`${name}'s settings were refused`);
    return added.value.id;
  };
  const sickness = await offered("Sickness", "absence", doesNotCount);
  // Paused by Sickness, so the Time off that may pause it is read too.
  const annual = await offered("Annual leave", "leave", {
    per: "leaveYear",
    allowance: 24,
    accrual: "monthly",
    pausedBy: [sickness],
    carryOver: noCarryOver,
  });
  for (const workerId of [taking, both]) {
    const added = await timeOff.addTimeOff(
      {
        workerId,
        typeId: annual,
        firstDay: "2026-06-01",
        lastDay: "2026-06-02",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-06-01",
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  }
  for (const workerId of [open, both]) {
    const added = await timeOff.addOpenAbsence(
      {
        workerId,
        typeId: sickness,
        firstDay: "2026-06-08",
        startsAfternoon: false,
      },
      "2026-06-08",
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  }
});

it("gives each Worker of a page what they'd have read alone", async () => {
  const { balances } = await read(page);

  expect([...balances.keys()].sort()).toEqual([...page].sort());
  for (const id of page) {
    const alone = await read([id]);
    expect(balances.get(id)).toEqual(alone.balances.get(id));
  }
  expect(balances.get(taking)!.taken + balances.get(taking)!.awaiting).toBe(2);
});

it("takes no more queries for many Workers without Open Absence than for one", async () => {
  const without = page.filter((id) => id !== open && id !== both);

  expect(without.length).toBeGreaterThan(1);
  expect((await read(without)).queries).toBe(
    (await read(without.slice(0, 1))).queries,
  );
});
