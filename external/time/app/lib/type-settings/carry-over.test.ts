import { expect, it, vi } from "vitest";

import type { CarryOverRule } from "../policies";
import { carryOverSetting, noCarryOverChange } from "./carry-over";

const { form, rows, change } = carryOverSetting;
const newId = () => "new";

/** Carries nothing, writes a deficit off and protects nothing. */
const nothing: CarryOverRule = {
  tiers: [{ cap: null, expiryMonths: null }],
  deficitCarries: false,
  protectedBy: [],
};

it.each<{
  name: string;
  unit: "days" | "hours";
  carryOver: CarryOverRule;
  sent: Record<string, string>;
  row: Parameters<typeof rows.read>[0];
  changed: Record<string, unknown>;
}>([
  {
    name: "two Tiers and protecting Types in days",
    unit: "days",
    carryOver: {
      tiers: [
        { cap: 5.5, expiryMonths: 3 },
        { cap: "unlimited", expiryMonths: null },
      ],
      deficitCarries: true,
      protectedBy: [
        { typeId: "a", expiryMonths: 12 },
        { typeId: "b", expiryMonths: null },
      ],
    },
    sent: {
      carriesOver: "on",
      carryOverCap: "5.5",
      carryOverExpiry: "3",
      secondTier: "on",
      secondTierNoLimit: "on",
      secondTierExpiry: "never",
      deficitCarries: "on",
      "protectedBy.a": "12",
      "protectedBy.b": "never",
    },
    row: {
      carryOverDeficit: true,
      tiers: [
        {
          tier: 1,
          cap: "5.5",
          capMinutes: null,
          noLimit: false,
          expiryMonths: 3,
        },
        {
          tier: 2,
          cap: null,
          capMinutes: null,
          noLimit: true,
          expiryMonths: null,
        },
      ],
      protectors: [
        { protectorTypeId: "a", expiryMonths: 12 },
        { protectorTypeId: "b", expiryMonths: null },
      ],
    },
    changed: {
      carryOverCap: 5.5,
      carryOverExpiryMonths: 3,
      carryOverDeficit: true,
      carryOverSecondTier: { cap: "unlimited", expiryMonths: null },
      protectedBy: [
        { typeId: "a", expiryMonths: 12 },
        { typeId: "b", expiryMonths: null },
      ],
    },
  },
  {
    name: "two Tiers in hours",
    unit: "hours",
    carryOver: {
      tiers: [
        { cap: 125, expiryMonths: 3 },
        { cap: 60, expiryMonths: 6 },
      ],
      deficitCarries: false,
      protectedBy: [],
    },
    sent: {
      carriesOver: "on",
      carryOverCap: "2",
      carryOverCapMinutes: "5",
      carryOverExpiry: "3",
      secondTier: "on",
      secondTierCap: "1",
      secondTierCapMinutes: "0",
      secondTierExpiry: "6",
    },
    row: {
      carryOverDeficit: false,
      tiers: [
        {
          tier: 1,
          cap: null,
          capMinutes: 125,
          noLimit: false,
          expiryMonths: 3,
        },
        {
          tier: 2,
          cap: null,
          capMinutes: 60,
          noLimit: false,
          expiryMonths: 6,
        },
      ],
      protectors: [],
    },
    changed: {
      carryOverCap: null,
      carryOverCapMinutes: 125,
      carryOverExpiryMonths: 3,
      carryOverDeficit: false,
      carryOverSecondTier: { cap: null, capMinutes: 60, expiryMonths: 6 },
    },
  },
  {
    name: "no limit in hours",
    unit: "hours",
    carryOver: {
      ...nothing,
      tiers: [{ cap: "unlimited", expiryMonths: 6 }],
    },
    sent: {
      carriesOver: "on",
      carryOverNoLimit: "on",
      carryOverExpiry: "6",
    },
    row: {
      carryOverDeficit: false,
      tiers: [
        {
          tier: 1,
          cap: null,
          capMinutes: null,
          noLimit: true,
          expiryMonths: 6,
        },
      ],
      protectors: [],
    },
    changed: {
      carryOverCap: "unlimited",
      carryOverCapMinutes: "unlimited",
      carryOverExpiryMonths: 6,
      carryOverDeficit: false,
    },
  },
  {
    name: "nothing carried",
    unit: "days",
    carryOver: nothing,
    sent: {},
    row: {
      carryOverDeficit: false,
      tiers: [
        {
          tier: 1,
          cap: null,
          capMinutes: null,
          noLimit: false,
          expiryMonths: null,
        },
      ],
      protectors: [],
    },
    changed: {
      carryOverCap: null,
      carryOverExpiryMonths: null,
      carryOverDeficit: false,
    },
  },
])(
  "sends, stores and records $name",
  ({ unit, carryOver, sent, row, changed }) => {
    const issue = vi.fn();
    expect(form.write({ carryOver }, unit)).toEqual(sent);
    expect(form.read(sent, { unit, newId }, issue)).toEqual({ carryOver });
    expect(rows.write({ carryOver }, unit)).toEqual(row);
    expect(rows.read(row, unit)).toEqual({ carryOver });
    expect(change.write({ carryOver }, unit)).toEqual(changed);
    expect(change.read(changed)).toEqual({ carryOver });
    expect(issue).not.toHaveBeenCalled();
  },
);

it("reads a rule stored without Tiers, or a Change from before carry-over, as carrying nothing", () => {
  expect(rows.read(rows.none, "days")).toEqual({ carryOver: nothing });
  expect(change.read({ allowance: 20 })).toEqual({ carryOver: nothing });
  expect(change.read(noCarryOverChange)).toEqual({ carryOver: nothing });
});

it("reads and records protecting Types by id", () => {
  const protectedBy = [
    { typeId: "b", expiryMonths: 1 },
    { typeId: "a", expiryMonths: 2 },
  ];
  const byId = [protectedBy[1], protectedBy[0]];
  const carryOver = { ...nothing, protectedBy };
  expect(change.write({ carryOver }, "days").protectedBy).toEqual(byId);
  const row = rows.write({ carryOver }, "days");
  expect(rows.read(row, "days").carryOver.protectedBy).toEqual(byId);
});

const lasts = "Choose how long carried days last: 1 to 60 months, or for good";
it.each([
  [
    "days" as const,
    { carriesOver: "on", carryOverCap: "0", carryOverExpiry: "61" },
    [
      [
        "carryOverCap",
        "Give the most days carried over in whole or half days, from 0.5 to 366",
      ],
      ["carryOverExpiry", lasts],
    ],
  ],
  [
    "hours" as const,
    { carriesOver: "on", carryOverCap: "0", carryOverCapMinutes: "0" },
    [
      [
        "carryOverCap",
        "Give the most carried over in whole hours and minutes, from 1m to 8784h",
      ],
    ],
  ],
  [
    "days" as const,
    {
      carriesOver: "on",
      carryOverNoLimit: "on",
      carryOverExpiry: "6",
      secondTier: "on",
      secondTierCap: "2",
      secondTierExpiry: "6",
    },
    [
      [
        "secondTierExpiry",
        "Make the second Tier last longer than the first: its days are filled first",
      ],
    ],
  ],
  [
    "days" as const,
    { "protectedBy.a": "0" },
    [
      [
        "protectedBy",
        "Choose how long each Type keeps them: 1 to 60 months, or for good",
      ],
    ],
  ],
  // Unticked, what's typed beside it is nothing's business.
  ["days" as const, { carryOverCap: "x", secondTier: "on" }, []],
])("refuses, in %s, %o", (unit, sent, said) => {
  const issue = vi.fn();
  form.read(sent, { unit, newId }, issue);
  expect(issue.mock.calls).toEqual(said);
});

it("owns each protecting Type's field", () => {
  expect(form.owns("protectedBy.a")).toBe(true);
  expect(form.owns("pausedBy.a")).toBe(false);
});
