// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  type DayUnit,
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { settingsValues } from "../lib/type-settings/index.ts";
import type { Steps } from "../lib/steps.ts";
import { createPoliciesData } from "./policies.server.ts";
import {
  policySetupInput,
  settingsErrors,
  typeSettingsInput,
} from "./policy-input.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Type's Steps (ADR 0105), set with the rest of its settings in a Policy
// and read through the Effective Policy. Each case uses its own Countries
// and Types, so none clashes with another's.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

/** 26 days at 1 year, 30 at 5. */
const steps: Steps = {
  countFrom: "reachedIn",
  list: [
    { months: 12, allowance: 26 },
    { months: 60, allowance: 30 },
  ],
};

/** Annual leave of 25 days, or `allowance` in `unit`, with `steps` if given. */
const annual = (
  steps?: Steps,
  { allowance = 25, unit }: { allowance?: number; unit?: DayUnit } = {},
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    ...(unit && { unit }),
    allowance,
    carryOver: noCarryOver,
    ...(steps && { steps }),
  },
});

async function added(name: string) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

async function addedPolicy(country: Country, accountId: string | null = null) {
  const result = await data.addPolicy({ country, region: null, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value;
}

async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await data.setPolicyType(policyId, typeId, settings, setUpDay);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

const defaultEntry = async (typeId: string) =>
  (await data.defaultPolicy()).entries[typeId];

describe("a Type's Steps", () => {
  it("are set with the rest of its settings, and said in the Policy's Change", async () => {
    const type = await added("Stepped leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual());

    await set(id, type.id, annual({ ...steps, countFrom: "next" }));

    expect(await defaultEntry(type.id)).toEqual(
      annual({ ...steps, countFrom: "next" }),
    );
    const [change] = (await readHistory(db, { record: "policy", id })).changes;
    expect(change.before?.[type.id]).not.toHaveProperty("steps");
    expect(change.after[type.id]).toMatchObject({
      steps: { ...steps, countFrom: "next" },
    });
  });

  it("are kept in order of service, replaced whole, and the same ones write nothing", async () => {
    const type = await added("Replaced stepped leave");
    const { id } = await data.defaultPolicy();
    await set(
      id,
      type.id,
      annual({ ...steps, list: [...steps.list].reverse() }),
    );
    expect(await defaultEntry(type.id)).toEqual(annual(steps));

    const { version } = await data.defaultPolicy();
    await set(id, type.id, annual(steps));
    expect((await data.defaultPolicy()).version).toBe(version);

    const one = { ...steps, list: [{ months: 24, allowance: 28.5 }] };
    await set(id, type.id, annual(one));
    expect(await defaultEntry(type.id)).toEqual(annual(one));

    // An empty list is none.
    await set(id, type.id, annual({ ...steps, list: [] }));
    expect(await defaultEntry(type.id)).toEqual(annual());
  });

  it("are in the Type's unit: minutes in hours, its own or the layer above's", async () => {
    const type = await added("Hourly stepped leave");
    const defaults = await data.defaultPolicy();
    const country = await addedPolicy("PT");
    const inMinutes: Steps = {
      countFrom: "reachedIn",
      list: [{ months: 12, allowance: 12_030 }],
    };
    await set(
      defaults.id,
      type.id,
      annual(inMinutes, { allowance: 12_000, unit: "hours" }),
    );
    await set(country.id, type.id, annual(inMinutes, { allowance: 9_000 }));

    expect(await defaultEntry(type.id)).toEqual(
      annual(inMinutes, { allowance: 12_000, unit: "hours" }),
    );
    expect(
      (await data.policiesInUse()).find(({ id }) => id === country.id)!.entries[
        type.id
      ],
    ).toEqual(annual(inMinutes, { allowance: 9_000 }));
  });

  it("come whole from the lowest Policy that sets the Type, whose none overrides the layer above", async () => {
    const type = await added("Layered stepped leave");
    const country = await addedPolicy("DK");
    const account = await addedPolicy("DK", acme);
    await set(country.id, type.id, annual(steps));
    const effective = async () => {
      const { types } = effectivePolicy({
        policies: await data.policiesInUse(),
        types: [type],
        worker: { country: "DK", region: null, accountId: acme },
        accountArchived: false,
      });
      const { counting } = types[0]!.settings;
      return counting.per === "leaveYear" ? counting.steps : undefined;
    };
    expect(await effective()).toEqual(steps);

    const own: Steps = {
      countFrom: "next",
      list: [{ months: 36, allowance: 31 }],
    };
    await set(account.id, type.id, annual(own));
    expect(await effective()).toEqual(own);

    await set(account.id, type.id, annual());
    expect(await effective()).toBeUndefined();

    await data.clearPolicyType(account.id, type.id, setUpDay);
    expect(await effective()).toEqual(steps);
  });

  it("are refused, writing nothing, unless each gives more than the one before, at 1 month to 50 years, each once", async () => {
    const type = await added("Refused stepped leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual(steps));

    for (const list of [
      [{ months: 12, allowance: 25 }],
      [
        { months: 12, allowance: 27 },
        { months: 24, allowance: 27 },
      ],
      [
        { months: 12, allowance: 26 },
        { months: 12, allowance: 27 },
      ],
      [{ months: 0, allowance: 26 }],
      [{ months: 601, allowance: 26 }],
    ]) {
      expect(
        await data.setPolicyType(
          id,
          type.id,
          annual({ ...steps, list }),
          setUpDay,
        ),
      ).toEqual({ ok: false, failure: "stepsRefused" });
    }
    expect(await defaultEntry(type.id)).toEqual(annual(steps));
  });

  it("go when the Type stops counting per Leave year, or is withdrawn", async () => {
    const type = await added("Ended stepped leave");
    const country = await addedPolicy("FI");
    const entry = async () =>
      (await data.policiesInUse()).find(({ id }) => id === country.id)!.entries[
        type.id
      ];
    await set(country.id, type.id, annual(steps));
    await set(country.id, type.id, { ...annual(), counting: doesNotCount });
    await set(country.id, type.id, annual());
    expect(await entry()).toEqual(annual());

    await set(country.id, type.id, annual(steps));
    await data.withdrawPolicyType(country.id, type.id, setUpDay);
    await set(country.id, type.id, annual());
    expect(await entry()).toEqual(annual());
  });

  it("let the server a deploy behind edit a Type that has them, change its unit, stop it counting, and hand it back", async () => {
    const type = await added("Older stepped leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual(steps));

    // As the server a deploy behind writes, knowing nothing of them, as
    // the App's role.
    const older = (values: object) =>
      db
        .updateTable("policyTypes")
        .set(values)
        .where("policyId", "=", id)
        .where("typeId", "=", type.id)
        .execute();
    await older({ allowance: "20" });
    expect(await defaultEntry(type.id)).toEqual(
      annual(steps, { allowance: 20 }),
    );
    // In another unit, its Steps no longer say anything.
    await older({ unit: "hours", allowance: null, allowanceMinutes: 9_600 });
    expect(await defaultEntry(type.id)).toEqual(
      annual(undefined, { allowance: 9_600, unit: "hours" }),
    );
    await older({ unit: null, counts: false, allowanceMinutes: null });
    expect(await defaultEntry(type.id)).toMatchObject({
      counting: doesNotCount,
    });
    await db
      .deleteFrom("policyTypes")
      .where("policyId", "=", id)
      .where("typeId", "=", type.id)
      .execute();
    expect(await defaultEntry(type.id)).toBeUndefined();
  });
});

describe("the form's Steps", () => {
  /** What the form refuses of `steps` over `annual`'s other fields. */
  const refused = (
    steps: unknown,
    settings: Parameters<typeof annual>[1] = {},
  ) => {
    const parsed = typeSettingsInput.safeParse({
      ...settingsValues(annual(undefined, settings), "days"),
      steps: typeof steps === "string" ? steps : JSON.stringify(steps),
    });
    return parsed.success ? {} : settingsErrors(parsed.error);
  };
  const line = (years: string, months: string, allowance: string) => ({
    years,
    months,
    allowance,
  });

  it("are sent and read whole, in days or in hours, whether the unit is its own or left to the layers above", () => {
    const inHours: Steps = {
      countFrom: "next",
      list: [
        { months: 18, allowance: 12_150 },
        { months: 30, allowance: 12_600 },
      ],
    };
    for (const settings of [
      annual({ ...steps, countFrom: "next" }, { unit: "days" }),
      annual(inHours, { allowance: 12_000, unit: "hours" }),
      annual(undefined, { unit: "days" }),
    ]) {
      expect(typeSettingsInput.parse(settingsValues(settings, "days"))).toEqual(
        settings,
      );
    }
    const inheriting = annual(inHours, { allowance: 12_000 });
    expect(
      typeSettingsInput.parse(settingsValues(inheriting, "hours")),
    ).toEqual(inheriting);
  });

  it("are part of a Policy set up in one go", () => {
    const entry = annual(steps, { unit: "days" });
    const setup = {
      leaveYear: null,
      holidays: null,
      timesheet: null,
      entries: { leave: entry },
    };
    expect(policySetupInput.parse(JSON.stringify(setup)).entries).toEqual({
      leave: entry,
    });
  });

  it("are put in order of service, years and months together", () => {
    const { counting } = typeSettingsInput.parse({
      ...settingsValues(annual(), "days"),
      steps: JSON.stringify([line("5", "", "30"), line("1", "6", "26.5")]),
    });
    expect(counting).toMatchObject({
      steps: {
        countFrom: "reachedIn",
        list: [
          { months: 18, allowance: 26.5 },
          { months: 60, allowance: 30 },
        ],
      },
    });
  });

  it("are refused on their own line, by the one before in order of service", () => {
    expect(refused([line("5", "0", "26"), line("1", "0", "27")])).toEqual({
      "steps.0": "More than the 27 days before it",
    });
    expect(refused([line("2", "0", "26"), line("2", "0", "27")])).toEqual({
      "steps.1": "There’s already a Step at 2 years",
    });
    for (const [years, months] of [
      ["", ""],
      ["0", "0"],
      ["50", "1"],
      ["1.5", "0"],
      ["-1", "24"],
      ["1", "x"],
    ] as const) {
      expect(refused([line(years, months, "26")])).toEqual({
        "steps.0": "1 month to 50 years",
      });
    }
    expect(refused([line("1", "0", ""), line("2", "0", "26.3")])).toEqual({
      "steps.0": "Give an Allowance in whole or half days, from 0 to 366",
      "steps.1": "Give an Allowance in whole or half days, from 0 to 366",
    });
  });

  it("say what's before one in hours and minutes", () => {
    expect(
      refused(
        [
          { ...line("1", "0", "202"), allowanceMinutes: "30" },
          { ...line("2", "0", "202"), allowanceMinutes: "30" },
        ],
        { allowance: 12_000, unit: "hours" },
      ),
    ).toEqual({ "steps.1": "More than the 202h 30m before it" });
  });

  it("refuse the Allowance too where it's no less than the first, for the dialog with no lines", () => {
    expect(refused([line("1", "6", "25")])).toEqual({
      allowance:
        "Give less than its first Step, 25 days at 1 year 6 months, or change its Steps first",
      "steps.0": "More than the 25 days before it",
    });
  });

  it("are refused when malformed, or sent for a Type not counted per Leave year", () => {
    for (const steps of ["nonsense", "{}", [1], [{ years: 1 }]]) {
      expect(refused(steps)).toHaveProperty("steps");
    }
    const parsed = typeSettingsInput.safeParse({
      ...settingsValues(
        {
          ...annual(),
          counting: {
            per: "rolling",
            unit: "days",
            allowance: 5,
            length: { count: 12, unit: "months" },
            runs: "backward",
            proRate: false,
          },
        },
        "days",
      ),
      steps: JSON.stringify([line("1", "0", "26")]),
    });
    expect(settingsErrors(parsed.error!)).toEqual({
      counts:
        "A Type counted per Rolling period has no Steps, Accrual, Waiting period, Carry-over, Protected days or Scheduling rules of its own",
    });
  });
});
