// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { migrations } from "../../db/migrations/index.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { settingsValues } from "../lib/type-settings/index.ts";
import type { RollingSetting } from "../lib/rolling-setting.ts";
import { createPoliciesData } from "./policies.server.ts";
import { typeSettingsInput } from "./policy-input.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Type counted per Rolling period on a Policy (ADR 0103): how it's set,
// stored, layered and said in History, and what the server a deploy behind
// makes of it. Each case names its own Types and Countries.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher<TimeEvent>());
const today = "2026-06-15";

const annual: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};

/** Settings counted per Rolling period: 5 days in any 12 months, unless `setting` says otherwise. */
const perRolling = (
  setting: Partial<RollingSetting> = {},
  rest: Partial<TypeSettings> = {},
): TypeSettings => ({
  approval: false,
  backdating: 7,
  ...rest,
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: true,
    ...setting,
  },
});

/** As `perRolling`, its unit left to the layers above. */
const inheriting = (setting: Partial<RollingSetting> = {}): TypeSettings => {
  const settings = perRolling(setting);
  const counting = { ...(settings.counting as RollingSetting) };
  delete counting.unit;
  return { ...settings, counting: { per: "rolling", ...counting } };
};

/** Adds a Type, in the Default as `settings` where given. */
async function added(
  name: string,
  settings?: TypeSettings,
  family: "leave" | "absence" = "leave",
) {
  const result = await data.addType({ name, family });
  if (!result.ok) throw new Error(`${name} was refused`);
  if (settings) await set(result.value.id, settings);
  return result.value;
}

/** Sets the Type with `typeId` in the Default, failing if it's refused. */
async function set(typeId: string, settings: TypeSettings) {
  const { id } = await data.defaultPolicy();
  const result = await data.setPolicyType(id, typeId, settings, setUpDay);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

const entryOf = async (typeId: string) =>
  (await data.defaultPolicy()).entries[typeId];

/** What a Worker in `country` with no Account is given of the Type. */
const givenIn = async (country: "FJ" | "TO", typeId: string) =>
  effectivePolicy({
    policies: await data.policiesInUse(),
    types: await data.listTypes(),
    worker: { country, region: null, accountId: null },
    accountArchived: false,
  }).types.find(({ type }) => type.id === typeId)?.settings;

describe("setting a Type per Rolling period", () => {
  it.each([
    ["days", perRolling({ allowance: 2.5 })],
    ["hours, not pro-rated", perRolling({ unit: "hours", proRate: false })],
    ["weeks long", perRolling({ length: { count: 52, unit: "weeks" } })],
    [
      "from the first day taken",
      perRolling({ runs: "forward", unit: "hours", allowance: 4800 }),
    ],
    ["none at all", perRolling({ allowance: 0 })],
    ["the unit left to the layers above", inheriting()],
    [
      "approval, backdated without limit",
      perRolling({}, { approval: true, backdating: "unlimited" }),
    ],
  ])("is kept as it's set: %s", async (name, settings) => {
    for (const family of ["leave", "absence"] as const) {
      const type = await added(`Kept ${family} ${name}`, settings, family);

      expect(await entryOf(type.id)).toEqual(settings);
    }
  });

  it("turns into another way of counting and back, keeping nothing of the one before", async () => {
    const type = await added("Turned leave", annual);
    const perOccasion: TypeSettings = {
      ...annual,
      counting: {
        per: "occasion",
        unit: "weeks",
        proRate: false,
        gives: { allowance: 1, deadline: null, mostBlocks: null },
      },
    };

    for (const settings of [
      perRolling(),
      perOccasion,
      perRolling({ unit: "hours" }),
      perRolling({ runs: "forward" }),
      { ...annual, counting: doesNotCount },
      perRolling(),
      annual,
    ]) {
      await set(type.id, settings);
      expect(await entryOf(type.id)).toEqual(settings);
    }
  });

  it("is said whole in the Policy's Change, which says nothing where nothing changed", async () => {
    const type = await added("Said leave");
    const settings = perRolling({ unit: "hours", allowance: 2400 });

    await set(type.id, settings);
    await set(type.id, settings);
    await set(
      type.id,
      perRolling({
        unit: "hours",
        allowance: 2400,
        length: { count: 6, unit: "months" },
      }),
    );

    const { id } = await data.defaultPolicy();
    const { changes } = await readHistory(db, { record: "policy", id });
    const said = changes.filter(({ after }) => after && type.id in after);
    expect(said).toHaveLength(2);
    expect(said[1]!.after).toEqual({
      [type.id]: {
        approval: false,
        backdating: "days",
        backdatingDays: 7,
        counts: false,
        allowance: null,
        carryOverCap: null,
        carryOverExpiryMonths: null,
        carryOverDeficit: false,
        rolling: {
          unit: "hours",
          allowanceMinutes: 2400,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: true,
        },
      },
    });
  });

  it("is had whole, by the check", async () => {
    const type = await added("Checked leave");
    const { id } = await data.defaultPolicy();
    const row = (values: Record<string, unknown>) =>
      owner.insertInto("policyTypes").values({
        policyId: id,
        typeId: type.id,
        approval: true,
        backdating: "none",
        counts: false,
        unit: "days",
        proRate: false,
        rollingRuns: "backward",
        rollingLength: 12,
        rollingLengthUnit: "months",
        rollingAllowance: "5",
        ...values,
      });
    for (const values of [
      { rollingRuns: null },
      { rollingLength: null },
      { rollingLength: 13 },
      { rollingLength: 53, rollingLengthUnit: "weeks" },
      { rollingLengthUnit: null },
      { rollingAllowance: null },
      { rollingAllowanceMinutes: 60 },
      { unit: "hours" },
      { unit: "weeks" },
      { proRate: null },
      { occasionGives: "noFixedAmount" },
    ]) {
      await expect(row(values).execute()).rejects.toThrow(
        /policy_types_(rolling|unit_amounts)_check/,
      );
    }
  });
});

describe("what the form may send of a Type counted per Rolling period", () => {
  const sent = settingsValues(perRolling(), "days");
  const errorsOf = (values: Record<string, string>) =>
    typeSettingsInput
      .safeParse(values)
      .error?.issues.map(({ path, message }) => [path[0], message]);

  it("is what its settings come to", () => {
    for (const settings of [
      perRolling(),
      perRolling({ unit: "hours", allowance: 450, proRate: false }),
      inheriting({ length: { count: 1, unit: "weeks" } }),
      perRolling({ runs: "forward" }),
    ]) {
      expect(typeSettingsInput.parse(settingsValues(settings, "days"))).toEqual(
        settings,
      );
    }
    expect(
      typeSettingsInput.parse(
        settingsValues(inheriting({ allowance: 450 }), "hours"),
      ),
    ).toEqual(inheriting({ allowance: 450 }));
  });

  it.each([
    ["Accrual", { accrual: "monthly" }],
    ["a Waiting period", { waitingPeriod: "none" }],
    ["a carry-over rule", { carriesOver: "on", carryOverNoLimit: "on" }],
    ["Protected days", { "protectedBy.01KH": "never" }],
    ["a Type pausing it", { "pausedBy.01KH": "on" }],
    [
      "Scheduling rules",
      {
        schedulingRules: JSON.stringify([
          { kind: "mostInOneBlock", length: { amount: 5, unit: "days" } },
        ]),
      },
    ],
  ])("is refused with %s", (_, values) => {
    expect(errorsOf({ ...sent, ...values })).toEqual([
      [
        "counts",
        expect.stringMatching(/^A Type counted per Rolling period has no/),
      ],
    ]);
  });

  it("is refused in weeks, with a length out of bounds, or running neither way", () => {
    expect(errorsOf({ ...sent, unit: "weeks" })).toContainEqual([
      "unit",
      "Choose days, hours or calendar days",
    ]);
    expect(errorsOf({ ...sent, rollingAllowance: "" })).toEqual([
      [
        "rollingAllowance",
        "Give an Allowance in whole or half days, from 0 to 366",
      ],
    ]);
    for (const rollingLength of ["", "0", "1.5", "13"]) {
      expect(errorsOf({ ...sent, rollingLength })).toEqual([
        ["rollingLength", "Give a whole number of months from 1 to 12"],
      ]);
    }
    expect(
      errorsOf({ ...sent, rollingLength: "53", rollingLengthUnit: "weeks" }),
    ).toEqual([["rollingLength", "Give a whole number of weeks from 1 to 52"]]);
    for (const rollingRuns of ["", "sideways"]) {
      expect(errorsOf({ ...sent, rollingRuns })).toEqual([
        [
          "rollingRuns",
          "Choose from the first day taken, or back from each day taken",
        ],
      ]);
    }
  });
});

describe("a Type counted per Rolling period among a stack's layers", () => {
  it("takes its unit from the layers above, which may not change it under it", async () => {
    const type = await added("Layered leave", {
      ...annual,
      counting: { ...annual.counting, unit: "hours", allowance: 9000 },
    } as TypeSettings);
    const country = await data.addPolicy({
      country: "FJ",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Fiji was refused");

    expect(
      (
        await data.setPolicyType(
          country.value.id,
          type.id,
          inheriting({ allowance: 2400 }),
          setUpDay,
        )
      ).ok,
    ).toBe(true);
    expect(await givenIn("FJ", type.id)).toEqual(
      perRolling({ unit: "hours", allowance: 2400 }),
    );

    const { id } = await data.defaultPolicy();
    expect(
      await data.setPolicyType(id, type.id, perRolling(), setUpDay),
    ).toEqual({
      ok: false,
      failure: "unitInherited",
      policies: ["Fiji"],
    });
  });

  it("isn't one Holidays may float into, but may protect and pause another", async () => {
    const type = await added("Protecting leave", perRolling());
    const country = await data.addPolicy({
      country: "TO",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Tonga was refused");
    expect(
      await data.setHolidays(
        country.value.id,
        { kind: "floating", typeId: type.id },
        today,
      ),
    ).toEqual({ ok: false, failure: "typeNotCounting" });

    const settings: TypeSettings = {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        accrual: "monthly",
        pausedBy: [type.id],
        carryOver: {
          ...noCarryOver,
          protectedBy: [{ typeId: type.id, expiryMonths: 12 }],
        },
      },
    };
    const other = await added("Protected annual leave", settings);
    expect(await entryOf(other.id)).toEqual(settings);
  });
});

describe("the server a deploy behind", () => {
  /** A whole set as that server upserts it, knowing no per-Rolling-period column. */
  const older = (typeId: string, values: ReturnType<typeof sql>) =>
    sql`
      insert into policy_types (policy_id, type_id, withdrawn, approval,
        backdating, counts, unit, allowance, pro_rate, occasion_gives)
      select id, ${typeId}, ${values} from policies where country is null
      on conflict (policy_id, type_id) do update set
        withdrawn = excluded.withdrawn, approval = excluded.approval,
        backdating = excluded.backdating, backdating_days = null,
        counts = excluded.counts, unit = excluded.unit,
        allowance = excluded.allowance, pro_rate = excluded.pro_rate,
        occasion_gives = excluded.occasion_gives
    `.execute(db);

  it("reads it as a Type that doesn't count", async () => {
    const type = await added("Older read leave", perRolling());

    const row = await db
      .selectFrom("policyTypes")
      .select(["withdrawn", "counts", "allowance", "occasionGives"])
      .select("windowOpensWeeks")
      .where("typeId", "=", type.id)
      .executeTakeFirstOrThrow();

    expect(row).toEqual({
      withdrawn: false,
      counts: false,
      allowance: null,
      occasionGives: null,
      windowOpensWeeks: null,
    });
  });

  it("is left Types that don't count when the migration is undone", async () => {
    const type = await added("Undone leave", inheriting());
    const migration =
      migrations["2026123400_add_policy_types_per_rolling_period"]!;

    await migration.down!(owner);
    await migration.up(owner);

    expect(await entryOf(type.id)).toEqual({
      ...perRolling(),
      counting: doesNotCount,
    });
  });

  it("writes what it says over it, whole, whichever way that counts", async () => {
    const type = await added("Older written leave");
    for (const [values, expected] of [
      [
        sql`false, true, 'none', false, null, null::numeric, null::boolean, null`,
        { approval: true, backdating: "none", counting: doesNotCount },
      ],
      [
        sql`false, true, 'none', true, null, 25::numeric, null::boolean, null`,
        annual,
      ],
      [
        sql`false, true, 'none', false, 'days', null::numeric, false, 'noFixedAmount'`,
        {
          approval: true,
          backdating: "none",
          counting: {
            per: "occasion",
            unit: "days",
            proRate: false,
            gives: { allowance: null, deadline: null, mostBlocks: null },
          },
        },
      ],
      [
        sql`true, null::boolean, null, null::boolean, null, null::numeric, null::boolean, null`,
        "withdrawn",
      ],
    ] as const) {
      for (const settings of [perRolling(), inheriting()]) {
        await set(type.id, settings);

        await older(type.id, values);

        expect(await entryOf(type.id)).toEqual(expected);
      }
    }
  });

  it("can't change the unit above a Policy that leaves its own to it, nor stop it being one", async () => {
    const hours = sql`false, true, 'none', false, 'hours', null::numeric, null::boolean, null`;
    const days = sql`false, true, 'none', false, 'days', null::numeric, null::boolean, null`;
    const type = await added("Older unit leave");
    await older(type.id, days);
    const country = await data.addPolicy({
      country: "FJ",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Fiji was refused");
    const account = await data.addPolicy({
      country: "FJ",
      region: null,
      accountId: seededAccount("Acme Construction"),
    });
    if (!account.ok) throw new Error("Its Account was refused");
    const setIn = async (id: string, settings: TypeSettings) =>
      expect(
        (await data.setPolicyType(id, type.id, settings, setUpDay)).ok,
      ).toBe(true);
    await setIn(country.value.id, inheriting());

    await expect(older(type.id, hours)).rejects.toThrow(
      /leaves its unit to this one/,
    );
    expect(await givenIn("FJ", type.id)).toEqual(inheriting());

    // One that sets its own shields the layer below it.
    await setIn(country.value.id, perRolling({ unit: "days" }));
    await setIn(account.value.id, inheriting());
    await older(type.id, hours);
    await expect(
      db
        .deleteFrom("policyTypes")
        .where("policyId", "=", country.value.id)
        .where("typeId", "=", type.id)
        .execute(),
    ).rejects.toThrow(/leaves its unit to this one/);
    // As one written in the unit above is no obstacle.
    await older(type.id, days);
    await older(
      type.id,
      sql`true, null::boolean, null, null::boolean, null, null::numeric, null::boolean, null`,
    );
  });
});
