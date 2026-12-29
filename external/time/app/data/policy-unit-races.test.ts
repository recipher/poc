// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { regionsOf } from "@poc/ui/lib/regions";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  type LeaveYearUnit,
  noCarryOver,
  type PolicyEntry,
  type TypeSettings,
} from "../lib/policies.ts";
import { settingsValues } from "../lib/type-settings/index.ts";
import { atWorkers, queued, waitingForLocks } from "../test/lock-waits.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { recordWorkersStartedCounting } from "./counting-since.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { lockedPolicy } from "./policy-rows.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTypeWrites } from "./types-data.server.ts";

// Two saves at once, one of a Type whose unit is left to the layers above,
// the other of its unit up there: whichever is second sees what the first
// did, so its amounts are never read in another unit (ADR 0086). And two at
// once that lock the same Policies or Types: neither deadlocks the other. Each
// case uses its own Countries and Types.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());
const { writeEntryIn } = createPolicyEdits(alice);

const acme = seededAccount("Acme Construction");
const today = "2026-12-15";

/** Counting per Leave year in `unit`, or with it left to the layers above. */
const counting = (allowance: number, unit?: LeaveYearUnit): TypeSettings => ({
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
  const result = await data.addPolicy({ country, region, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value.id;
}

/** Sets `settings` for the Type in the Policy, failing the case if refused. */
async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await data.setPolicyType(policyId, typeId, settings, setUpDay);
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
    const changed = await writeEntryIn(
      trx,
      policyId,
      typeId,
      settings,
      setUpDay,
    );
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
      () => data.setPolicyType(above, typeId, inHours, setUpDay),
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
      () => data.clearPolicyType(countryId, typeId, setUpDay),
      () => data.setPolicyType(defaultId, typeId, inHours, setUpDay),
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
        data.setPolicyType(
          countryId,
          typeId,
          {
            approval: true,
            backdating: "none",
            counting: doesNotCount,
          },
          setUpDay,
        ),
      () => data.setPolicyType(defaultId, typeId, inHours, setUpDay),
    );

    expect(uncounted).toMatchObject({ ok: true });
    expect(changed).toMatchObject({ ok: false, failure: "unitInherited" });
  });

  it("waits for a change of the Default's unit being saved, then is refused by it", async () => {
    const typeId = await addedType("Leave handed back second");
    const { defaultId, countryId } = await handingBack("KM", typeId);

    const cleared = await afterChange(defaultId, typeId, inHours, () =>
      data.clearPolicyType(countryId, typeId, setUpDay),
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
      () => data.clearPolicyType(account, typeId, setUpDay),
      () => data.setPolicyType(region, typeId, inHours, setUpDay),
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
          { country: "TZ", region: null, accountId: brightside },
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
        const adding = data.addPolicy({
          country,
          region: null,
          accountId: acme,
        });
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
          {
            country: "NE",
            region: null,
            accountId: seededAccount("Brightside Homes"),
          },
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

describe("what a switch would do, asked while it's being saved", () => {
  it.each([
    {
      of: "a Country Policy",
      country: "IS",
      inRegion: false,
      accountId: null,
      worker: 0,
    },
    {
      of: "a Region Policy",
      country: "IN",
      inRegion: true,
      accountId: null,
      worker: 1,
    },
    {
      of: "an Account's for a Region",
      country: "ID",
      inRegion: true,
      accountId: acme,
      worker: 2,
    },
  ] as const)(
    "is worked out for $of, and the save saved, neither waiting for the other",
    async ({ of, country, inRegion, accountId, worker }) => {
      const typeId = await addedType(`Leave previewed as ${of} is saved`);
      await set((await data.defaultPolicy()).id, typeId, inDays);
      const region = inRegion ? regionIn(country) : null;
      if (accountId) {
        await addedPolicy(country, null, region);
        await addedPolicy(country, accountId);
      }
      const policyId = await addedPolicy(country, accountId, region);
      const workerId = seededWorkers.filter(({ country }) => country === "US")[
        worker
      ]!.id;
      await owner
        .updateTable("workerCopies")
        .set({ country, region, accountId })
        .where("id", "=", workerId)
        .execute();
      await owner
        .insertInto("timeOff")
        .values({
          id: newId(),
          workerId,
          typeId,
          state: "approved",
          firstDay: "2027-02-05",
          lastDay: "2027-02-08",
          createdBy: alice,
          updatedBy: alice,
        })
        .execute();
      const entry = counting(20, "calendarDays");

      const [previewed, saved] = await queued(
        owner,
        workerId,
        () =>
          data.switchEffect(
            { country, region, accountId },
            { typeId, entry },
            today,
          ),
        () => data.setPolicyType(policyId, typeId, entry, today),
      );

      expect(previewed).toEqual({ workers: 1, below: [] });
      expect(saved).toMatchObject({ ok: true });
    },
  );
});

describe("a template adopted while its Types are being set", () => {
  /** Adopts what adds the Type `name`, as a template does, with its settings. */
  const adopting = (
    country: Country,
    region: string | null,
    typeId: string,
    name: string,
  ) =>
    data.addPolicyWith(
      { country, region, accountId: null },
      {
        leaveYear: null,
        holidays: null,
        timesheet: null,
        // Leaving its Unit above, which holds the Default.
        entries: {
          [typeId]: {
            approval: true,
            backdating: "none",
            counting: doesNotCount,
          },
        },
        inheritedUnits: {},
        newTypes: [{ id: typeId, name, family: "leave" }],
      },
      today,
    );

  it.each([
    { of: "a Country's", country: "ML", inRegion: false },
    { of: "a Region's", country: "SN", inRegion: true },
  ] as const)(
    "$of waits for the Default Policy before it adds its Types, so what holds the Default and adds one goes on",
    async ({ of, country, inRegion }) => {
      const name = `Leave ${of} template and a save both add`;
      const region = inRegion ? regionIn(country) : null;
      const { id: defaultId } = await data.defaultPolicy();

      const both = await db.transaction().execute(async (trx) => {
        await lockedPolicy(trx, defaultId);
        const adopted = adopting(country, region, newId(), name);
        await waiting(1);
        // As another adoption that has the Default's lock adds the same name.
        await createTypeWrites(alice).typeNamed(trx, {
          id: newId(),
          name,
          family: "leave",
        });
        return { adopted };
      });

      expect(await both.adopted).toMatchObject({ ok: true });
    },
  );
});

describe("Policies set up in one go, their Holidays floating into a Type", () => {
  /** Sets up `country`'s Policy, its Holidays floating into the Type with `typeId`. */
  const setUp = (
    country: Country,
    typeId: string,
    entries: Record<string, PolicyEntry>,
  ) =>
    data.addPolicyWith(
      { country, region: null, accountId: null },
      {
        leaveYear: null,
        holidays: { kind: "floating", typeId },
        timesheet: null,
        entries,
        inheritedUnits: {},
      },
      today,
    );

  /** Counting in days, its unused days protected by the Type with `typeId`. */
  const protectedBy = (typeId: string): TypeSettings => ({
    approval: true,
    backdating: "none",
    counting: {
      per: "leaveYear",
      unit: "days",
      allowance: 20,
      carryOver: {
        ...noCarryOver,
        protectedBy: [{ typeId, expiryMonths: null }],
      },
    },
  });

  const workerIn = (country: Country) =>
    seededWorkers.find((worker) => worker.country === country)!.id;

  it("are both added, setting the same Type and floating into it", async () => {
    const typeId = await addedType("Leave floated into by both");

    const [one, other] = await interleaved(
      typeId,
      () => setUp("RW", typeId, { [typeId]: inDays }),
      () => setUp("SB", typeId, { [typeId]: inDays }),
    );

    expect(one).toMatchObject({ ok: true });
    expect(other).toMatchObject({ ok: true });
  });

  it("are both added, each floating into a Type the other sets too", async () => {
    const first = await addedType("Leave crossed first");
    const second = await addedType("Leave crossed second");
    const entries = { [first]: inDays, [second]: inDays };

    const [one, other] = await interleaved(
      first,
      () => setUp("SL", first, entries),
      () => setUp("SR", second, entries),
    );

    expect(one).toMatchObject({ ok: true });
    expect(other).toMatchObject({ ok: true });
  });

  it("are both added, each floating into the Type that protects the other's", async () => {
    const first = await addedType("Leave protecting first");
    const second = await addedType("Leave protecting second");
    // The last both lock, so each waits at it with its own Type locked.
    const last = await addedType("Leave beside protecting");

    const [one, other] = await interleaved(
      last,
      () =>
        setUp("ST", first, { [first]: protectedBy(second), [last]: inDays }),
      () =>
        setUp("SZ", second, { [second]: protectedBy(first), [last]: inDays }),
    );

    expect(one).toMatchObject({ ok: true });
    expect(other).toMatchObject({ ok: true });
  });

  it("are both added, each Recounting Time off of a Type both set", async () => {
    const shared = await addedType("Leave recounted by both");
    const first = await addedType("Leave floated into by one");
    const second = await addedType("Leave floated into by the other");
    const workerIds = [workerIn("NL"), workerIn("HR")];
    await owner
      .insertInto("timeOff")
      .values(
        workerIds.map((workerId) => ({
          id: newId(),
          workerId,
          typeId: shared,
          state: "approved",
          firstDay: "2027-02-01",
          lastDay: "2027-02-02",
          createdBy: alice,
          updatedBy: alice,
        })),
      )
      .execute();

    const both = await atWorkers(owner, workerIds, async () => {
      const one = setUp("NL", first, { [shared]: inDays, [first]: inDays });
      const other = setUp("HR", second, { [shared]: inDays, [second]: inDays });
      await waiting(2);
      return { one, other };
    });

    expect(await both.one).toMatchObject({ ok: true });
    expect(await both.other).toMatchObject({ ok: true });
  });

  it("are added beside Time off of that Type, which locks its Worker first", async () => {
    const typeId = await addedType("Leave floated into as it's taken");
    await set((await data.defaultPolicy()).id, typeId, inDays);
    const workerId = workerIn("BE");
    const timeOff = createTimeOffData(db, alice, memoryPublisher());

    const [taken, added] = await queued(
      owner,
      workerId,
      () =>
        timeOff.addTimeOff(
          {
            workerId,
            typeId,
            firstDay: "2027-02-01",
            lastDay: "2027-02-02",
            startsAfternoon: false,
            endsMorning: false,
          },
          today,
        ),
      () => setUp("BE", typeId, {}),
    );

    expect(taken).toMatchObject({ ok: true });
    expect(added).toMatchObject({ ok: true });
  });
});

describe("two writes at once of when the same Workers' Type began counting", () => {
  it("neither deadlocks the other, in whatever order each has the Workers", async () => {
    const typeId = await addedType("Raced since leave");
    await set(await addedPolicy("FJ"), typeId, inDays);
    const ids = seededWorkers
      .slice(0, 2)
      .map(({ id }) => id)
      .sort();
    const [first] = ids as [string, string];
    const since = async (workerIds: readonly string[]) => {
      const at = { region: null, accountId: null };
      await db.transaction().execute((trx) =>
        recordWorkersStartedCounting(
          trx,
          workerIds.map((workerId) => ({
            workerId,
            before: { ...at, country: "TO" },
            after: { ...at, country: "FJ" },
          })),
          today,
        ),
      );
    };
    await since(ids);

    const both = await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("workerTypeCountingSince")
        .select("since")
        .where("workerId", "=", first)
        .where("typeId", "=", typeId)
        .forUpdate()
        .execute();
      const one = since(ids);
      await waiting(1);
      const other = since([...ids].reverse());
      await waiting(2);
      return [one, other];
    });

    await expect(Promise.all(both)).resolves.toHaveLength(2);
  });
});
