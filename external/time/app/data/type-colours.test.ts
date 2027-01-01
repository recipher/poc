// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createPoliciesData } from "./policies.server.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(await testDb<DB>(), alice, memoryPublisher());

const settings: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
};

it("parts the Category colours of two Types once one Country’s Policies offer both", async () => {
  const ids: string[] = [];
  for (let each = 1; each <= 7; each++) {
    const added = await data.addType({ name: `Type ${each}`, family: "leave" });
    if (!added.ok) throw new Error("A Type was refused");
    ids.push(added.value.id);
  }
  const [first, last] = [ids[0]!, ids[6]!];
  const before = await data.typeColours();
  expect(before[last]).toBe(before[first]);

  const policy = await data.addPolicy({
    country: "GB",
    region: null,
    accountId: null,
  });
  if (!policy.ok) throw new Error(`Refused: ${policy.failure}`);
  for (const id of [first, last]) {
    await data.setPolicyType(policy.value.id, id, settings, setUpDay);
  }
  const after = await data.typeColours();
  expect(after[last]).not.toBe(after[first]);
  expect(after[first]).toBe(before[first]);
});
