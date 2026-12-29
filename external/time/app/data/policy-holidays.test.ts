// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Policy's Holidays (ADR 0078): set Fixed or Floating into a Type, or
// left to the layer above, each a Change in its History. Each case uses
// its own Countries and Types, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

/** A well-formed id nothing has. */
const unknown = "01KZ00000000000000000000ZZ";

const counting: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
};
const notCounting: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
};

const fixed = { kind: "fixed" } as const;
const floating = (typeId: string) => ({ kind: "floating", typeId }) as const;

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

describe("setting a Policy's Holidays", () => {
  it("makes them Floating into a Type that counts, then Fixed, then leaves them to the layer above, each an Edited Change", async () => {
    const type = await added("Floating annual leave");
    const policy = await addedPolicy("AU");
    await data.setPolicyType(policy.id, type.id, counting, setUpDay);

    const floated = await data.setHolidays(
      policy.id,
      floating(type.id),
      "2026-06-15",
    );

    expect(floated).toMatchObject({
      ok: true,
      value: { holidays: floating(type.id), version: 3 },
    });
    expect(
      await data.policyAt({ country: "AU", region: null, accountId: null }),
    ).toMatchObject({
      holidays: floating(type.id),
    });
    const [floatChange] = await policyHistory(policy.id);
    expect(floatChange).toMatchObject({
      kind: "edited",
      by: alice,
      version: 3,
      before: { holidays: null },
      after: { holidays: floating(type.id) },
    });

    await data.setHolidays(policy.id, fixed, "2026-06-15");
    const [fixChange] = await policyHistory(policy.id);
    expect(fixChange).toMatchObject({
      before: { holidays: floating(type.id) },
      after: { holidays: fixed },
    });

    const cleared = await data.setHolidays(policy.id, null, "2026-06-15");
    expect(cleared).toMatchObject({ ok: true, value: { holidays: null } });
    const [clearChange] = await policyHistory(policy.id);
    expect(clearChange).toMatchObject({
      before: { holidays: fixed },
      after: { holidays: null },
    });
  });

  it("writes nothing for the Holidays it has", async () => {
    const policy = await addedPolicy("NZ");
    await data.setHolidays(policy.id, fixed, "2026-06-15");
    const changes = (await policyHistory(policy.id)).length;

    const again = await data.setHolidays(policy.id, fixed, "2026-06-15");

    expect(again).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await policyHistory(policy.id)).toHaveLength(changes);
  });

  it("sets and clears the Default's, unset meaning Fixed", async () => {
    const type = await added("Default floating leave");
    const policy = await data.defaultPolicy();
    expect(policy.holidays).toBeNull();
    await data.setPolicyType(policy.id, type.id, counting, setUpDay);

    expect(
      await data.setHolidays(policy.id, floating(type.id), "2026-06-15"),
    ).toMatchObject({
      ok: true,
      value: { holidays: floating(type.id) },
    });
    expect(await data.setHolidays(policy.id, null, "2026-06-15")).toMatchObject(
      {
        ok: true,
        value: { holidays: null },
      },
    );
    await data.clearPolicyType(policy.id, type.id, setUpDay);
  });

  it("floats an Account Policy's into a Type its Country offers, or it sets itself", async () => {
    const fromCountry = await added("Country's leave");
    const ownType = await added("Account's own leave");
    await data.setPolicyType(
      (await addedPolicy("CL")).id,
      fromCountry.id,
      counting,
      setUpDay,
    );
    const policy = await addedPolicy("CL", acme);

    expect(
      await data.setHolidays(policy.id, floating(fromCountry.id), "2026-06-15"),
    ).toMatchObject({ ok: true });
    await data.setPolicyType(policy.id, ownType.id, counting, setUpDay);
    expect(
      await data.setHolidays(policy.id, floating(ownType.id), "2026-06-15"),
    ).toMatchObject({ ok: true, value: { holidays: floating(ownType.id) } });
  });
});

describe("refusing a Policy's Holidays", () => {
  it("refuses Floating into a Type that doesn't count, or that its stack doesn't offer", async () => {
    const sick = await added("Holiday sickness");
    const elsewhere = await added("Leave offered elsewhere");
    const withdrawn = await added("Withdrawn here leave");
    const defaultPolicy = await data.defaultPolicy();
    await data.setPolicyType(
      defaultPolicy.id,
      withdrawn.id,
      counting,
      setUpDay,
    );
    const policy = await addedPolicy("AR");
    await data.setPolicyType(policy.id, sick.id, notCounting, setUpDay);
    await data.withdrawPolicyType(policy.id, withdrawn.id, setUpDay);
    await data.setPolicyType(
      (await addedPolicy("UY")).id,
      elsewhere.id,
      counting,
      setUpDay,
    );

    for (const type of [sick, elsewhere, withdrawn]) {
      expect(
        await data.setHolidays(policy.id, floating(type.id), "2026-06-15"),
      ).toEqual({
        ok: false,
        failure: "typeNotCounting",
      });
    }
    expect(
      (await data.policyAt({ country: "AR", region: null, accountId: null }))
        ?.holidays,
    ).toBeNull();
    await data.clearPolicyType(defaultPolicy.id, withdrawn.id, setUpDay);
  });

  it("refuses Floating without a Type, into an unknown or Archived Type, and an unknown Policy", async () => {
    const archived = await added("Archived floating leave");
    const policy = await addedPolicy("PY");
    await data.setPolicyType(policy.id, archived.id, counting, setUpDay);
    await data.setTypeArchived(archived.id, true, setUpDay);

    expect(
      await data.setHolidays(policy.id, floating(""), "2026-06-15"),
    ).toEqual({
      ok: false,
      failure: "typeNotFound",
    });
    expect(
      await data.setHolidays(policy.id, floating(unknown), "2026-06-15"),
    ).toEqual({
      ok: false,
      failure: "typeNotFound",
    });
    expect(
      await data.setHolidays(policy.id, floating(archived.id), "2026-06-15"),
    ).toEqual({
      ok: false,
      failure: "typeArchived",
    });
    expect(await data.setHolidays(unknown, fixed, "2026-06-15")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("names a Type for Floating alone, by the check", async () => {
    const type = await added("Checked floating leave");
    const policy = await addedPolicy("BO");

    await expect(
      sql`update policies set holidays = 'floating' where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_holidays_type_check/);
    await expect(
      sql`update policies set holidays = 'fixed', holidays_type_id = ${type.id} where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_holidays_type_check/);
    await expect(
      sql`update policies set holidays_type_id = ${type.id} where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_holidays_type_check/);
    await expect(
      sql`update policies set holidays = 'sometimes' where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_holidays_check/);
  });
});

describe("removing a Policy that sets its Holidays", () => {
  it("refuses one that sets only its Holidays, and removes it once they're left to the layer above", async () => {
    const policy = await addedPolicy("EC");
    await data.setHolidays(policy.id, fixed, "2026-06-15");

    expect(await data.removePolicy(policy.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });

    await data.setHolidays(policy.id, null, "2026-06-15");
    expect(await data.removePolicy(policy.id)).toEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("a Type counted per Arrival", () => {
  const perArrival: TypeSettings = {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "arrival",
      unit: "weeks",
      allowance: 52,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
      mostBlocks: null,
    },
  };

  it("is no Type Holidays may float into", async () => {
    const type = await added("Arrival floated leave");
    const policy = await addedPolicy("DK");
    await data.setPolicyType(policy.id, type.id, perArrival, setUpDay);

    expect(
      await data.setHolidays(policy.id, floating(type.id), "2026-06-15"),
    ).toEqual({ ok: false, failure: "typeNotCounting" });
  });

  it("can't replace a Type a Policy's Holidays float into", async () => {
    const type = await added("Arrival guarded leave");
    const policy = await addedPolicy("FI");
    await data.setPolicyType(policy.id, type.id, counting, setUpDay);
    await data.setHolidays(policy.id, floating(type.id), "2026-06-15");

    expect(
      await data.setPolicyType(policy.id, type.id, perArrival, setUpDay),
    ).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Finland"],
    });
  });
});

describe("a Type a Policy's Holidays float into", () => {
  it("refuses Archiving it, and Archives it once no Policy floats into it", async () => {
    const type = await added("Archive-guarded leave");
    const policy = await addedPolicy("GH");
    await data.setPolicyType(policy.id, type.id, counting, setUpDay);
    await data.setHolidays(policy.id, floating(type.id), "2026-06-15");

    expect(await data.setTypeArchived(type.id, true, setUpDay)).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Ghana"],
    });

    await data.setHolidays(policy.id, fixed, "2026-06-15");
    expect(await data.setTypeArchived(type.id, true, setUpDay)).toMatchObject({
      ok: true,
      value: { archived: true },
    });
  });

  it("refuses withdrawing it from a Country Policy whose Account Policy floats into it, unless the Account Policy sets it", async () => {
    const type = await added("Withdraw-guarded leave");
    const country = await addedPolicy("SE");
    await data.setPolicyType(country.id, type.id, counting, setUpDay);
    const account = await addedPolicy("SE", acme);
    await data.setHolidays(account.id, floating(type.id), "2026-06-15");

    expect(
      await data.withdrawPolicyType(country.id, type.id, setUpDay),
    ).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Acme Construction in Sweden"],
    });
    expect(
      (await data.policyAt({ country: "SE", region: null, accountId: null }))
        ?.entries[type.id],
    ).toMatchObject({
      counting: { allowance: 20 },
    });

    await data.setPolicyType(account.id, type.id, counting, setUpDay);
    expect(
      await data.withdrawPolicyType(country.id, type.id, setUpDay),
    ).toMatchObject({
      ok: true,
      value: { entries: { [type.id]: "withdrawn" } },
    });
  });

  it("refuses making it stop counting, by setting or clearing it, where it would leave a floating Policy without it", async () => {
    const type = await added("Count-guarded leave");
    const other = await added("Unguarded leave");
    const policy = await addedPolicy("NO");
    await data.setPolicyType(policy.id, type.id, counting, setUpDay);
    await data.setPolicyType(policy.id, other.id, counting, setUpDay);
    await data.setHolidays(policy.id, floating(type.id), "2026-06-15");

    expect(
      await data.setPolicyType(policy.id, type.id, notCounting, setUpDay),
    ).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Norway"],
    });
    expect(await data.clearPolicyType(policy.id, type.id, setUpDay)).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Norway"],
    });
    expect(
      await data.setPolicyType(
        policy.id,
        type.id,
        {
          ...counting,
          counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
        },
        setUpDay,
      ),
    ).toMatchObject({ ok: true });
    expect(
      await data.setPolicyType(policy.id, other.id, notCounting, setUpDay),
    ).toMatchObject({ ok: true });
    expect(
      (await data.policyAt({ country: "NO", region: null, accountId: null }))
        ?.entries[type.id],
    ).toMatchObject({
      counting: { allowance: 25 },
    });
  });
});
