// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { migrations } from "../../db/migrations/index.ts";
import type { DB } from "../../db/types.ts";
import type { OccasionCase } from "../lib/cases.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  doesNotCount,
  noCarryOver,
  type OccasionUnit,
  type TypeSettings,
} from "../lib/policies.ts";
import { settingsValues } from "../lib/type-settings/index.ts";
import { createPoliciesData } from "./policies.server.ts";
import { settingsErrors, typeSettingsInput } from "./policy-input.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Type's Cases on a Policy (ADR 0103): how a list is set, stored, layered
// and said in History, what refuses it, and what the server a deploy behind
// makes of it. Each case names its own Types and Countries.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher<TimeEvent>());

const aCase = (
  name: string,
  rest: Partial<Omit<OccasionCase, "name">> = {},
): OccasionCase => ({
  name,
  allowance: 3,
  deadline: null,
  mostBlocks: null,
  ...rest,
});
/** In an order that isn't their names'. */
const family = [
  aCase("Marriage", {
    allowance: 5,
    deadline: { by: "start", count: 4, unit: "weeks" },
    mostBlocks: 1,
  }),
  aCase("Death of a parent"),
  aCase("A child’s illness", { allowance: null }),
];

const byCase = (
  cases: readonly OccasionCase[] = family,
  unit: OccasionUnit = "days",
  proRate = false,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "occasion", unit, proRate, gives: { cases } },
});
const oneAmount: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
  },
};

/** Adds a Type, in the Default as `settings`. */
async function added(name: string, settings: TypeSettings) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  await set(result.value.id, settings);
  return result.value;
}

async function set(typeId: string, settings: TypeSettings) {
  const { id } = await data.defaultPolicy();
  const result = await data.setPolicyType(id, typeId, settings, setUpDay);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

const entryOf = async (typeId: string) =>
  (await data.defaultPolicy()).entries[typeId];

describe("setting a Type's Cases", () => {
  it.each([
    ["days, in the order given", byCase()],
    ["hours, pro-rated", byCase([aCase("Marriage")], "hours", true)],
    ["weeks", byCase([aCase("Marriage")], "weeks")],
    ["calendar days", byCase([aCase("Marriage")], "calendarDays")],
    [
      "days, 50 of them",
      byCase(Array.from({ length: 50 }, (_, at) => aCase(`Case ${50 - at}`))),
    ],
  ])("is read back in %s", async (name, settings) => {
    const type = await added(`Family leave in ${name}`, settings);

    expect(await entryOf(type.id)).toEqual(settings);
  });

  it("replaces the list whole, and turns into one amount and back", async () => {
    const type = await added("Turning leave", byCase());
    for (const settings of [
      byCase([family[2]!, family[0]!]),
      oneAmount,
      byCase([aCase("Marriage", { allowance: 1 })]),
      { ...oneAmount, counting: doesNotCount },
    ]) {
      await set(type.id, settings);
      expect(await entryOf(type.id)).toEqual(settings);
    }
  });

  it("is a Change of the whole list, and of its order alone, but not of nothing", async () => {
    const type = await added("Listed leave", byCase());

    await set(type.id, byCase());
    await set(type.id, byCase([...family].reverse()));

    const { id } = await data.defaultPolicy();
    const { changes } = await readHistory(db, { record: "policy", id });
    const said = changes.filter(({ after }) => after && type.id in after);
    const cases = [
      {
        name: "Marriage",
        allowance: 5,
        deadline: { by: "start", count: 4, unit: "weeks" },
        mostBlocks: 1,
      },
      { name: "Death of a parent", allowance: 3 },
      { name: "A child’s illness", allowance: null },
    ];
    expect(said).toHaveLength(2);
    expect(said[1]!.after).toMatchObject({
      [type.id]: { occasion: { gives: { cases } } },
    });
    expect(said[0]!.after).toMatchObject({
      [type.id]: { occasion: { gives: { cases: [...cases].reverse() } } },
    });
  });

  it("is of the lowest layer that sets the Type, whole", async () => {
    const type = await added("Layered leave", byCase());
    const country = await data.addPolicy({
      country: "FJ",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Fiji was refused");
    const counting = async () =>
      effectivePolicy({
        policies: await data.policiesInUse(),
        types: await data.listTypes(),
        worker: { country: "FJ", region: null, accountId: null },
        accountArchived: false,
      }).types.find(({ type: { id } }) => id === type.id)?.settings.counting;
    expect(await counting()).toEqual(byCase().counting);

    const own = byCase([aCase("Moving home", { allowance: 1 })]);
    await data.setPolicyType(country.value.id, type.id, own, setUpDay);

    expect(await counting()).toEqual(own.counting);
  });
});

describe("the Cases a form may send", () => {
  const sent = settingsValues(byCase(), "days");
  const errorsOf = (cases: unknown, unit = "days") => {
    const parsed = typeSettingsInput.safeParse({
      ...sent,
      unit,
      cases: typeof cases === "string" ? cases : JSON.stringify(cases),
    });
    return parsed.error && settingsErrors(parsed.error);
  };
  const three = { occasionAllowance: "3" };

  it("are what their settings come to", () => {
    for (const settings of [
      byCase(),
      byCase([aCase("Marriage", { allowance: 450 })], "hours", true),
      byCase([aCase("Marriage", { allowance: 2 })], "weeks"),
    ]) {
      expect(typeSettingsInput.parse(settingsValues(settings, "days"))).toEqual(
        settings,
      );
    }
  });

  it("have their names trimmed", () => {
    expect(
      typeSettingsInput.parse({
        ...sent,
        cases: JSON.stringify([{ name: "  Marriage ", ...three }]),
      }).counting,
    ).toMatchObject({ gives: { cases: [{ name: "Marriage" }] } });
  });

  it("are 1 to 50, and a list of them", () => {
    const wrong = { cases: "List 1 to 50 Cases" };
    const many = (length: number) =>
      Array.from({ length }, (_, at) => ({ name: `Case ${at}`, ...three }));
    expect(errorsOf([])).toEqual(wrong);
    expect(errorsOf("")).toEqual(wrong);
    expect(errorsOf("Marriage")).toEqual(wrong);
    expect(errorsOf([3])).toEqual(wrong);
    expect(errorsOf(many(51))).toEqual(wrong);
    expect(errorsOf(many(50))).toBeUndefined();
  });

  it("each have a name of their own, up to 80 characters, whatever its capitals", () => {
    expect(
      errorsOf([
        { name: "Marriage", ...three },
        { name: " ", ...three },
        { name: "m".repeat(81), ...three },
        { name: "MARRIAGE ", ...three },
        { name: "m".repeat(80), ...three },
      ]),
    ).toEqual({
      "cases.1.name": "Give the Case a name",
      "cases.2.name": "Keep the name to 80 characters",
      "cases.3.name": "Another Case here has this name",
    });
  });

  it("each have an amount the Type's unit can hold, a Deadline and most Blocks within bounds", () => {
    expect(
      errorsOf(
        [
          { name: "Marriage", occasionAllowance: "1.5" },
          { name: "Move", noFixedAmount: "on" },
          {
            name: "Death",
            ...three,
            deadlineBy: "start",
            deadlineCount: "19",
            deadlineUnit: "years",
            blocksLimited: "on",
            mostBlocks: "0",
          },
        ],
        "weeks",
      ),
    ).toEqual({
      "cases.0.occasionAllowance":
        "Give an Allowance in whole weeks, from 0 to 366",
      "cases.2.deadlineCount": expect.any(String),
      "cases.2.mostBlocks": expect.any(String),
    });
  });
});

describe("the checks", () => {
  it("keep a list out of any Type with an amount, or that counts another way", async () => {
    const type = await added("Checked cases leave", byCase());
    for (const values of [
      { unit: null },
      { unit: "weeks", proRate: true },
    ] as const) {
      await expect(
        owner
          .updateTable("policyTypes")
          .set(values)
          .where("typeId", "=", type.id)
          .execute(),
      ).rejects.toThrow(/check/);
    }
    // An amount written over it drops the list.
    await set(type.id, oneAmount);
    expect(
      await db
        .selectFrom("policyTypeCases")
        .select("name")
        .where("typeId", "=", type.id)
        .execute(),
    ).toEqual([]);
  });

  it("hold each Case to its place, its name and its unit", async () => {
    const type = await added(
      "Bounded cases leave",
      byCase([aCase("Marriage")], "weeks"),
    );
    const { id: policyId } = await data.defaultPolicy();
    const refused = (values: Record<string, unknown>, check: RegExp) =>
      expect(
        owner
          .insertInto("policyTypeCases")
          .values({
            policyId,
            typeId: type.id,
            position: 1,
            name: "Death",
            unit: "weeks",
            allowance: "2",
            ...values,
          })
          .execute(),
      ).rejects.toThrow(check);

    await refused({ position: 50 }, /position_check/);
    await refused({ position: 0 }, /pkey/);
    await refused({ name: "Marriage" }, /name_key/);
    await refused({ name: " " }, /name_check/);
    await refused({ name: "m".repeat(81) }, /name_check/);
    await refused({ allowance: "1.5" }, /amount_check/);
    await refused({ allowanceMinutes: 60 }, /amount_check/);
    await refused({ deadlineBy: "start" }, /deadline_check/);
    await refused({ mostBlocks: 0 }, /most_blocks_check/);
  });
});

describe("the server a deploy behind", () => {
  it("reads a Type with Cases as one that doesn't count, whichever server that is", async () => {
    const type = await added("Older cases leave", byCase());

    const row = await db
      .selectFrom("policyTypes")
      .select(["withdrawn", "counts", "windowOpensWeeks"])
      .select(["occasionGives", "rollingRuns"])
      .where("typeId", "=", type.id)
      .executeTakeFirstOrThrow();

    expect(row).toEqual({
      withdrawn: false,
      counts: false,
      windowOpensWeeks: null,
      occasionGives: null,
      rollingRuns: null,
    });
  });

  it.each([
    [
      "that doesn't count",
      sql`counts = false, unit = null, pro_rate = null`,
      doesNotCount,
    ],
    [
      "with a yearly amount",
      sql`counts = true, unit = 'days', pro_rate = true, allowance = 25`,
      {
        per: "leaveYear",
        allowance: 25,
        unit: "days",
        proRate: true,
        carryOver: noCarryOver,
      },
    ],
    [
      "with one amount an Occasion",
      sql`occasion_gives = 'amount', occasion_allowance = 3`,
      oneAmount.counting,
    ],
  ])("writes one %s over it, whole", async (name, values, counting) => {
    const type = await added(`Overwritten leave ${name}`, byCase());

    await sql`update policy_types set ${values} where type_id = ${type.id}`.execute(
      db,
    );

    expect(await entryOf(type.id)).toEqual({ ...byCase(), counting });
    // And the list it left behind doesn't come back.
    await set(type.id, byCase([aCase("Marriage")]));
    expect(await entryOf(type.id)).toEqual(byCase([aCase("Marriage")]));
  });

  // Last, as it takes every case's lists.
  it("is left Types that don't count when the migration is undone", async () => {
    const lists = await Promise.all(
      (["days", "weeks", "calendarDays"] as const).map((unit) =>
        added(`Undone cases in ${unit}`, byCase([aCase("Marriage")], unit)),
      ),
    );
    const kept = await added("Kept leave", oneAmount);
    const migration = migrations["2026123450_create_policy_type_cases"]!;

    await migration.down!(owner);
    await migration.up(owner);

    for (const { id } of lists) {
      expect(await entryOf(id)).toEqual({
        ...oneAmount,
        counting: doesNotCount,
      });
    }
    expect(await entryOf(kept.id)).toEqual(oneAmount);
  });
});
