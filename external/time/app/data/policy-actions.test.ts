// @vitest-environment node
import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { sql } from "kysely";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { todayContext } from "../lib/today.server.ts";
import { makeCarryOvers, readCarryOvers } from "./carry-overs.server.ts";
import { createPoliciesData, policiesDataContext } from "./policies.server.ts";
import { policyAction } from "./policy-actions.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const luka = seededWorkers.find(({ name }) => name === "Luka Kovačević")!;
const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;

function contextOn(today: string) {
  const context = new RouterContextProvider();
  context.set(userContext, alice);
  context.set(fgaContext, fakeAsker(administratorGrants()));
  context.set(policiesDataContext, policies);
  context.set(todayContext, today);
  return context;
}

function submit(
  fields: Record<string, string>,
  policyId: string,
  today: string,
) {
  const body = new URLSearchParams(fields);
  const request = new Request("http://time.poc.localhost/policies/default", {
    method: "POST",
    body,
  });
  return policyAction(request, contextOn(today), () =>
    Promise.resolve(policyId),
  );
}

let nextType = 0;
async function addType(name: string) {
  const added = await policies.addType({
    name: `${name} ${(nextType += 1)}`,
    family: "leave",
  });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value;
}

beforeEach(async () => {
  await sql`
    truncate carry_overs, policy_type_counting_since,
      worker_type_counting_since, policy_types cascade
  `.execute(owner);
  await sql`delete from policies where country is not null`.execute(owner);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
});

describe("policyAction passes today when a Type begins counting per Leave year", () => {
  it("passes today on set-type, clear-type and restore-type", async () => {
    const setByAction = await addType("Set by action");
    const clearedByAction = await addType("Cleared by action");
    const restoredByAction = await addType("Restored by action");
    const { id: defaultId } = await policies.defaultPolicy();
    const nl = await policies.addPolicy("NL", null);
    if (!nl.ok) throw new Error("NL was refused");

    // Set up clearedByAction (counting in Default in 2026, withdrawn in NL)
    // and restoredByAction (counting in Default in 2026, then archived).
    await policies.setPolicyType(
      defaultId,
      clearedByAction.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 10,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      "2026-01-01",
    );
    await policies.withdrawPolicyType(nl.value.id, clearedByAction.id);
    await policies.setPolicyType(
      defaultId,
      restoredByAction.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 10,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      "2026-01-01",
    );
    await policies.setTypeArchived(restoredByAction.id, true, "2026-06-01");

    // On 2027-06-01, through policyAction:
    // 1. set-type starts setByAction counting per Leave year in Default
    expect(
      await submit(
        {
          intent: "set-type",
          typeId: setByAction.id,
          approval: "on",
          backdating: "none",
          counts: "leaveYear",
          allowance: "25",
          carriesOver: "on",
          carryOverCap: "5",
          carryOverExpiry: "3",
        },
        defaultId,
        "2027-06-01",
      ),
    ).toEqual({ intent: "set-type", ok: true });
    // 2. clear-type clears NL's withdrawal of clearedByAction
    expect(
      await submit(
        { intent: "clear-type", typeId: clearedByAction.id },
        nl.value.id,
        "2027-06-01",
      ),
    ).toEqual({ intent: "clear-type", ok: true });
    // 3. restore-type restores restoredByAction
    expect(
      await submit(
        { intent: "restore-type", typeId: restoredByAction.id },
        defaultId,
        "2027-06-01",
      ),
    ).toEqual({ intent: "restore-type", ok: true });

    await makeCarryOvers(db, "2027-06-02");
    // Luka (Default): only clearedByAction counted in 2026.
    expect((await readCarryOvers(db, [luka.id])).map((c) => c.typeId)).toEqual([
      clearedByAction.id,
    ]);
    // Sanne (NL): none of the three counted in 2026.
    expect(await readCarryOvers(db, [sanne.id])).toEqual([]);
  });
});
