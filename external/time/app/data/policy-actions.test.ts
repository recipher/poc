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
import type { LayerAddress } from "../lib/effective-policy.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { todayContext } from "../lib/today.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData, policiesDataContext } from "./policies.server.ts";
import { policySetupInput } from "./policy-input.server.ts";
import { addPolicySetUp, policyAction } from "./policy-actions.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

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
  layer: LayerAddress<Country | null> = {
    country: null,
    region: null,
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

describe("a page open since before its dialogs each sent their own part", () => {
  it("is refused amounts in a unit the layers above no longer count in", async () => {
    const type = await addType("Leave now in hours");
    const { id: defaultId } = await policies.defaultPolicy();
    const { counting, ...rest } = perYear(9_000);
    await policies.setPolicyType(
      defaultId,
      type.id,
      {
        ...rest,
        counting: { ...counting, unit: "hours" } as TypeSettings["counting"],
      },
      setUpDay,
    );
    const lesotho = await policies.addPolicy({
      country: "LS",
      region: null,
      accountId: null,
    });
    if (!lesotho.ok) throw new Error("LS was refused");
    const saving = (inheritedUnit: string) =>
      submit(
        {
          intent: "set-type",
          typeId: type.id,
          approval: "on",
          backdating: "none",
          counts: "leaveYear",
          unit: "inherit",
          inheritedUnit,
          allowance: "25",
        },
        lesotho.value.id,
        "2027-06-01",
        { country: "LS", region: null, accountId: null },
      );

    expect(await saving("days")).toMatchObject({
      data: {
        errors: {
          form: "This Type’s settings have changed since you opened this: close it and open it again",
        },
      },
    });
    expect(await saving("hours")).toMatchObject({ ok: true });
  });

  it("is taken in the calendar days the layers above count in, and refused in days", async () => {
    const type = await addType("Leave now in calendar days");
    const { id: defaultId } = await policies.defaultPolicy();
    const { counting, ...rest } = perYear(30);
    const above = await policies.setPolicyType(
      defaultId,
      type.id,
      {
        ...rest,
        counting: {
          ...counting,
          unit: "calendarDays",
          carryOver: noCarryOver,
        } as TypeSettings["counting"],
      },
      setUpDay,
    );
    expect(above).toMatchObject({ ok: true });
    const eswatini = await policies.addPolicy({
      country: "SZ",
      region: null,
      accountId: null,
    });
    if (!eswatini.ok) throw new Error("SZ was refused");
    const saving = (inheritedUnit: string) =>
      submit(
        {
          intent: "set-type",
          typeId: type.id,
          approval: "on",
          backdating: "none",
          counts: "leaveYear",
          unit: "inherit",
          inheritedUnit,
          allowance: "28",
        },
        eswatini.value.id,
        "2027-06-01",
        { country: "SZ", region: null, accountId: null },
      );

    expect(await saving("days")).toMatchObject({
      data: { errors: { form: expect.stringContaining("have changed") } },
    });
    expect(await saving("calendarDays")).toMatchObject({ ok: true });
  });
});

describe("policyAction passes today when a Type begins counting per Leave year", () => {
  it("passes today on set-type, clear-type and restore-type", async () => {
    const setByAction = await addType("Set by action");
    const clearedByAction = await addType("Cleared by action");
    const restoredByAction = await addType("Restored by action");
    const { id: defaultId } = await policies.defaultPolicy();
    const nl = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!nl.ok) throw new Error("NL was refused");

    // Set up clearedByAction (counting in Default in 2026, withdrawn in NL)
    // and restoredByAction (counting in Default in 2026, then archived).
    await policies.setPolicyType(
      defaultId,
      clearedByAction.id,
      perYear(10),
      "2026-01-01",
    );
    await policies.withdrawPolicyType(
      nl.value.id,
      clearedByAction.id,
      setUpDay,
    );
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
        { country: "NL", region: null, accountId: null },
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
      region: null,
      accountId: null,
    });
  const japan = async () => {
    const added = await policies.addPolicy({
      country: "JP",
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("JP was refused");
    return added.value.id;
  };
  const its = async () =>
    (await policies.policyAt({ country: "JP", region: null, accountId: null }))!
      .leaveYear;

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

describe("addPolicySetUp", () => {
  const today = "2026-12-15";
  /** Submits a setup for France's Policy, as an Administrator. */
  const add = (setup: object) =>
    addPolicySetUp(
      contextOn(today),
      {
        setup: JSON.stringify({
          leaveYear: null,
          holidays: null,
          timesheet: null,
          ...setup,
        }),
      },
      { country: "FR", region: null, accountId: null },
    );

  it.each([
    ["another Country's", { code: "CL", version: 1 }],
    ["a version there has never been", { code: "FR", version: 999 }],
  ])(
    "refuses to say it's from a template that isn't there: %s",
    async (_, template) => {
      expect(await add({ entries: {}, template })).toMatchObject({
        errors: { form: expect.stringMatching(/^That template isn’t there/) },
      });
      expect(
        await policies.policyAt({
          country: "FR",
          region: null,
          accountId: null,
        }),
      ).toBeUndefined();
    },
  );

  it.each([
    ["hours", "days"],
    ["days", "hours"],
  ] as const)(
    "says the Type the layers above now count in %s, and what to do, adding nothing",
    async (now, shown) => {
      const leave = await addType("Annual leave");
      const { id } = await policies.defaultPolicy();
      const { counting, ...rest } = perYear(20);
      await policies.setPolicyType(
        id,
        leave.id,
        {
          ...rest,
          counting: { ...counting, unit: now } as TypeSettings["counting"],
        },
        setUpDay,
      );

      expect(
        await add({
          entries: { [leave.id]: perYear(25) },
          inheritedUnits: { [leave.id]: shown },
        }),
      ).toMatchObject({
        intent: "add-policy",
        errors: {
          form: `${leave.name}: the Policy above now counts it in ${now}. Reload this page and set the Policy up again`,
        },
      });
      expect(
        await policies.policyAt({
          country: "FR",
          region: null,
          accountId: null,
        }),
      ).toBeUndefined();
    },
  );

  it("refuses a setup from an older page only where a Type's amounts say no unit", async () => {
    const leave = await addType("Annual leave");

    expect(await add({ entries: { [leave.id]: perYear(25) } })).toMatchObject({
      errors: {
        form: "Something in the setup isn’t right any more: check each step again",
      },
    });
    expect(
      await policies.policyAt({ country: "FR", region: null, accountId: null }),
    ).toBeUndefined();

    expect(await add({ entries: { [leave.id]: "withdrawn" } })).toEqual({
      intent: "add-policy",
      ok: true,
    });
  });
});
