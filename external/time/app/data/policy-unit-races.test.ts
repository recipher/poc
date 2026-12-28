// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { regionsOf } from "@poc/ui/lib/regions";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import {
  type DayUnit,
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { settingsValues } from "../lib/type-settings/index.ts";
import { waitingForLocks } from "../test/lock-waits.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";

// Two saves at once, one of a Type whose unit is left to the layers above,
// the other of its unit up there: whichever is second sees what the first
// did, so its amounts are never read in another unit (ADR 0086). Each case
// uses its own Countries and Types.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());
const { writeEntryIn } = createPolicyEdits(alice);

const acme = seededAccount("Acme Construction");
const today = "2026-12-15";

/** Counting per Leave year in `unit`, or with it left to the layers above. */
const counting = (allowance: number, unit?: DayUnit): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    ...(unit && { unit }),
    allowance,
    carryOver: noCarryOver,
  },
});
const inDays = counting(20, "days");
const inHours = counting(9_000, "hours");

/** Adds a Type, failing the case if it's refused. */
async function addedType(name: string) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value.id;
}

/** Adds the Policy at a layer, failing the case if it's refused. */
async function addedPolicy(
  country: Country,
  accountId: string | null = null,
  region: string | null = null,
) {
  const result = await data.addPolicy(country, accountId, region);
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value.id;
}

/** Sets `settings` for the Type in the Policy, failing the case if refused. */
async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await data.setPolicyType(policyId, typeId, settings);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

const waiting = (count: number) => waitingForLocks(owner, count);

/**
 * What `first` and `second` come to, `second` begun while `first` waits at
 * the Type, having locked the Policies it does.
 */
async function interleaved<A, B>(
  typeId: string,
  first: () => Promise<A>,
  second: () => Promise<B>,
) {
  const both = await owner.transaction().execute(async (trx) => {
    await trx
      .selectFrom("types")
      .select("id")
      .where("id", "=", typeId)
      .forUpdate()
      .execute();
    const one = first();
    await waiting(1);
    const other = second();
    await waiting(2);
    return { one, other };
  });
  return Promise.all([both.one, both.other]);
}

/**
 * What `save` comes to, begun while a change of the Type to `settings` in
 * the Policy with `policyId` is written but not committed.
 */
async function afterChange<R>(
  policyId: string,
  typeId: string,
  settings: TypeSettings,
  save: () => Promise<R>,
) {
  const { saving } = await db.transaction().execute(async (trx) => {
    const changed = await writeEntryIn(trx, policyId, typeId, settings);
    expect(changed).toMatchObject({ ok: true });
    const saving = save();
    await waiting(1);
    return { saving };
  });
  return saving;
}

/** Saves 25 days a Leave year, the unit left to the layers above, in days. */
const saves = {
  "a whole save": (policyId: string, typeId: string) =>
    data.setPolicyType(policyId, typeId, counting(25), today, "days"),
  "one dialog's part": (policyId: string, typeId: string) =>
    data.setPolicyTypePart(
      policyId,
      typeId,
      "settings",
      settingsValues(counting(25), "days"),
      today,
    ),
};

/** A Region of `country`. */
const regionIn = (country: Country) => regionsOf(country)[0]!.code;

/** The Policy above, counting the Type in days, and the one that's saved. */
const layers = {
  "a Country Policy under the Default": async (
    country: Country,
    typeId: string,
  ) => {
    const { id: above } = await data.defaultPolicy();
    await set(above, typeId, inDays);
    return { above, below: await addedPolicy(country) };
  },
  "an Account Policy under a Country's": async (
    country: Country,
    typeId: string,
  ) => {
    const above = await addedPolicy(country);
    await set(above, typeId, inDays);
    return { above, below: await addedPolicy(country, acme) };
  },
  "a Region Policy under its Country's": async (
    country: Country,
    typeId: string,
  ) => {
    const above = await addedPolicy(country);
    await set(above, typeId, inDays);
    return {
      above,
      below: await addedPolicy(country, null, regionIn(country)),
    };
  },
  "an Account's for a Region under the Region's": async (
    country: Country,
    typeId: string,
  ) => {
    const above = await addedPolicy(country, null, regionIn(country));
    await set(above, typeId, inDays);
    return {
      above,
      below: await addedPolicy(country, acme, regionIn(country)),
    };
  },
  "an Account's for a Region under the Account's": async (
    country: Country,
    typeId: string,
  ) => {
    const above = await addedPolicy(country, acme);
    await set(above, typeId, inDays);
    return {
      above,
      below: await addedPolicy(country, acme, regionIn(country)),
    };
  },
};

describe.each([
  {
    save: "a whole save",
    layer: "a Country Policy under the Default",
    countries: ["BJ", "BT"],
  },
  {
    save: "one dialog's part",
    layer: "a Country Policy under the Default",
    countries: ["CF", "CV"],
  },
  {
    save: "a whole save",
    layer: "an Account Policy under a Country's",
    countries: ["DJ", "ER"],
  },
  {
    save: "one dialog's part",
    layer: "an Account Policy under a Country's",
    countries: ["GM", "GN"],
  },
  {
    save: "a whole save",
    layer: "a Region Policy under its Country's",
    countries: ["BR", "CO"],
  },
  {
    save: "a whole save",
    layer: "an Account's for a Region under the Region's",
    countries: ["MX", "PE"],
  },
  {
    save: "one dialog's part",
    layer: "an Account's for a Region under the Account's",
    countries: ["CL", "EC"],
  },
] as const)("$save of $layer", ({ save, layer, countries }) => {
  it("holds the unit above until it's saved, so a change of it is refused", async () => {
    const typeId = await addedType(`Leave saved first ${countries[0]}`);
    const { above, below } = await layers[layer](countries[0], typeId);

    const [saved, changed] = await interleaved(
      typeId,
      () => saves[save](below, typeId),
      () => data.setPolicyType(above, typeId, inHours),
    );

    expect(saved).toMatchObject({
      ok: true,
      value: { entries: { [typeId]: { counting: { allowance: 25 } } } },
    });
    expect(changed).toMatchObject({ ok: false, failure: "unitInherited" });
  });

  it("waits for a change of the unit above being saved, then is refused by it", async () => {
    const typeId = await addedType(`Leave saved second ${countries[1]}`);
    const { above, below } = await layers[layer](countries[1], typeId);

    const saved = await afterChange(above, typeId, inHours, () =>
      saves[save](below, typeId),
    );

    expect(saved).toEqual({ ok: false, failure: "changed" });
  });
});

describe("handing a Type back to the layers above, over a Policy that inherits its unit", () => {
  /** A Country Policy counting in days of its own, over an Account's that inherits them. */
  async function handingBack(country: Country, typeId: string) {
    const { id: defaultId } = await data.defaultPolicy();
    await set(defaultId, typeId, inDays);
    const countryId = await addedPolicy(country);
    await set(countryId, typeId, inDays);
    await set(await addedPolicy(country, acme), typeId, counting(25));
    return { defaultId, countryId };
  }

  it("holds the Default's unit until it's saved, so a change of it is refused", async () => {
    const typeId = await addedType("Leave handed back first");
    const { defaultId, countryId } = await handingBack("GW", typeId);

    const [cleared, changed] = await interleaved(
      typeId,
      () => data.clearPolicyType(countryId, typeId),
      () => data.setPolicyType(defaultId, typeId, inHours),
    );

    expect(cleared).toMatchObject({ ok: true });
    expect(changed).toMatchObject({ ok: false, failure: "unitInherited" });
  });

  it("holds it as well where the Type is set not to count, which leaves its unit above too", async () => {
    const typeId = await addedType("Leave no longer counting");
    const { defaultId, countryId } = await handingBack("NA", typeId);

    const [uncounted, changed] = await interleaved(
      typeId,
      () =>
        data.setPolicyType(countryId, typeId, {
          approval: true,
          backdating: "none",
          counting: doesNotCount,
        }),
      () => data.setPolicyType(defaultId, typeId, inHours),
    );

    expect(uncounted).toMatchObject({ ok: true });
    expect(changed).toMatchObject({ ok: false, failure: "unitInherited" });
  });

  it("waits for a change of the Default's unit being saved, then is refused by it", async () => {
    const typeId = await addedType("Leave handed back second");
    const { defaultId, countryId } = await handingBack("KM", typeId);

    const cleared = await afterChange(defaultId, typeId, inHours, () =>
      data.clearPolicyType(countryId, typeId),
    );

    expect(cleared).toMatchObject({ ok: false, failure: "unitInherited" });
  });
});

describe("handing a Type back in an Account Policy, over its own for a Region that inherits its unit", () => {
  it("holds the Region's unit until it's saved, so a change of it is refused", async () => {
    const typeId = await addedType("Leave handed back to a Region");
    const region = await addedPolicy("BO", null, regionIn("BO"));
    await set(region, typeId, inDays);
    const account = await addedPolicy("BO", acme);
    await set(account, typeId, inDays);
    await set(
      await addedPolicy("BO", acme, regionIn("BO")),
      typeId,
      counting(25),
    );

    const [cleared, changed] = await interleaved(
      typeId,
      () => data.clearPolicyType(account, typeId),
      () => data.setPolicyType(region, typeId, inHours),
    );

    expect(cleared).toMatchObject({ ok: true });
    expect(changed).toMatchObject({ ok: false, failure: "unitInherited" });
  });
});

describe("two saves that lock the same Policies", () => {
  /** Each Policy under a Country's, for a Region and an Account, leaving the unit above. */
  async function allLayers(country: Country, typeId: string) {
    const region = regionIn(country);
    const { countryId, accountId } = await stack(country, typeId);
    return {
      country: countryId,
      region: await addedPolicy(country, null, region),
      account: accountId,
      accountInRegion: await addedPolicy(country, acme, region),
    };
  }

  it.each([
    ["region", "account", "PY"],
    ["account", "region", "UY"],
    ["region", "accountInRegion", "AR"],
    ["accountInRegion", "region", "VE"],
    ["account", "accountInRegion", "KE"],
    ["accountInRegion", "account", "UG"],
    ["country", "accountInRegion", "ZM"],
    ["accountInRegion", "country", "GH"],
  ] as const)("both save in %s, then %s", async (first, second, country) => {
    const typeId = await addedType(`Leave in ${first} and ${second}`);
    const ids = await allLayers(country, typeId);

    const saved = await interleaved(
      typeId,
      () => saves["a whole save"](ids[first], typeId),
      () => saves["a whole save"](ids[second], typeId),
    );

    expect(saved).toMatchObject([{ ok: true }, { ok: true }]);
  });

  it("both save, an Account Policy for a Region beside setting up the Account's for the Country", async () => {
    const typeId = await addedType("Leave set up above a Region's");
    await allLayers("TZ", typeId);
    const brightside = seededAccount("Brightside Homes");
    const below = await addedPolicy("TZ", brightside, regionIn("TZ"));

    const [added, saved] = await interleaved(
      typeId,
      () =>
        data.addPolicyWith(
          "TZ",
          brightside,
          {
            leaveYear: null,
            holidays: null,
            timesheet: null,
            entries: { [typeId]: counting(25) },
            inheritedUnits: { [typeId]: "days" },
          },
          today,
        ),
      () => saves["a whole save"](below, typeId),
    );

    expect(added).toMatchObject({ ok: true });
    expect(saved).toMatchObject({ ok: true });
  });

  /** Both Policies of a Country, each leaving the Type's unit above. */
  async function stack(country: Country, typeId: string) {
    const { id: defaultId } = await data.defaultPolicy();
    await set(defaultId, typeId, inDays);
    return {
      countryId: await addedPolicy(country),
      accountId: await addedPolicy(country, acme),
    };
  }

  it.each([
    { save: "a whole save", first: "the Country's", country: "LR" },
    { save: "a whole save", first: "the Account's", country: "LS" },
    { save: "one dialog's part", first: "the Country's", country: "MR" },
    { save: "one dialog's part", first: "the Account's", country: "MW" },
  ] as const)(
    "both save, $first first, as $save",
    async ({ save, first, country }) => {
      const typeId = await addedType(`Leave saved in both ${country}`);
      const { countryId, accountId } = await stack(country, typeId);
      const order =
        first === "the Country's"
          ? [countryId, accountId]
          : [accountId, countryId];

      const [one, other] = await interleaved(
        typeId,
        () => saves[save](order[0]!, typeId),
        () => saves[save](order[1]!, typeId),
      );

      expect(one).toMatchObject({ ok: true });
      expect(other).toMatchObject({ ok: true });
    },
  );

  it.each([
    { save: "a whole save", country: "NP" },
    { save: "one dialog's part", country: "PG" },
  ] as const)(
    "both save, $save of an Account Policy beside adding it again, which locks its Country's first",
    async ({ save, country }) => {
      const typeId = await addedType(`Leave saved beside adding ${country}`);
      const { countryId, accountId } = await stack(country, typeId);

      // Both wait at the Country's, adding first in line for it.
      const both = await owner.transaction().execute(async (trx) => {
        await trx
          .selectFrom("policies")
          .select("id")
          .where("id", "=", countryId)
          .forUpdate()
          .execute();
        const adding = data.addPolicy(country, acme);
        await waiting(1);
        const saving = saves[save](accountId, typeId);
        await waiting(2);
        return { adding, saving };
      });

      expect(await both.adding).toMatchObject({ ok: true });
      expect(await both.saving).toMatchObject({ ok: true });
    },
  );

  it("both save, one an Account Policy set up in one go beside the other", async () => {
    const typeId = await addedType("Leave set up beside another");
    const { accountId } = await stack("NE", typeId);

    const [added, saved] = await interleaved(
      typeId,
      () =>
        data.addPolicyWith(
          "NE",
          seededAccount("Brightside Homes"),
          {
            leaveYear: null,
            holidays: null,
            timesheet: null,
            entries: { [typeId]: counting(25) },
            inheritedUnits: { [typeId]: "days" },
          },
          today,
        ),
      () => saves["a whole save"](accountId, typeId),
    );

    expect(added).toMatchObject({ ok: true });
    expect(saved).toMatchObject({ ok: true });
  });
});
