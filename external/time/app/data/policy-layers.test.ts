// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  byCounting,
  noCarryOver,
  type TypeSettings,
  type WaitingPeriodSetting,
} from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Country and Account Policies: adding, removing and reviving them,
// withdrawing, their list and the Workers under them. Each case uses its
// own Countries and Types, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");
const cobalt = seededAccount("Cobalt Facilities");

/** A well-formed id nothing has. */
const unknown = "01KZ00000000000000000000ZZ";

const annual: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};

/** Adds a Type, failing the case if it's refused. */
async function added(name: string) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

/** Adds the Policy at a layer, failing the case if it's refused. */
async function addedPolicy(country: Country, accountId: string | null = null) {
  const result = await data.addPolicy({ country, region: null, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value;
}

const policyHistory = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

describe("adding a Policy", () => {
  it("adds a Country Policy that starts empty, with its Added Change", async () => {
    const policy = await addedPolicy("JP");

    expect(policy).toMatchObject({
      country: "JP",
      accountId: null,
      leaveYear: null,
      entries: {},
      version: 1,
    });
    expect(
      await data.policyAt({ country: "JP", region: null, accountId: null }),
    ).toEqual(policy);
    const [change] = await policyHistory(policy.id);
    expect(change).toMatchObject({
      kind: "added",
      by: alice,
      after: { country: "JP", accountId: null, removed: false },
    });
  });

  it("adds an Account Policy, and its Country's when there's none", async () => {
    const policy = await addedPolicy("HN", acme);

    expect(policy).toMatchObject({ country: "HN", accountId: acme });
    expect(
      await data.policyAt({ country: "HN", region: null, accountId: null }),
    ).toMatchObject({
      country: "HN",
      accountId: null,
      entries: {},
    });
  });

  it("gives the one already there, writing nothing", async () => {
    const first = await addedPolicy("KZ");
    const again = await addedPolicy("KZ");

    expect(again).toEqual(first);
    expect(await policyHistory(first.id)).toHaveLength(1);
  });

  it("refuses an Account Time doesn't know", async () => {
    expect(
      await data.addPolicy({ country: "UG", region: null, accountId: unknown }),
    ).toEqual({
      ok: false,
      failure: "accountNotFound",
    });
    expect(
      await data.policyAt({ country: "UG", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("has one Policy per Country, and one per Account in it, by the indexes", async () => {
    await addedPolicy("PY", acme);
    const system = JSON.stringify(alice);

    await expect(
      sql`insert into policies (id, country, created_by, updated_by)
        values ('01KZ0000000000000000000PY1', 'PY', ${system}, ${system})`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_country_key/);
    await expect(
      sql`insert into policies (id, country, account_id, created_by, updated_by)
        values ('01KZ0000000000000000000PY2', 'PY', ${acme}, ${system}, ${system})`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_account_key/);
  });
});

describe("a Policy's settings", () => {
  it("inherits monthly Accrual through a Country and lets an Account turn it off and on again", async () => {
    const type = await added("Monthly leave");
    const defaults = await data.defaultPolicy();
    const country = await addedPolicy("DK");
    const account = await addedPolicy("DK", acme);
    const set = async (id: string, accrual: "monthly" | "upfront" | null) => {
      const result = await data.setPolicyType(
        id,
        type.id,
        {
          ...annual,
          counting: {
            per: "leaveYear",
            allowance: 25,
            carryOver: noCarryOver,
            accrual,
          },
        },
        setUpDay,
      );
      if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    };
    const accrualOf = async (accountId: string | null) => {
      const { types } = effectivePolicy({
        policies: await data.policiesInUse(),
        types: [type],
        worker: { country: "DK", region: null, accountId },
        accountArchived: false,
      });
      const { counting } = types[0]!.settings;
      if (counting.per !== "leaveYear")
        throw new Error("Expected a Leave year");
      return counting.accrual ?? "upfront";
    };

    await set(defaults.id, null);
    await set(country.id, null);
    await set(account.id, null);
    expect(await accrualOf(acme)).toBe("upfront");
    await set(defaults.id, "monthly");
    expect(await accrualOf(acme)).toBe("monthly");
    await set(country.id, "upfront");
    expect(await accrualOf(acme)).toBe("upfront");
    await set(account.id, "monthly");
    expect(await accrualOf(acme)).toBe("monthly");
    await set(country.id, "monthly");
    await set(account.id, "upfront");
    expect(await accrualOf(null)).toBe("monthly");
    expect(await accrualOf(acme)).toBe("upfront");
    await set(account.id, "monthly");
    expect(await accrualOf(acme)).toBe("monthly");
    const [change] = await policyHistory(account.id);
    expect(change).toMatchObject({
      before: { [type.id]: { accrual: "upfront" } },
      after: { [type.id]: { accrual: "monthly" } },
    });
  });

  it("stores the Types pausing Accrual, inherited Default/Country/Account and overridden, never the Type itself", async () => {
    const type = await added("Paused leave");
    const unpaid = await added("Unpaid for pausing");
    const parental = await added("Parental for pausing");
    const defaults = await data.defaultPolicy();
    const country = await addedPolicy("DM");
    const account = await addedPolicy("DM", acme);
    const set = async (id: string, pausedBy?: readonly string[]) => {
      const result = await data.setPolicyType(
        id,
        type.id,
        {
          ...annual,
          counting: {
            per: "leaveYear",
            allowance: 25,
            carryOver: noCarryOver,
            accrual: "monthly",
            ...(pausedBy && { pausedBy }),
          },
        },
        setUpDay,
      );
      if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    };
    const pausedByOf = async (accountId: string | null) => {
      const { types } = effectivePolicy({
        policies: await data.policiesInUse(),
        types: [type],
        worker: { country: "DM", region: null, accountId },
        accountArchived: false,
      });
      const { counting } = types[0]!.settings;
      if (counting.per !== "leaveYear")
        throw new Error("Expected a Leave year");
      return counting.pausedBy ?? [];
    };

    await set(defaults.id);
    expect(await pausedByOf(acme)).toEqual([]);
    await set(country.id, [unpaid.id, parental.id]);
    expect(await pausedByOf(acme)).toEqual([unpaid.id, parental.id].sort());
    await set(account.id);
    expect(await pausedByOf(acme)).toEqual([]);
    await set(account.id, [parental.id]);
    expect(await pausedByOf(null)).toEqual([unpaid.id, parental.id].sort());
    expect(await pausedByOf(acme)).toEqual([parental.id]);
    const [change] = await policyHistory(account.id);
    expect(change).toMatchObject({
      before: { [type.id]: { accrual: "monthly" } },
      after: { [type.id]: { pausedBy: [parental.id] } },
    });
    expect(change!.before).not.toHaveProperty([type.id, "pausedBy"]);

    await expect(set(account.id, [type.id])).rejects.toThrow(
      /policy_types_paused_by_check/,
    );
    expect(await pausedByOf(acme)).toEqual([parental.id]);
  });

  it("inherits a Waiting period through a Country and lets an Account set its own or none", async () => {
    const type = await added("Waiting leave");
    const country = await addedPolicy("ML");
    const account = await addedPolicy("ML", acme);
    const japan = {
      length: 6,
      unit: "months",
      variant: "creditedAtEnd",
    } as const;
    const set = async (
      id: string,
      waitingPeriod: WaitingPeriodSetting | null,
    ) => {
      const result = await data.setPolicyType(
        id,
        type.id,
        {
          ...annual,
          counting: {
            per: "leaveYear",
            allowance: 10,
            carryOver: noCarryOver,
            waitingPeriod,
          },
        },
        setUpDay,
      );
      if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    };
    const waitingPeriodOf = async (accountId: string | null) => {
      const { types } = effectivePolicy({
        policies: await data.policiesInUse(),
        types: [type],
        worker: { country: "ML", region: null, accountId },
        accountArchived: false,
      });
      const { counting } = types[0]!.settings;
      if (counting.per !== "leaveYear")
        throw new Error("Expected a Leave year");
      return counting.waitingPeriod ?? "none";
    };

    await set(country.id, null);
    await set(account.id, null);
    expect(await waitingPeriodOf(acme)).toBe("none");
    await set(country.id, japan);
    expect(await waitingPeriodOf(null)).toEqual(japan);
    expect(await waitingPeriodOf(acme)).toEqual(japan);
    await set(account.id, "none");
    expect(await waitingPeriodOf(acme)).toBe("none");
    const weeks = {
      length: 4,
      unit: "weeks",
      variant: "nothingUntilEnd",
    } as const;
    await set(account.id, weeks);
    expect(await waitingPeriodOf(acme)).toEqual(weeks);
    expect(await waitingPeriodOf(null)).toEqual(japan);
    const [change] = await policyHistory(account.id);
    expect(change).toMatchObject({
      before: { [type.id]: { waitingPeriod: "none" } },
      after: { [type.id]: { waitingPeriod: weeks } },
    });
  });

  it("sets and hands back a Type, and sets and leaves its Leave year to the layer above", async () => {
    const type = await added("Layered leave");
    const policy = await addedPolicy("WS", acme);

    await data.setPolicyType(policy.id, type.id, annual, setUpDay);
    await data.setLeaveYear(policy.id, { day: 6, month: 4 });
    expect(
      await data.policyAt({ country: "WS", region: null, accountId: acme }),
    ).toMatchObject({
      leaveYear: { day: 6, month: 4 },
      entries: { [type.id]: annual },
    });

    await data.clearPolicyType(policy.id, type.id, setUpDay);
    const handedBack = await data.setLeaveYear(policy.id, null);

    expect(handedBack).toMatchObject({
      ok: true,
      value: { leaveYear: null, entries: {} },
    });
    const [latest] = await policyHistory(policy.id);
    expect(latest).toMatchObject({
      kind: "edited",
      before: { leaveYear: { day: 6, month: 4 } },
      after: { leaveYear: null },
    });
  });
});

describe("a carry-over rule with two Tiers", () => {
  it("is replaced whole by an Account Policy's own rule, both Tiers and its Protected days", async () => {
    const tiered = await added("Layered tiered leave");
    const sickness = await added("Layered tiered sickness");
    const country = await addedPolicy("LV");
    const account = await addedPolicy("LV", acme);
    const set = async (policyId: string, settings: TypeSettings) => {
      const result = await data.setPolicyType(
        policyId,
        tiered.id,
        settings,
        setUpDay,
      );
      if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    };
    await set(country.id, {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [
            { cap: 20, expiryMonths: 6 },
            { cap: 5, expiryMonths: 60 },
          ],
          deficitCarries: true,
          protectedBy: [{ typeId: sickness.id, expiryMonths: 18 }],
        },
      },
    });
    await set(account.id, {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: { ...noCarryOver, tiers: [{ cap: 3, expiryMonths: 3 }] },
      },
    });

    const ruleFor = async (accountId: string | null) => {
      const { types } = effectivePolicy({
        policies: await data.policiesInUse(),
        types: await data.listTypes(),
        worker: { country: "LV", region: null, accountId },
        accountArchived: false,
      });
      const { settings } = types.find(({ type }) => type.id === tiered.id)!;
      return byCounting(settings.counting, {
        none: () => undefined,
        leaveYear: ({ carryOver }) => carryOver,
        rolling: () => undefined,
        occasion: () => undefined,
        arrival: () => undefined,
      });
    };
    expect(await ruleFor(acme)).toEqual({
      tiers: [{ cap: 3, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    });
    expect(await ruleFor(null)).toEqual({
      tiers: [
        { cap: 20, expiryMonths: 6 },
        { cap: 5, expiryMonths: 60 },
      ],
      deficitCarries: true,
      protectedBy: [{ typeId: sickness.id, expiryMonths: 18 }],
    });
  });
});

describe("withdrawing a Type", () => {
  it("withdraws it in a Country Policy, as one Edited Change", async () => {
    const type = await added("Withdrawable leave");
    const { id: defaultId } = await data.defaultPolicy();
    await data.setPolicyType(defaultId, type.id, annual, setUpDay);
    const policy = await addedPolicy("GT");

    const result = await data.withdrawPolicyType(policy.id, type.id, setUpDay);

    expect(result).toMatchObject({
      ok: true,
      value: { entries: { [type.id]: "withdrawn" }, version: 2 },
    });
    const [change] = await policyHistory(policy.id);
    expect(change).toMatchObject({
      kind: "edited",
      before: { [type.id]: null },
      after: { [type.id]: "withdrawn" },
    });
  });

  it("keeps the withdrawal when the Default stops offering the Type", async () => {
    const type = await added("Fading leave");
    const { id: defaultId } = await data.defaultPolicy();
    await data.setPolicyType(defaultId, type.id, annual, setUpDay);
    const policy = await addedPolicy("TZ");
    await data.withdrawPolicyType(policy.id, type.id, setUpDay);

    await data.clearPolicyType(defaultId, type.id, setUpDay);

    expect(
      (await data.policyAt({ country: "TZ", region: null, accountId: null }))
        ?.entries,
    ).toEqual({
      [type.id]: "withdrawn",
    });
  });

  it("refuses to withdraw in an Account Policy or the Default", async () => {
    const type = await added("Kept leave");
    const account = await addedPolicy("SB", acme);
    const { id: defaultId } = await data.defaultPolicy();

    expect(
      await data.withdrawPolicyType(account.id, type.id, setUpDay),
    ).toEqual({
      ok: false,
      failure: "notCountryPolicy",
    });
    expect(await data.withdrawPolicyType(defaultId, type.id, setUpDay)).toEqual(
      {
        ok: false,
        failure: "notCountryPolicy",
      },
    );
  });

  it("refuses an unknown Policy or Type, and an Archived Type", async () => {
    const type = await added("Archived away");
    await data.setTypeArchived(type.id, true, setUpDay);
    const policy = await addedPolicy("VN");

    expect(await data.withdrawPolicyType(unknown, type.id, setUpDay)).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(await data.withdrawPolicyType(policy.id, unknown, setUpDay)).toEqual(
      {
        ok: false,
        failure: "typeNotFound",
      },
    );
    expect(await data.withdrawPolicyType(policy.id, type.id, setUpDay)).toEqual(
      {
        ok: false,
        failure: "typeArchived",
      },
    );
  });
});

describe("removing and reviving a Policy", () => {
  it("removes an empty Policy, an Edited Change, and revives it under the same id", async () => {
    const policy = await addedPolicy("LK");

    const removed = await data.removePolicy(policy.id);

    expect(removed).toEqual({ ok: true, value: undefined });
    expect(
      await data.policyAt({ country: "LK", region: null, accountId: null }),
    ).toBeUndefined();
    const [removal] = await policyHistory(policy.id);
    expect(removal).toMatchObject({
      kind: "edited",
      before: { removed: false },
      after: { removed: true },
    });

    const revived = await addedPolicy("LK");

    expect(revived).toMatchObject({ id: policy.id, version: 3 });
    const [revival] = await policyHistory(policy.id);
    expect(revival).toMatchObject({
      kind: "edited",
      before: { removed: true },
      after: { removed: false },
    });
  });

  it("refuses a Policy that sets a Type or a Leave year", async () => {
    const type = await added("Holding leave");
    const withType = await addedPolicy("MY");
    await data.setPolicyType(withType.id, type.id, annual, setUpDay);
    const withYear = await addedPolicy("PH");
    await data.setLeaveYear(withYear.id, { day: 1, month: 4 });

    expect(await data.removePolicy(withType.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });
    expect(await data.removePolicy(withYear.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });
  });

  it("refuses a Country Policy with Account Policies under it, and the Default", async () => {
    const account = await addedPolicy("CM", acme);
    const country = (await data.policyAt({
      country: "CM",
      region: null,
      accountId: null,
    }))!;
    const { id: defaultId } = await data.defaultPolicy();

    expect(await data.removePolicy(country.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });
    expect(await data.removePolicy(defaultId)).toEqual({
      ok: false,
      failure: "notEmpty",
    });
    expect(await data.removePolicy(account.id)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await data.removePolicy(country.id)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("refuses a write to a removed Policy", async () => {
    const type = await added("Late leave");
    const policy = await addedPolicy("CO");
    await data.removePolicy(policy.id);

    expect(
      await data.setPolicyType(policy.id, type.id, annual, setUpDay),
    ).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(await data.setLeaveYear(policy.id, { day: 1, month: 2 })).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(await data.removePolicy(policy.id)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("the list of Policies", () => {
  it("lists the Default, then each Country's, its Account Policies under it, with how many Workers each is a layer of", async () => {
    await addedPolicy("EC", acme);
    await addedPolicy("EC", cobalt);
    await addedPolicy("DO");

    const list = await data.listPolicies();

    expect(list[0]).toMatchObject({ country: null, workers: 72 });
    const doIndex = list.findIndex((entry) => entry.country === "DO");
    const ec = list.filter((entry) => entry.country === "EC");
    expect(list.findIndex((entry) => entry.country === "EC")).toBeGreaterThan(
      doIndex,
    );
    // Andrés (Harbour) and Gabriela (Fairway) are in Ecuador; neither is
    // Acme's or Cobalt's.
    expect(ec).toMatchObject([
      { accountId: null, workers: 2 },
      { accountId: acme, accountName: "Acme Construction", workers: 0 },
      { accountId: cobalt, accountName: "Cobalt Facilities", workers: 0 },
    ]);
    expect(list.find((entry) => entry.country === "DO")).toMatchObject({
      workers: 2,
    });
  });

  it("lists the Workers under a Policy, by name", async () => {
    const policy = await addedPolicy("GB", acme);

    expect(
      (await data.workersUnder(policy)).workers.map(({ name }) => name),
    ).toEqual(["Oliver Bennett"]);
    expect(
      (
        await data.workersUnder(
          (await data.policyAt({
            country: "GB",
            region: null,
            accountId: null,
          }))!,
        )
      ).workers.map(({ name }) => name),
    ).toEqual([
      "Callum Reid",
      "Daniel Okafor",
      "Emily Carter",
      "Hannah Price",
      "Oliver Bennett",
      "Priyanka Nair",
    ]);
  });

  it("gives the Workers under a Policy a page at a time, the last for a page past the end", async () => {
    const policy = (await data.policyAt({
      country: "GB",
      region: null,
      accountId: null,
    }))!;

    const first = await data.workersUnder(policy, { size: 2 });
    expect(first).toMatchObject({ page: 1, pages: 3, total: 6 });
    expect(first.workers.map(({ name }) => name)).toEqual([
      "Callum Reid",
      "Daniel Okafor",
    ]);
    const past = await data.workersUnder(policy, { page: 5, size: 2 });
    expect(past).toMatchObject({ page: 3, pages: 3, total: 6 });
    expect(past.workers.map(({ name }) => name)).toEqual([
      "Oliver Bennett",
      "Priyanka Nair",
    ]);
  });

  it("has nobody under an Account Policy while its Account is Archived", async () => {
    const policy = await addedPolicy("IE", acme);
    await sql`update account_copies set archived = true where id = ${acme}`.execute(
      owner,
    );
    try {
      expect((await data.workersUnder(policy)).workers).toEqual([]);
      const listed = (await data.listPolicies()).find(
        (entry) => entry.id === policy.id,
      );
      expect(listed).toMatchObject({ workers: 0, accountArchived: true });
    } finally {
      await sql`update account_copies set archived = false where id = ${acme}`.execute(
        owner,
      );
    }
  });
});

describe("a Policy's Changes", () => {
  it("lists its own History and every Type's as one, newest first", async () => {
    const policy = await addedPolicy("ZA");
    const type = await added("Listed leave");
    await data.setPolicyType(policy.id, type.id, annual, setUpDay);

    const { changes } = await data.policyChanges(policy.id);

    expect(changes.slice(0, 3)).toMatchObject([
      { record: "policy", recordId: policy.id, kind: "edited" },
      { record: "type", recordId: type.id, kind: "added" },
      { record: "policy", recordId: policy.id, kind: "added" },
    ]);
  });
});
