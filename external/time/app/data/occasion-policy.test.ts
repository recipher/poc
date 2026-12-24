// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import { migrations } from "../../db/migrations/index.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  doesNotCount,
  noCarryOver,
  type OccasionSetting,
  settingsValues,
  type TypeSettings,
} from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { typeSettingsInput } from "./policy-input.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// A Type counted per Occasion on a Policy (ADR 0103): how it's set, stored,
// layered and said in History, what refuses it, and what the server a
// deploy behind makes of it. Each case names its own Types and Countries.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const data = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const today = "2026-06-15";

const annual: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};

/** Settings counted per Occasion, 3 days unless `setting` says otherwise. */
const perOccasion = (
  setting: Partial<OccasionSetting> = {},
  rest: Partial<TypeSettings> = {},
): TypeSettings => ({
  approval: false,
  backdating: 7,
  ...rest,
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3 },
    ...setting,
  },
});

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
  const result = await data.setPolicyType(id, typeId, settings);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

const entryOf = async (typeId: string) =>
  (await data.defaultPolicy()).entries[typeId];

describe("setting a Type per Occasion", () => {
  it.each([
    ["days", perOccasion({ gives: { allowance: 2.5 } })],
    ["hours, pro-rated", perOccasion({ unit: "hours", proRate: true })],
    ["weeks", perOccasion({ unit: "weeks" })],
    [
      "calendar days",
      perOccasion({ unit: "calendarDays", gives: { allowance: 366 } }),
    ],
    ["none at all", perOccasion({ gives: { allowance: 0 } })],
    [
      "no fixed amount, in hours",
      perOccasion({ unit: "hours", gives: { allowance: null } }),
    ],
    [
      "approval, backdated without limit",
      perOccasion({}, { approval: true, backdating: "unlimited" }),
    ],
  ])("is kept as it's set: %s", async (name, settings) => {
    for (const family of ["leave", "absence"] as const) {
      const type = await added(`Kept ${family} ${name}`, settings, family);

      expect(await entryOf(type.id)).toEqual(settings);
    }
  });

  it("turns into another way of counting and back, keeping nothing of the one before", async () => {
    const type = await added("Turned leave", annual);

    for (const settings of [
      perOccasion({ proRate: true }),
      { ...annual, counting: doesNotCount },
      perOccasion({ unit: "weeks" }),
      perOccasion({ unit: "calendarDays" }),
      annual,
    ]) {
      await set(type.id, settings);
      expect(await entryOf(type.id)).toEqual(settings);
    }
  });

  it("is said whole in the Policy's Change, which says nothing where nothing changed", async () => {
    const type = await added("Said leave");
    const settings = perOccasion({
      unit: "hours",
      gives: { allowance: 960 },
    });

    await set(type.id, settings);
    await set(type.id, settings);

    const { id } = await data.defaultPolicy();
    const { changes } = await readHistory(db, { record: "policy", id });
    const said = changes.filter(({ after }) => after && type.id in after);
    expect(said).toHaveLength(1);
    expect(said[0]!.after).toEqual({
      [type.id]: {
        approval: false,
        backdating: "days",
        backdatingDays: 7,
        counts: false,
        allowance: null,
        carryOverCap: null,
        carryOverExpiryMonths: null,
        carryOverDeficit: false,
        occasion: {
          unit: "hours",
          proRate: false,
          gives: { allowance: 960 },
        },
      },
    });
  });

  it("is had whole, by the check", async () => {
    const type = await added("Checked leave");
    const { id } = await data.defaultPolicy();
    const refused = (values: Record<string, unknown>) =>
      expect(
        owner
          .insertInto("policyTypes")
          .values({
            policyId: id,
            typeId: type.id,
            approval: true,
            backdating: "none",
            counts: false,
            unit: "weeks",
            proRate: false,
            occasionGives: "amount",
            occasionAllowance: "2",
            ...values,
          })
          .execute(),
      ).rejects.toThrow(/policy_types_occasion_check/);

    await refused({ unit: null });
    await refused({ proRate: null });
    await refused({ proRate: true });
    await refused({ occasionAllowance: "1.5" });
    await refused({ occasionAllowance: null });
    await refused({ occasionGives: "noFixedAmount" });
    await refused({ occasionGives: null });
    await refused({ unit: "hours" });
  });

  it("alone may be in calendar days, whole and not pro-rated, by the check", async () => {
    const type = await added("Checked annual leave");
    const { id } = await data.defaultPolicy();

    const perOccasion = {
      counts: false,
      occasionGives: "amount",
      proRate: false,
    } as const;
    for (const values of [
      { counts: true, allowance: "15" },
      { counts: false },
      { ...perOccasion, occasionAllowance: "15", proRate: true },
      { ...perOccasion, occasionAllowance: "1.5" },
    ]) {
      await expect(
        owner
          .insertInto("policyTypes")
          .values({
            policyId: id,
            typeId: type.id,
            approval: true,
            backdating: "none",
            unit: "calendarDays",
            ...values,
          })
          .execute(),
      ).rejects.toThrow(/policy_types_calendar_days_check/);
    }
  });
});

describe("what the form may send of a Type counted per Occasion", () => {
  const sent = settingsValues(perOccasion({ proRate: true }));
  const errorsOf = (values: Record<string, string>) =>
    typeSettingsInput
      .safeParse(values)
      .error?.issues.map(({ path, message }) => [path[0], message]);

  it("is what its settings come to", () => {
    for (const settings of [
      perOccasion({ proRate: true }),
      perOccasion({ unit: "hours", gives: { allowance: 450 } }),
      perOccasion({ unit: "weeks", gives: { allowance: null } }),
      perOccasion({ unit: "calendarDays", gives: { allowance: 15 } }),
    ]) {
      expect(typeSettingsInput.parse(settingsValues(settings))).toEqual(
        settings,
      );
    }
  });

  it.each([
    ["Accrual", { accrual: "monthly" }],
    ["a Waiting period", { waitingPeriod: "none" }],
    ["a carry-over rule", { carriesOver: "on", carryOverNoLimit: "on" }],
    ["a deficit that carries", { deficitCarries: "on" }],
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
      ["counts", expect.stringMatching(/^A Type counted per Occasion has no/)],
    ]);
  });

  it("is refused with no unit of its own, or an amount its unit can't hold", () => {
    const unitless = Object.entries(sent).filter(([field]) => field !== "unit");
    expect(errorsOf(Object.fromEntries(unitless))).toEqual([
      ["unit", "Choose days, hours, weeks or calendar days"],
    ]);
    expect(
      errorsOf({ ...sent, unit: "inherit", inheritedUnit: "days" }),
    ).toEqual([["unit", "Choose days, hours, weeks or calendar days"]]);
    expect(
      errorsOf({ ...sent, unit: "weeks", occasionAllowance: "1.5" }),
    ).toEqual([
      ["occasionAllowance", "Give an Allowance in whole weeks, from 0 to 366"],
    ]);
    for (const occasionAllowance of ["1.5", "367"]) {
      expect(
        errorsOf({ ...sent, unit: "calendarDays", occasionAllowance }),
      ).toEqual([
        [
          "occasionAllowance",
          "Give an Allowance in whole calendar days, from 0 to 366",
        ],
      ]);
    }
    expect(errorsOf({ ...sent, occasionAllowance: "" })).toEqual([
      [
        "occasionAllowance",
        "Give an Allowance in whole or half days, from 0 to 366",
      ],
    ]);
  });
});

describe("calendar days", () => {
  it("are refused for a Type counted any other way", () => {
    for (const counting of [
      annual.counting,
      doesNotCount,
      {
        per: "rolling",
        unit: "days",
        allowance: 5,
        length: { count: 12, unit: "months" },
        runs: "backward",
        proRate: false,
      },
    ] satisfies TypeSettings["counting"][]) {
      const values = settingsValues({ ...annual, counting });
      expect(
        typeSettingsInput
          .safeParse({ ...values, unit: "calendarDays" })
          .error?.issues.map(({ path }) => path[0]),
      ).toContain("unit");
    }
    expect(
      typeSettingsInput
        .safeParse({
          counts: "arrival",
          unit: "calendarDays",
          noLimit: "on",
          windowCloses: "1",
          windowClosesUnit: "years",
        })
        .error?.issues.map(({ path }) => path[0]),
    ).toEqual(["unit"]);
  });

  it("are never pro-rated, even where a form says so", () => {
    const sent = settingsValues(
      perOccasion({ unit: "calendarDays", proRate: true }),
    );
    expect(typeSettingsInput.parse(sent).counting).toMatchObject({
      unit: "calendarDays",
      proRate: false,
    });
  });
});

describe("a Type counted per Occasion among a stack's layers", () => {
  it("is replaced whole by the lowest layer that sets it, which may give less", async () => {
    const type = await added(
      "Layered leave",
      perOccasion({ proRate: true, gives: { allowance: 10 } }),
    );
    const country = await data.addPolicy("FJ", null);
    if (!country.ok) throw new Error("Fiji was refused");
    const less = perOccasion(
      { unit: "weeks", gives: { allowance: 1 } },
      { approval: true, backdating: "none" },
    );

    expect((await data.setPolicyType(country.value.id, type.id, less)).ok).toBe(
      true,
    );

    const { types } = effectivePolicy({
      policies: await data.policiesInUse(),
      types: await data.listTypes(),
      worker: { country: "FJ", accountId: null },
      accountArchived: false,
    });
    expect(types.find(({ type: { id } }) => id === type.id)?.settings).toEqual(
      less,
    );
  });

  it("isn't one Holidays may float into, nor one they float into may become", async () => {
    const type = await added("Unfloated leave", perOccasion());
    const floated = await added("Floated leave", annual);
    const country = await data.addPolicy("TO", null);
    if (!country.ok) throw new Error("Tonga was refused");
    const { id } = country.value;

    expect(
      await data.setHolidays(id, { kind: "floating", typeId: type.id }, today),
    ).toEqual({ ok: false, failure: "typeNotCounting" });
    await data.setHolidays(id, { kind: "floating", typeId: floated.id }, today);
    expect(await data.setPolicyType(id, floated.id, perOccasion())).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Tonga"],
    });
  });

  it("may give another Type Protected days and pause its Accrual", async () => {
    const type = await added("Protecting leave", perOccasion());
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

    const protectedType = await added("Protected annual leave", settings);

    expect(await entryOf(protectedType.id)).toEqual(settings);
  });
});

describe("the server a deploy behind", () => {
  /** A whole set as that server upserts it, knowing no per-Occasion column. */
  const older = (typeId: string, values: ReturnType<typeof sql>) =>
    sql`
      insert into policy_types (policy_id, type_id, withdrawn, approval,
        backdating, counts, unit, allowance, window_opens_weeks,
        window_closes, window_closes_unit, pro_rate)
      select id, ${typeId}, ${values} from policies where country is null
      on conflict (policy_id, type_id) do update set
        withdrawn = excluded.withdrawn, approval = excluded.approval,
        backdating = excluded.backdating, backdating_days = null,
        counts = excluded.counts, unit = excluded.unit,
        allowance = excluded.allowance,
        window_opens_weeks = excluded.window_opens_weeks,
        window_closes = excluded.window_closes,
        window_closes_unit = excluded.window_closes_unit,
        pro_rate = excluded.pro_rate
    `.execute(db);

  it("reads it as a Type that doesn't count", async () => {
    const type = await added("Older read leave", perOccasion());

    const row = await db
      .selectFrom("policyTypes")
      .select(["withdrawn", "approval", "counts", "allowance"])
      .select(["windowOpensWeeks", "backdating", "backdatingDays"])
      .where("typeId", "=", type.id)
      .executeTakeFirstOrThrow();

    expect(row).toEqual({
      withdrawn: false,
      approval: false,
      counts: false,
      allowance: null,
      windowOpensWeeks: null,
      backdating: "days",
      backdatingDays: 7,
    });
  });

  it("is left Types in weeks when only calendar days are undone", async () => {
    const type = await added(
      "Undone marriage leave",
      perOccasion({ unit: "calendarDays", gives: { allowance: 15 } }),
    );
    const migration =
      migrations["2026123420_count_occasions_in_calendar_days"]!;

    await migration.down!(owner);
    await migration.up(owner);

    expect(await entryOf(type.id)).toEqual(
      perOccasion({ unit: "weeks", gives: { allowance: 3 } }),
    );
  });

  it("is left Types that don't count when the migration is undone", async () => {
    const type = await added("Undone leave", perOccasion({ unit: "weeks" }));
    const migration = migrations["2026123380_add_policy_types_per_occasion"]!;

    await migration.down!(owner);
    await migration.up(owner);

    expect(await entryOf(type.id)).toEqual({
      ...perOccasion(),
      counting: doesNotCount,
    });
  });

  it("writes what it says over it, whole, whichever way that counts", async () => {
    const type = await added("Older written leave");
    for (const [values, expected] of [
      [
        sql`false, true, 'none', false, null, null::numeric, null::smallint, null::smallint, null, null::boolean`,
        { approval: true, backdating: "none", counting: doesNotCount },
      ],
      [
        sql`false, true, 'none', true, null, 25::numeric, null::smallint, null::smallint, null, null::boolean`,
        annual,
      ],
      [
        sql`false, true, 'none', true, 'days', 25::numeric, null::smallint, null::smallint, null, true`,
        {
          ...annual,
          counting: { ...annual.counting, unit: "days", proRate: true },
        },
      ],
      [
        sql`false, true, 'unlimited', false, 'weeks', null::numeric, 0::smallint, 1::smallint, 'years', null::boolean`,
        {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "arrival",
            unit: "weeks",
            allowance: null,
            allowanceForSeveral: null,
            window: {
              opensWeeksBefore: 0,
              closes: { count: 1, unit: "years" },
            },
            mostBlocks: null,
          },
        },
      ],
      [
        sql`true, null::boolean, null, null::boolean, null, null::numeric, null::smallint, null::smallint, null, null::boolean`,
        "withdrawn",
      ],
    ] as const) {
      for (const unit of ["weeks", "calendarDays", "days"] as const) {
        await set(type.id, perOccasion({ unit }));

        await older(type.id, values);

        expect(await entryOf(type.id)).toEqual(expected);
      }
    }
  });
});

describe("Time off of a Type counted per Occasion", () => {
  const earlier = seededWorkers.find(({ country }) => country === "GB")!;
  const whole = { startsAfternoon: false, endsMorning: false };

  it.each([
    ["weeks", "2026-09"],
    ["calendarDays", "2027-06"],
  ] as const)(
    "entered before its Type counted so, keeps its Working days when that's in %s",
    async (unit, month) => {
      const type = await added(`Earlier leave in ${unit}`, annual);
      const asked = await timeOff.addTimeOff(
        {
          workerId: earlier.id,
          typeId: type.id,
          firstDay: `${month}-21`,
          lastDay: `${month}-22`,
          ...whole,
        },
        today,
      );
      if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
      await set(type.id, perOccasion({ unit }));

      // Thursday to Monday, over a weekend.
      const changed = await timeOff.changeOwnTimeOff(
        {
          ...whole,
          id: asked.value.id,
          workerId: earlier.id,
          firstDay: `${month}-24`,
          lastDay: `${month}-28`,
        },
        today,
      );

      expect(changed).toMatchObject({ ok: true, value: { days: 3 } });
      expect(publisher.published.at(-1)).toMatchObject({
        detail: { timeOff: { days: 3 }, unit: "days" },
      });
    },
  );
});
