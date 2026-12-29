// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import {
  type DayUnit,
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { waitingForLocks } from "../test/lock-waits.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createPoliciesData } from "./policies.server.ts";
import type { PolicySetup } from "./policies-data.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { policySetupInput } from "./policy-input.server.ts";

// Adding a Policy set up in one go: the Policy and every setting it's
// given, in one transaction, each setting its own Change in its History.
// Each case uses its own Countries and Types, so none clashes with
// another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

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
const notCounting: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
};

const nothing: PolicySetup = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
  inheritedUnits: {},
};

/** Adds a Type, failing the case if it's refused. */
async function added(name: string) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

const policyHistory = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

describe("adding a Policy set up in one go", () => {
  it("adds it with its Leave year, Holidays, Timesheet and Types, each an Edited Change after its Added one", async () => {
    const annual = await added("Setup annual leave");
    const study = await added("Setup study leave");

    const result = await data.addPolicyWith(
      { country: "KE", region: null, accountId: null },
      {
        leaveYear: { day: 1, month: 7 },
        holidays: { kind: "floating", typeId: annual.id },
        timesheet: { state: "optional" },
        entries: { [annual.id]: counting(25), [study.id]: notCounting },
        inheritedUnits: { [annual.id]: "days" },
      },
      "2026-12-15",
    );

    expect(result).toMatchObject({ ok: true });
    const policy = await data.policyAt({
      country: "KE",
      region: null,
      accountId: null,
    });
    expect(policy).toMatchObject({
      leaveYear: { day: 1, month: 7 },
      holidays: { kind: "floating", typeId: annual.id },
      timesheet: { state: "optional" },
      entries: { [annual.id]: counting(25), [study.id]: notCounting },
    });
    const changes = await policyHistory(policy!.id);
    expect(changes.map(({ kind }) => kind)).toEqual([
      ...Array(5).fill("edited"),
      "added",
    ]);
  });

  it("with nothing set, adds it empty, as adding does", async () => {
    expect(
      await data.addPolicyWith(
        { country: "KR", region: null, accountId: null },
        nothing,
        "2026-12-15",
      ),
    ).toMatchObject({
      ok: true,
      value: { country: "KR", leaveYear: null, entries: {} },
    });
  });

  it("adds an Account Policy's Country Policy too, empty, and withdraws nothing there", async () => {
    const annual = await added("Setup account leave");

    const result = await data.addPolicyWith(
      { country: "MN", region: null, accountId: acme },
      {
        ...nothing,
        entries: { [annual.id]: counting(30) },
        inheritedUnits: { [annual.id]: "days" },
      },
      "2026-12-15",
    );

    expect(result).toMatchObject({ ok: true, value: { accountId: acme } });
    expect(
      await data.policyAt({ country: "MN", region: null, accountId: null }),
    ).toMatchObject({ entries: {} });
    expect(
      await data.policyAt({ country: "MN", region: null, accountId: acme }),
    ).toMatchObject({
      entries: { [annual.id]: counting(30) },
    });
  });

  it("refuses where a Policy sets something already, writing nothing to it", async () => {
    const inUse = await data.addPolicy({
      country: "MZ",
      region: null,
      accountId: null,
    });
    if (!inUse.ok) throw new Error("The Policy was refused");
    await data.setTimesheet(inUse.value.id, { state: "optional" });

    expect(
      await data.addPolicyWith(
        { country: "MZ", region: null, accountId: null },
        { ...nothing, leaveYear: { day: 6, month: 4 } },
        "2026-12-15",
      ),
    ).toEqual({ ok: false, failure: "inUse" });
    expect(
      await data.policyAt({ country: "MZ", region: null, accountId: null }),
    ).toMatchObject({ leaveYear: null });
  });

  it("refuses an Account it holds no Copy of", async () => {
    expect(
      await data.addPolicyWith(
        {
          country: "NA",
          region: null,
          accountId: "01KZ00000000000000000000ZZ",
        },
        nothing,
        "2026-12-15",
      ),
    ).toEqual({ ok: false, failure: "accountNotFound" });
  });

  it("refused any one setting, adds nothing at all, and says which setting and why", async () => {
    const annual = await added("Setup refused leave");

    const result = await data.addPolicyWith(
      { country: "NP", region: null, accountId: acme },
      {
        ...nothing,
        leaveYear: { day: 1, month: 4 },
        entries: { [annual.id]: "withdrawn" },
      },
      "2026-12-15",
    );

    expect(result).toEqual({
      ok: false,
      failure: "refused",
      part: annual.id,
      refusal: { ok: false, failure: "notCountryPolicy" },
    });
    // Neither the Account Policy nor the Country Policy under it.
    expect(
      await data.policyAt({ country: "NP", region: null, accountId: null }),
    ).toBeUndefined();
    expect(
      await data.policyAt({ country: "NP", region: null, accountId: acme }),
    ).toBeUndefined();
  });

  it("floats Holidays into a Type it sets counting itself, as it's set before them", async () => {
    const own = await added("Setup own counting leave");

    const result = await data.addPolicyWith(
      { country: "OM", region: null, accountId: null },
      {
        ...nothing,
        holidays: { kind: "floating", typeId: own.id },
        entries: { [own.id]: counting(10) },
        inheritedUnits: { [own.id]: "days" },
      },
      "2026-12-15",
    );

    expect(result).toMatchObject({
      ok: true,
      value: { holidays: { kind: "floating", typeId: own.id } },
    });
  });

  it("refuses Holidays floating into a Type that doesn't count, naming Holidays", async () => {
    const notCounted = await added("Setup uncounted leave");

    expect(
      await data.addPolicyWith(
        { country: "PE", region: null, accountId: null },
        {
          ...nothing,
          holidays: { kind: "floating", typeId: notCounted.id },
          entries: { [notCounted.id]: notCounting },
        },
        "2026-12-15",
      ),
    ).toEqual({
      ok: false,
      failure: "refused",
      part: "holidays",
      refusal: { ok: false, failure: "typeNotCounting" },
    });
    expect(
      await data.policyAt({ country: "PE", region: null, accountId: null }),
    ).toBeUndefined();
  });
});

describe("the unit of a Type's amounts in a Policy set up in one go", () => {
  const today = "2026-12-15";

  /** Sets the Type in the Default, failing the case if it's refused. */
  async function setInDefault(typeId: string, settings: TypeSettings) {
    const { id } = await data.defaultPolicy();
    const set = await data.setPolicyType(id, typeId, settings, setUpDay);
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }

  /** Adds `country`'s Policy, setting only the Type. */
  async function addedCountry(
    country: Country,
    typeId: string,
    settings: TypeSettings,
  ) {
    const policy = await data.addPolicy({
      country,
      region: null,
      accountId: null,
    });
    if (!policy.ok) throw new Error(`${country} was refused`);
    const set = await data.setPolicyType(
      policy.value.id,
      typeId,
      settings,
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }

  /** `setup` as the wizard sends it and the server checks it. */
  const sent = (setup: PolicySetup): PolicySetup =>
    policySetupInput.parse(JSON.stringify(setup));

  /** What's stored of the Type in the Policy at a layer. */
  const stored = (country: Country, accountId: string | null, typeId: string) =>
    db
      .selectFrom("policyTypes")
      .innerJoin("policies", "policies.id", "policyTypes.policyId")
      .select(["unit", "allowance", "allowanceMinutes"])
      .where("country", "=", country)
      .where("accountId", accountId === null ? "is" : "=", accountId)
      .where("typeId", "=", typeId)
      .executeTakeFirstOrThrow();

  it.each([
    {
      copied: "25 days, under hours",
      country: "AO",
      above: counting(10_200, "hours"),
      entry: counting(25, "days"),
      expected: { unit: "days", allowance: "25.0", allowanceMinutes: null },
    },
    {
      copied: "5 hours, under days",
      country: "BW",
      above: counting(20, "days"),
      entry: counting(300, "hours"),
      expected: { unit: "hours", allowance: null, allowanceMinutes: 300 },
    },
    {
      copied: "170 hours, under days",
      country: "BJ",
      above: counting(20, "days"),
      entry: counting(10_200, "hours"),
      expected: { unit: "hours", allowance: null, allowanceMinutes: 10_200 },
    },
  ] as const)(
    "is its own where it sets one: $copied",
    async ({ copied, country, above, entry, expected }) => {
      const type = await added(`Setup ${copied}`);
      await addedCountry(country, type.id, above);

      const result = await data.addPolicyWith(
        { country, region: null, accountId: acme },
        sent({ ...nothing, entries: { [type.id]: entry } }),
        today,
      );

      expect(result).toMatchObject({ ok: true });
      expect(await stored(country, acme, type.id)).toEqual(expected);
    },
  );

  it.each([
    {
      unit: "days",
      country: "BF",
      above: counting(20, "days"),
      entry: counting(25),
      expected: { unit: null, allowance: "25.0", allowanceMinutes: null },
    },
    {
      unit: "hours",
      country: "BI",
      above: counting(9_000, "hours"),
      entry: counting(10_200),
      expected: { unit: null, allowance: null, allowanceMinutes: 10_200 },
    },
  ] as const)(
    "is left to the layers above where they count in $unit, as its amounts are",
    async ({ unit, country, above, entry, expected }) => {
      const type = await added(`Setup matching ${unit}`);
      await addedCountry(country, type.id, above);

      const result = await data.addPolicyWith(
        { country, region: null, accountId: acme },
        sent({
          ...nothing,
          entries: { [type.id]: entry },
          inheritedUnits: { [type.id]: unit },
        }),
        today,
      );

      expect(result).toMatchObject({ ok: true });
      expect(await stored(country, acme, type.id)).toEqual(expected);
    },
  );

  it("refuses amounts in a unit the layers above no longer count in, adding neither the Policy nor its Country's", async () => {
    const other = await added("Setup unchanged leave");
    const type = await added("Setup leave now in hours");
    await setInDefault(type.id, counting(9_000, "hours"));

    const result = await data.addPolicyWith(
      { country: "TD", region: null, accountId: acme },
      {
        ...nothing,
        entries: { [other.id]: counting(10), [type.id]: counting(25) },
        inheritedUnits: { [other.id]: "days", [type.id]: "days" },
      },
      today,
    );

    expect(result).toEqual({
      ok: false,
      failure: "refused",
      part: type.id,
      refusal: { ok: false, failure: "unitChanged", unit: "hours" },
    });
    expect(
      await data.policyAt({ country: "TD", region: null, accountId: null }),
    ).toBeUndefined();
    expect(
      await data.policyAt({ country: "TD", region: null, accountId: acme }),
    ).toBeUndefined();
  });

  const waiting = (count: number) => waitingForLocks(owner, count);

  it("waits for a change of the Default's unit being saved, then is refused by it", async () => {
    const type = await added("Setup leave changing first");
    await setInDefault(type.id, counting(20, "days"));
    const { id: defaultId } = await data.defaultPolicy();
    const { writeEntryIn } = createPolicyEdits(alice);

    const adding = await db.transaction().execute(async (trx) => {
      await writeEntryIn(
        trx,
        defaultId,
        type.id,
        counting(9_000, "hours"),
        setUpDay,
      );
      const result = data.addPolicyWith(
        { country: "CG", region: null, accountId: null },
        {
          ...nothing,
          entries: { [type.id]: counting(25) },
          inheritedUnits: { [type.id]: "days" },
        },
        today,
      );
      await waiting(1);
      return { result };
    });

    expect(await adding.result).toMatchObject({
      refusal: { failure: "unitChanged", unit: "hours" },
    });
    expect(
      await data.policyAt({ country: "CG", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("holds the Default's unit until it's added, so a change of it is refused", async () => {
    const type = await added("Setup leave changing second");
    await setInDefault(type.id, counting(20, "days"));
    const { id: defaultId } = await data.defaultPolicy();

    // The Type locked, the setup waits at it, having compared its unit.
    const both = await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("types")
        .select("id")
        .where("id", "=", type.id)
        .forUpdate()
        .execute();
      const adding = data.addPolicyWith(
        { country: "GA", region: null, accountId: null },
        {
          ...nothing,
          entries: { [type.id]: counting(25) },
          inheritedUnits: { [type.id]: "days" },
        },
        today,
      );
      await waiting(1);
      const changing = data.setPolicyType(
        defaultId,
        type.id,
        counting(9_000, "hours"),
        setUpDay,
      );
      await waiting(2);
      return { adding, changing };
    });

    expect(await both.adding).toMatchObject({ ok: true });
    expect(await both.changing).toEqual({
      ok: false,
      failure: "unitInherited",
      policies: ["Gabon"],
    });
  });
});

describe("a Policy's setup as it's sent", () => {
  const parsed = (setup: unknown) =>
    policySetupInput.safeParse(JSON.stringify(setup));
  /** A setup from a page open since before it sent its units. */
  const older = {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {},
  };

  it("has a Type's amounts checked in the unit it's left to, still left to it", () => {
    const setup = {
      ...older,
      entries: { leave: counting(10_200) },
      inheritedUnits: { leave: "hours" },
    };

    expect(parsed(setup)).toEqual({ success: true, data: setup });
  });

  it("has a Type's amounts left to calendar days checked in them", () => {
    const setup = {
      ...older,
      entries: { leave: counting(28) },
      inheritedUnits: { leave: "calendarDays" },
    };

    expect(parsed(setup)).toEqual({ success: true, data: setup });
    expect(
      parsed({ ...setup, entries: { leave: counting(28.5) } }),
    ).toMatchObject({ success: false });
  });

  it("from an older page, is taken where no Type's amounts leave their unit to the layers above", () => {
    const entries = {
      own: counting(10_200, "hours"),
      study: notCounting,
      gone: "withdrawn",
    };

    expect(parsed({ ...older, entries })).toEqual({
      success: true,
      data: { ...older, entries, inheritedUnits: {} },
    });
  });

  it("is refused where a Type's amounts leave their unit to the layers above, and it isn't said", () => {
    const entries = { leave: counting(25) };
    const rolling: TypeSettings = {
      ...notCounting,
      counting: {
        per: "rolling",
        allowance: 5,
        length: { count: 12, unit: "months" },
        runs: "backward",
        proRate: false,
      },
    };

    expect(parsed({ ...older, entries }).success).toBe(false);
    expect(parsed({ ...older, entries: { rolling } }).success).toBe(false);
    expect(
      parsed({
        ...older,
        entries: { rolling },
        inheritedUnits: { rolling: "days" },
      }).success,
    ).toBe(true);
    expect(
      parsed({ ...older, entries, inheritedUnits: { other: "days" } }).success,
    ).toBe(false);
    // Nor by what every object has.
    expect(
      parsed({
        ...older,
        entries: { constructor: counting(25) },
        inheritedUnits: {},
      }).success,
    ).toBe(false);
  });

  it.each([
    null,
    [],
    "setup",
    { ...older, entries: null },
    { ...older, entries: [counting(25)] },
    { ...older, entries: { leave: null } },
    { ...older, entries: { leave: "days" } },
    { ...older, entries: { leave: {} } },
    { ...older, entries: { leave: { ...notCounting, counting: null } } },
    {
      ...older,
      entries: { leave: counting(25) },
      inheritedUnits: { leave: "weeks" },
    },
    {
      ...older,
      entries: { leave: counting(25) },
      inheritedUnits: { leave: null },
    },
    { ...older, entries: { leave: counting(25) }, inheritedUnits: null },
    { ...older, entries: { leave: counting(25) }, inheritedUnits: "days" },
  ])("is refused, never thrown, malformed: %j", (setup) => {
    expect(parsed(setup).success).toBe(false);
  });
});
