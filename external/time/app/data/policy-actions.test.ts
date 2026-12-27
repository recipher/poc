// @vitest-environment node
import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { inheritUnit, type TypeSettings } from "../lib/policies.ts";
import type { Steps } from "../lib/steps.ts";
import { todayContext } from "../lib/today.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData, policiesDataContext } from "./policies.server.ts";
import { policySetupInput } from "./policy-input.server.ts";
import { policyAction } from "./policy-actions.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const luka = seededWorkers.find(({ name }) => name === "Luka Kovačević")!;
const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;

function contextOn(today: string, grants = administratorGrants()) {
  const context = new RouterContextProvider();
  context.set(userContext, alice);
  context.set(fgaContext, fakeAsker(grants));
  context.set(policiesDataContext, policies);
  context.set(todayContext, today);
  return context;
}

function submit(
  fields: Record<string, string>,
  policyId: string,
  today: string,
  layer: { country: Country | null; accountId: string | null } = {
    country: null,
    accountId: null,
  },
  grants?: Parameters<typeof fakeAsker>[0],
) {
  const body = new URLSearchParams(fields);
  const request = new Request("http://time.poc.localhost/policies/default", {
    method: "POST",
    body,
  });
  return policyAction(request, contextOn(today, grants), layer, () =>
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

const perYear = (allowance: number): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance,
    carryOver: {
      tiers: [{ cap: 5, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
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
      perYear(10),
      "2026-01-01",
    );
    await policies.withdrawPolicyType(nl.value.id, clearedByAction.id);
    await policies.setPolicyType(
      defaultId,
      restoredByAction.id,
      perYear(10),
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
        { country: "NL", accountId: null },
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

describe("policyAction on a Leave year", () => {
  const day = "2027-06-01";
  const set = async (fields: Record<string, string>, id: string) =>
    submit({ intent: "set-leave-year", ...fields }, id, day, {
      country: "JP",
      accountId: null,
    });
  const japan = async () => {
    const added = await policies.addPolicy("JP", null);
    if (!added.ok) throw new Error("JP was refused");
    return added.value.id;
  };
  const its = async () => (await policies.policyAt("JP", null))!.leaveYear;

  it("starts it on the Start date, or on a day and month, from a form open since before there was a choice too", async () => {
    const id = await japan();
    expect(await set({ from: "startDate", months: "0" }, id)).toMatchObject({
      ok: true,
    });
    expect(await its()).toEqual({ from: "startDate", months: 0 });
    await set({ day: "6", month: "4" }, id);
    expect(await its()).toEqual({ day: 6, month: 4 });
    await set({ from: "date", day: "1", month: "5" }, id);
    expect(await its()).toEqual({ day: 1, month: 5 });
  });

  it("starts it any whole number of months after the Start date, up to 11", async () => {
    const id = await japan();
    for (const months of [1, 6, 11]) {
      await set({ from: "startDate", months: String(months) }, id);
      expect(await its()).toEqual({ from: "startDate", months });
    }
    expect(
      policySetupInput.safeParse(
        JSON.stringify({
          leaveYear: { from: "startDate", months: 6 },
          holidays: null,
          timesheet: null,
          entries: {},
        }),
      ),
    ).toMatchObject({
      success: true,
      data: { leaveYear: { from: "startDate", months: 6 } },
    });
  });

  it("refuses any other offset, or none given, wherever it's sent", async () => {
    const id = await japan();
    const refused = {
      data: {
        errors: {
          months: "Choose the Start date, or 1 to 11 months after it",
        },
      },
      init: { status: 400 },
    };
    for (const more of [
      { months: "12" },
      { months: "-1" },
      { months: "0.5" },
      { months: "" },
      {},
    ] as Record<string, string>[]) {
      const fields = { from: "startDate", ...more };
      expect(await set(fields, id)).toMatchObject(refused);
      for (const intent of ["check-leave-year", "preview-leave-year"]) {
        expect(await submit({ intent, ...fields }, id, day)).toMatchObject(
          refused,
        );
      }
    }
    expect(await set({ from: "hire" }, id)).toMatchObject({
      data: { errors: { from: expect.any(String) as string } },
    });
    expect(await its()).toBeNull();
    const setup = policySetupInput.safeParse(
      JSON.stringify({
        leaveYear: { from: "startDate", months: 12 },
        holidays: null,
        timesheet: null,
        entries: {},
      }),
    );
    expect(setup.success).toBe(false);
  });
});

describe("policyAction asked which Workers a Leave year would move", () => {
  it("refuses anyone but an Administrator, naming nobody", async () => {
    const { id } = await policies.defaultPolicy();
    const asks = (grants?: Parameters<typeof fakeAsker>[0]) =>
      submit(
        { intent: "preview-leave-year", from: "date", day: "1", month: "7" },
        id,
        "2027-06-01",
        undefined,
        grants,
      );

    expect(await asks()).toMatchObject({ ok: true });
    await expect(asks({})).rejects.toMatchObject({ init: { status: 403 } });
  });
});

describe("policyAction on a form from before there were Steps, which sends no `steps`", () => {
  const steps: Steps = {
    countFrom: "next",
    list: [
      { months: 18, allowance: 11 },
      { months: 30, allowance: 12 },
    ],
  };
  const stepped = (allowance: number): TypeSettings => {
    const plain = perYear(allowance);
    return {
      ...plain,
      counting: { ...plain.counting, steps } as TypeSettings["counting"],
    };
  };
  const day = "2027-06-01";
  const jp = { country: "JP" as Country, accountId: null };
  /** What an earlier form sent for a Type counted per Leave year. */
  const older = (typeId: string, rest: Record<string, string> = {}) => ({
    intent: "set-type",
    typeId,
    approval: "on",
    backdating: "none",
    counts: "leaveYear",
    unit: "days",
    allowance: "9",
    ...rest,
  });
  /** A Type the Default gives with Steps, and Japan's Policy. */
  async function offered() {
    const type = await addType("Stepped");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(defaultId, type.id, stepped(10), day);
    const japan = await policies.addPolicy("JP", null);
    if (!japan.ok) throw new Error("JP was refused");
    return { typeId: type.id, policyId: japan.value.id };
  }
  const countingOf = async (typeId: string) => {
    const entry = (await policies.policyAt("JP", null))?.entries[typeId];
    return entry === "withdrawn" ? entry : entry?.counting;
  };

  it("keeps those the Policy sets", async () => {
    const { typeId, policyId } = await offered();
    const own: Steps = {
      countFrom: "reachedIn",
      list: [{ months: 6, allowance: 14 }],
    };
    const settings = stepped(10);
    await policies.setPolicyType(
      policyId,
      typeId,
      {
        ...settings,
        counting: { ...settings.counting, steps: own } as never,
      },
      day,
    );
    expect(await submit(older(typeId), policyId, day, jp)).toMatchObject({
      ok: true,
    });
    expect(await countingOf(typeId)).toMatchObject({
      allowance: 9,
      steps: own,
    });
  });

  it("copies the layer above's where the Policy doesn't set the Type, or withdraws it", async () => {
    const { typeId, policyId } = await offered();
    await submit(older(typeId), policyId, day, jp);
    expect(await countingOf(typeId)).toMatchObject({ allowance: 9, steps });

    await policies.withdrawPolicyType(policyId, typeId);
    await submit(older(typeId), policyId, day, jp);
    expect(await countingOf(typeId)).toMatchObject({ allowance: 9, steps });

    // As a Policy set up in one go is checked.
    expect(
      await submit({ ...older(typeId), intent: "check-type" }, "", day, {
        country: "KR",
        accountId: null,
      }),
    ).toMatchObject({ checked: { counting: { allowance: 9, steps } } });
  });

  it("keeps them where its unit is left to the layers above", async () => {
    const { typeId, policyId } = await offered();
    const inheriting = older(typeId, {
      unit: inheritUnit,
      inheritedUnit: "days",
    });
    expect(await submit(inheriting, policyId, day, jp)).toMatchObject({
      ok: true,
    });
    expect(await countingOf(typeId)).toMatchObject({ allowance: 9, steps });
  });

  it("keeps none in another unit, or counted another way", async () => {
    const { typeId, policyId } = await offered();
    await submit(
      older(typeId, { unit: "hours", allowance: "80" }),
      policyId,
      day,
      jp,
    );
    expect(await countingOf(typeId)).toMatchObject({ unit: "hours" });
    expect(await countingOf(typeId)).not.toHaveProperty("steps");
    expect(
      await submit(older(typeId, { counts: "none" }), policyId, day, jp),
    ).toMatchObject({ ok: true });
  });

  it("refuses an Allowance the first Step kept doesn't pass", async () => {
    const { typeId, policyId } = await offered();
    expect(
      await submit(older(typeId, { allowance: "11" }), policyId, day, jp),
    ).toMatchObject({
      data: {
        errors: {
          allowance:
            "Give less than its first Step, 11 days at 1 year 6 months, or change its Steps first",
        },
      },
    });
  });

  it("takes them all away for a form that sends an empty list", async () => {
    const { typeId, policyId } = await offered();
    await submit(older(typeId, { steps: "[]" }), policyId, day, jp);
    expect(await countingOf(typeId)).not.toHaveProperty("steps");
  });
});
