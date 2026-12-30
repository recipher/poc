// @vitest-environment node
import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { readHistory } from "@poc/history";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings, unlimited } from "../lib/policies.ts";
import { todayContext } from "../lib/today.server.ts";
import { createPoliciesData, policiesDataContext } from "./policies.server.ts";
import { policyAction } from "./policy-actions.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// What a Type's settings are stored as, in its rows and its Policy's Change,
// said in full: a server a deploy behind reads those rows, and the Changes
// view every Change ever written, so neither changes shape unnoticed.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const sick = "01KZ0000000000000000000S1K";
const unpaid = "01KZ0000000000000000000VNP";

beforeAll(async () => {
  await owner
    .insertInto("types")
    .values(
      [sick, unpaid].map((id) => ({
        id,
        name: `Protecting ${id}`,
        family: "absence" as const,
        createdBy: alice,
        updatedBy: alice,
      })),
    )
    .execute();
});

async function added(name: string) {
  const type = await data.addType({ name, family: "leave" });
  if (!type.ok) throw new Error(`${name} was refused`);
  return type.value.id;
}

async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await data.setPolicyType(policyId, typeId, settings, setUpDay);
  if (!result.ok) throw new Error(`Refused: ${result.failure}`);
}

const tables = [
  "policyTypes",
  "policyTypeProtectors",
  "policyTypeTiers",
  "policyTypeSchedulingRules",
  "policyTypeCases",
  "policyTypeSteps",
] as const;

/** The columns that are false unless they say something. */
const falseByDefault = [
  "withdrawn",
  "carryOverDeficit",
  "occasionByCase",
  "noLimit",
];

/** Whether a row says something in `column`: not null, empty or its default. */
const says = ([column, value]: [string, unknown]) =>
  value !== null &&
  !(Array.isArray(value) && value.length === 0) &&
  !(value === false && falseByDefault.includes(column)) &&
  !["policyId", "typeId"].includes(column) &&
  // The id the database gives a rule nothing knows again.
  !(column === "id" && /^[0-9a-f-]{36}$/.test(String(value)));

/** The rows each table holds of a Type in a Policy, as far as they say. */
async function rowsOf(policyId: string, typeId: string) {
  const held: Record<string, unknown[]> = {};
  for (const table of tables) {
    const rows: object[] = await db
      .selectFrom(table as "policyTypes")
      .selectAll()
      .where("policyId", "=", policyId)
      .where("typeId", "=", typeId)
      .execute();
    if (rows.length > 0) {
      held[table] = rows
        .map((row) => Object.fromEntries(Object.entries(row).filter(says)))
        .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
    }
  }
  return held;
}

interface Stored {
  name: string;
  /** Set in a Country's Policy, its unit left to a Default in hours. */
  above?: "hours";
  set: TypeSettings;
  /** What's read back, where it isn't as set. */
  read?: TypeSettings;
  /** What its rows say: whatever isn't here is null, empty or its default. */
  rows: Record<string, readonly object[]>;
  change: object;
}

const cases: Stored[] = [
  {
    name: "per Leave year in calendar days, but Holidays and Fridays",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "leaveYear",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidaysAndRestDay", restDay: 5 },
        allowance: 20,
        carryOver: noCarryOver,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: true,
          unit: "calendarDays",
          dayCount: "exceptHolidaysAndRestDay",
          restDay: 5,
          allowance: "20.0",
        },
      ],
      policyTypeTiers: [{ tier: 1 }],
    },
    change: {
      counts: true,
      approval: false,
      unit: "calendarDays",
      dayCount: { days: "exceptHolidaysAndRestDay", restDay: 5 },
      allowance: 20,
      backdating: "none",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Rolling period in calendar days, but Holidays",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "rolling",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidays" },
        allowance: 120,
        length: { count: 12, unit: "months" },
        runs: "forward",
        proRate: false,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: false,
          unit: "calendarDays",
          dayCount: "exceptHolidays",
          proRate: false,
          rollingAllowance: "120.0",
          rollingLength: 12,
          rollingLengthUnit: "months",
          rollingRuns: "forward",
        },
      ],
    },
    change: {
      counts: false,
      approval: false,
      dayCount: { days: "exceptHolidays" },
      rolling: {
        unit: "calendarDays",
        allowance: 120,
        length: { count: 12, unit: "months" },
        runs: "forward",
        proRate: false,
      },
      allowance: null,
      backdating: "none",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "not counted, in calendar days but Holidays and Sundays",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "none",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: false,
          unit: "calendarDays",
          dayCount: "exceptHolidaysAndRestDay",
          restDay: 7,
        },
      ],
    },
    change: {
      counts: false,
      approval: false,
      unit: "calendarDays",
      dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
      allowance: null,
      backdating: "none",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Arrival in calendar days, but Holidays and Sundays",
    set: {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
        allowance: 10,
        allowanceForSeveral: 15,
        window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
        mostBlocks: null,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "unlimited",
          counts: false,
          unit: "calendarDays",
          dayCount: "exceptHolidaysAndRestDay",
          restDay: 7,
          arrivalAllowance: "10.0",
          arrivalAllowanceSeveral: "15.0",
          windowOpensWeeks: 0,
          windowCloses: 6,
          windowClosesUnit: "months",
        },
      ],
    },
    change: {
      counts: false,
      approval: true,
      unit: "calendarDays",
      dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
      arrivalUnit: "days",
      arrivalAllowance: 10,
      arrivalAllowanceForSeveral: 15,
      windowOpensWeeks: 0,
      windowCloses: 6,
      windowClosesUnit: "months",
      mostBlocks: null,
      allowance: null,
      backdating: "unlimited",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Occasion in calendar days, but Holidays",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "occasion",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidays" },
        proRate: false,
        gives: { allowance: 15, deadline: null, mostBlocks: null },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: false,
          unit: "calendarDays",
          dayCount: "exceptHolidays",
          proRate: false,
          occasionGives: "amount",
          occasionAllowance: "15.0",
        },
      ],
    },
    change: {
      counts: false,
      approval: false,
      dayCount: { days: "exceptHolidays" },
      occasion: {
        unit: "calendarDays",
        proRate: false,
        gives: { allowance: 15 },
      },
      allowance: null,
      backdating: "none",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Leave year, scaled up above full-time",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 20,
        carryOver: noCarryOver,
        proRate: true,
        scalesUp: true,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: true,
          allowance: "20.0",
          proRate: true,
          scalesUp: true,
        },
      ],
      policyTypeTiers: [{ tier: 1 }],
    },
    change: {
      counts: true,
      approval: false,
      allowance: 20,
      backdating: "none",
      proRate: true,
      scalesUp: true,
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Leave year, the whole first for joiners",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: noCarryOver,
        wholeFirstYear: true,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: true,
          allowance: "25.0",
          wholeFirstYear: true,
        },
      ],
      policyTypeTiers: [{ tier: 1 }],
    },
    change: {
      counts: true,
      approval: false,
      allowance: 25,
      backdating: "none",
      wholeFirstYear: true,
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Leave year, leavers getting the whole last one from their second",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: noCarryOver,
        wholeLastYearFrom: "second",
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: true,
          allowance: "25.0",
          wholeLastYearFrom: "second",
        },
      ],
      policyTypeTiers: [{ tier: 1 }],
    },
    change: {
      counts: true,
      approval: false,
      allowance: 25,
      backdating: "none",
      wholeLastYearFrom: "second",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Leave year, earned monthly and taken from the next",
    set: {
      approval: false,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 20,
        accrual: "monthly",
        canBeTaken: "nextYear",
        carryOver: {
          ...noCarryOver,
          tiers: [{ cap: unlimited, expiryMonths: 12 }],
        },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: true,
          allowance: "20.0",
          accrual: "monthly",
          canBeTaken: "nextYear",
        },
      ],
      policyTypeTiers: [{ tier: 1, expiryMonths: 12, noLimit: true }],
    },
    change: {
      counts: true,
      approval: false,
      allowance: 20,
      accrual: "monthly",
      canBeTaken: "nextYear",
      backdating: "none",
      carryOverCap: "unlimited",
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: 12,
    },
  },
  {
    name: "per Leave year with nothing but an Allowance",
    set: {
      approval: false,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "none",
          counts: true,
          allowance: "25.0",
        },
      ],
      policyTypeTiers: [{ tier: 1 }],
    },
    change: {
      counts: true,
      approval: false,
      allowance: 25,
      backdating: "none",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Leave year in days with every setting",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "leaveYear",
        unit: "days",
        allowance: 20.5,
        steps: {
          countFrom: "next",
          list: [
            { months: 60, allowance: 30 },
            { months: 12, allowance: 22.5 },
          ],
        },
        carryOver: {
          tiers: [
            { cap: 5, expiryMonths: 3 },
            { cap: 2.5, expiryMonths: null },
          ],
          deficitCarries: true,
          protectedBy: [
            { typeId: unpaid, expiryMonths: null },
            { typeId: sick, expiryMonths: 18 },
          ],
        },
        proRate: false,
        accrual: "monthly",
        pausedBy: [unpaid, sick],
        waitingPeriod: { length: 3, unit: "months", variant: "creditedAtEnd" },
        schedulingRules: [
          {
            kind: "requirement",
            id: "block-1",
            length: { amount: 2, unit: "weeks" },
            season: { from: { day: 1, month: 6 }, to: { day: 30, month: 9 } },
          },
          {
            kind: "total",
            id: "total-1",
            length: { amount: 10, unit: "days" },
          },
          { kind: "mostInOneBlock", length: { amount: 7.5, unit: "days" } },
          {
            kind: "notice",
            length: { amount: 3, unit: "months" },
            tiedTo: "block-1",
          },
        ],
      },
    },
    read: {
      approval: true,
      backdating: 5,
      counting: {
        per: "leaveYear",
        unit: "days",
        allowance: 20.5,
        steps: {
          countFrom: "next",
          list: [
            { months: 12, allowance: 22.5 },
            { months: 60, allowance: 30 },
          ],
        },
        carryOver: {
          tiers: [
            { cap: 5, expiryMonths: 3 },
            { cap: 2.5, expiryMonths: null },
          ],
          deficitCarries: true,
          protectedBy: [
            { typeId: sick, expiryMonths: 18 },
            { typeId: unpaid, expiryMonths: null },
          ],
        },
        proRate: false,
        accrual: "monthly",
        pausedBy: [sick, unpaid],
        waitingPeriod: { length: 3, unit: "months", variant: "creditedAtEnd" },
        schedulingRules: [
          {
            kind: "requirement",
            id: "block-1",
            length: { amount: 2, unit: "weeks" },
            season: { from: { day: 1, month: 6 }, to: { day: 30, month: 9 } },
          },
          {
            kind: "total",
            id: "total-1",
            length: { amount: 10, unit: "days" },
          },
          { kind: "mostInOneBlock", length: { amount: 7.5, unit: "days" } },
          {
            kind: "notice",
            length: { amount: 3, unit: "months" },
            tiedTo: "block-1",
          },
        ],
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: true,
          allowance: "20.5",
          carryOverDeficit: true,
          unit: "days",
          proRate: false,
          accrual: "monthly",
          pausedBy: [sick, unpaid],
          waitingPeriodLength: 3,
          waitingPeriodUnit: "months",
          waitingPeriodVariant: "creditedAtEnd",
          stepsCountFrom: "next",
        },
      ],
      policyTypeProtectors: [
        { protectorTypeId: sick, expiryMonths: 18 },
        { protectorTypeId: unpaid },
      ],
      policyTypeTiers: [
        { tier: 1, cap: "5.0", expiryMonths: 3 },
        { tier: 2, cap: "2.5" },
      ],
      policyTypeSchedulingRules: [
        {
          position: 0,
          kind: "requirement",
          length: "2.0",
          lengthUnit: "weeks",
          id: "block-1",
          seasonFromDay: 1,
          seasonFromMonth: 6,
          seasonToDay: 30,
          seasonToMonth: 9,
        },
        {
          position: 1,
          kind: "total",
          length: "10.0",
          lengthUnit: "days",
          id: "total-1",
        },
        {
          position: 2,
          kind: "mostInOneBlock",
          length: "7.5",
          lengthUnit: "days",
        },
        {
          position: 3,
          kind: "notice",
          length: "3.0",
          lengthUnit: "months",
          tiedTo: "block-1",
          tiedKind: "requirement",
        },
      ],
      policyTypeSteps: [
        { months: 12, allowance: "22.5" },
        { months: 60, allowance: "30.0" },
      ],
    },
    change: {
      unit: "days",
      steps: {
        list: [
          { months: 12, allowance: 22.5 },
          { months: 60, allowance: 30 },
        ],
        countFrom: "next",
      },
      counts: true,
      accrual: "monthly",
      proRate: false,
      approval: true,
      pausedBy: [sick, unpaid],
      allowance: 20.5,
      backdating: "days",
      protectedBy: [
        { typeId: sick, expiryMonths: 18 },
        { typeId: unpaid, expiryMonths: null },
      ],
      carryOverCap: 5,
      waitingPeriod: { unit: "months", length: 3, variant: "creditedAtEnd" },
      backdatingDays: 5,
      schedulingRules: [
        {
          id: "block-1",
          kind: "requirement",
          length: { unit: "weeks", amount: 2 },
          season: { to: { day: 30, month: 9 }, from: { day: 1, month: 6 } },
        },
        { id: "total-1", kind: "total", length: { unit: "days", amount: 10 } },
        { kind: "mostInOneBlock", length: { unit: "days", amount: 7.5 } },
        {
          kind: "notice",
          length: { unit: "months", amount: 3 },
          tiedTo: "block-1",
        },
      ],
      carryOverDeficit: true,
      carryOverSecondTier: { cap: 2.5, expiryMonths: null },
      carryOverExpiryMonths: 3,
    },
  },
  {
    name: "per Leave year in hours, its second Tier without limit",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "leaveYear",
        unit: "hours",
        allowance: 9630,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 18, allowance: 10001 }],
        },
        carryOver: {
          tiers: [
            { cap: 125, expiryMonths: 1 },
            { cap: "unlimited", expiryMonths: null },
          ],
          deficitCarries: false,
          protectedBy: [],
        },
        proRate: true,
        accrual: "upfront",
        waitingPeriod: "none",
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: true,
          unit: "hours",
          allowanceMinutes: 9630,
          proRate: true,
          accrual: "upfront",
          waitingPeriodLength: 0,
          stepsCountFrom: "reachedIn",
        },
      ],
      policyTypeTiers: [
        { tier: 1, capMinutes: 125, expiryMonths: 1 },
        { tier: 2, noLimit: true },
      ],
      policyTypeSteps: [{ months: 18, allowanceMinutes: 10001 }],
    },
    change: {
      unit: "hours",
      steps: {
        list: [{ months: 18, allowanceMinutes: 10001 }],
        countFrom: "reachedIn",
      },
      counts: true,
      accrual: "upfront",
      proRate: true,
      approval: true,
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      waitingPeriod: "none",
      backdatingDays: 5,
      allowanceMinutes: 9630,
      carryOverDeficit: false,
      carryOverCapMinutes: 125,
      carryOverSecondTier: {
        cap: "unlimited",
        capMinutes: "unlimited",
        expiryMonths: null,
      },
      carryOverExpiryMonths: 1,
    },
  },
  {
    name: "per Leave year in hours, carrying without limit",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "leaveYear",
        unit: "hours",
        allowance: 0,
        carryOver: {
          tiers: [{ cap: "unlimited", expiryMonths: 12 }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: true,
          unit: "hours",
          allowanceMinutes: 0,
        },
      ],
      policyTypeTiers: [{ tier: 1, expiryMonths: 12, noLimit: true }],
    },
    change: {
      unit: "hours",
      counts: true,
      approval: true,
      allowance: null,
      backdating: "days",
      carryOverCap: "unlimited",
      backdatingDays: 5,
      allowanceMinutes: 0,
      carryOverDeficit: false,
      carryOverCapMinutes: "unlimited",
      carryOverExpiryMonths: 12,
    },
  },
  {
    name: "per Leave year in days, carrying without limit",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "leaveYear",
        unit: "days",
        allowance: 366,
        carryOver: {
          tiers: [{ cap: "unlimited", expiryMonths: null }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: true,
          allowance: "366.0",
          unit: "days",
        },
      ],
      policyTypeTiers: [{ tier: 1, noLimit: true }],
    },
    change: {
      unit: "days",
      counts: true,
      approval: true,
      allowance: 366,
      backdating: "days",
      carryOverCap: "unlimited",
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Leave year, its unit the layer above's hours",
    above: "hours",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "leaveYear",
        allowance: 9000,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 12, allowance: 12030 }],
        },
        carryOver: {
          tiers: [
            { cap: 480, expiryMonths: 6 },
            { cap: 90, expiryMonths: 12 },
          ],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: true,
          allowanceMinutes: 9000,
          stepsCountFrom: "reachedIn",
        },
      ],
      policyTypeTiers: [
        { tier: 1, capMinutes: 480, expiryMonths: 6 },
        { tier: 2, capMinutes: 90, expiryMonths: 12 },
      ],
      policyTypeSteps: [{ months: 12, allowanceMinutes: 12030 }],
    },
    change: {
      steps: {
        list: [{ months: 12, allowanceMinutes: 12030 }],
        countFrom: "reachedIn",
      },
      counts: true,
      approval: true,
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      allowanceMinutes: 9000,
      carryOverDeficit: false,
      carryOverCapMinutes: 480,
      carryOverSecondTier: { cap: null, capMinutes: 90, expiryMonths: 12 },
      carryOverExpiryMonths: 6,
    },
  },
  {
    name: "per Rolling period, its unit the layer above's hours",
    above: "hours",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "rolling",
        allowance: 605,
        length: { count: 26, unit: "weeks" },
        runs: "forward",
        proRate: false,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: false,
          proRate: false,
          rollingRuns: "forward",
          rollingLength: 26,
          rollingLengthUnit: "weeks",
          rollingAllowanceMinutes: 605,
        },
      ],
    },
    change: {
      counts: false,
      rolling: {
        runs: "forward",
        length: { unit: "weeks", count: 26 },
        proRate: false,
        allowanceMinutes: 605,
      },
      approval: true,
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Rolling period in days",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "rolling",
        unit: "days",
        allowance: 12.5,
        length: { count: 12, unit: "months" },
        runs: "backward",
        proRate: true,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: false,
          unit: "days",
          proRate: true,
          rollingRuns: "backward",
          rollingLength: 12,
          rollingLengthUnit: "months",
          rollingAllowance: "12.5",
        },
      ],
    },
    change: {
      counts: false,
      rolling: {
        runs: "backward",
        unit: "days",
        length: { unit: "months", count: 12 },
        proRate: true,
        allowance: 12.5,
      },
      approval: true,
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Rolling period in hours",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "rolling",
        unit: "hours",
        allowance: 605,
        length: { count: 6, unit: "months" },
        runs: "backward",
        proRate: true,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: false,
          unit: "hours",
          proRate: true,
          rollingRuns: "backward",
          rollingLength: 6,
          rollingLengthUnit: "months",
          rollingAllowanceMinutes: 605,
        },
      ],
    },
    change: {
      counts: false,
      rolling: {
        runs: "backward",
        unit: "hours",
        length: { unit: "months", count: 6 },
        proRate: true,
        allowanceMinutes: 605,
      },
      approval: true,
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Occasion in hours, one amount",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "occasion",
        unit: "hours",
        proRate: true,
        gives: {
          allowance: 450,
          deadline: { by: "finish", count: 8, unit: "weeks" },
          mostBlocks: 2,
        },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: false,
          unit: "hours",
          proRate: true,
          occasionGives: "amount",
          occasionAllowanceMinutes: 450,
          occasionDeadlineBy: "finish",
          occasionDeadlineCount: 8,
          occasionDeadlineUnit: "weeks",
          occasionMostBlocks: 2,
        },
      ],
    },
    change: {
      counts: false,
      approval: true,
      occasion: {
        unit: "hours",
        gives: {
          deadline: { by: "finish", unit: "weeks", count: 8 },
          allowance: 450,
          mostBlocks: 2,
        },
        proRate: true,
      },
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Occasion in weeks, with no fixed amount",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "occasion",
        unit: "weeks",
        proRate: false,
        gives: { allowance: null, deadline: null, mostBlocks: null },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: false,
          unit: "weeks",
          proRate: false,
          occasionGives: "noFixedAmount",
        },
      ],
    },
    change: {
      counts: false,
      approval: true,
      occasion: { unit: "weeks", gives: { allowance: null }, proRate: false },
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Occasion in calendar days, by Case",
    set: {
      approval: true,
      backdating: 5,
      counting: {
        per: "occasion",
        unit: "calendarDays",
        proRate: false,
        gives: {
          cases: [
            {
              name: "Marriage",
              allowance: 5,
              deadline: { by: "start", count: 1, unit: "months" },
              mostBlocks: 1,
            },
            {
              name: "Bereavement",
              allowance: null,
              deadline: null,
              mostBlocks: null,
            },
          ],
        },
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "days",
          backdatingDays: 5,
          counts: false,
          unit: "calendarDays",
          proRate: false,
          occasionByCase: true,
        },
      ],
      policyTypeCases: [
        {
          position: 0,
          name: "Marriage",
          unit: "calendarDays",
          allowance: "5.0",
          deadlineBy: "start",
          deadlineCount: 1,
          deadlineUnit: "months",
          mostBlocks: 1,
        },
        { position: 1, name: "Bereavement", unit: "calendarDays" },
      ],
    },
    change: {
      counts: false,
      approval: true,
      occasion: {
        unit: "calendarDays",
        gives: {
          cases: [
            {
              name: "Marriage",
              deadline: { by: "start", unit: "months", count: 1 },
              allowance: 5,
              mostBlocks: 1,
            },
            { name: "Bereavement", allowance: null },
          ],
        },
        proRate: false,
      },
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 5,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "per Arrival in weeks, with no limit",
    set: {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "weeks",
        allowance: null,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 0, closes: { count: 8, unit: "years" } },
        mostBlocks: null,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "unlimited",
          counts: false,
          windowOpensWeeks: 0,
          windowCloses: 8,
          windowClosesUnit: "years",
          unit: "weeks",
        },
      ],
    },
    change: {
      counts: false,
      approval: true,
      allowance: null,
      backdating: "unlimited",
      mostBlocks: null,
      arrivalUnit: "weeks",
      carryOverCap: null,
      windowCloses: 8,
      backdatingDays: null,
      arrivalAllowance: null,
      carryOverDeficit: false,
      windowClosesUnit: "years",
      windowOpensWeeks: 0,
      carryOverExpiryMonths: null,
      arrivalAllowanceForSeveral: null,
    },
  },
  {
    name: "per Arrival in days",
    set: {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "days",
        allowance: 10.5,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 2, closes: { count: 18, unit: "months" } },
        mostBlocks: 3,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "unlimited",
          counts: false,
          arrivalAllowance: "10.5",
          windowOpensWeeks: 2,
          windowCloses: 18,
          windowClosesUnit: "months",
          mostBlocks: 3,
          unit: "days",
        },
      ],
    },
    change: {
      counts: false,
      approval: true,
      allowance: null,
      backdating: "unlimited",
      mostBlocks: 3,
      arrivalUnit: "days",
      carryOverCap: null,
      windowCloses: 18,
      backdatingDays: null,
      arrivalAllowance: 10.5,
      carryOverDeficit: false,
      windowClosesUnit: "months",
      windowOpensWeeks: 2,
      carryOverExpiryMonths: null,
      arrivalAllowanceForSeveral: null,
    },
  },
  {
    name: "per Arrival in hours, more for several children",
    set: {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "hours",
        allowance: 605,
        allowanceForSeveral: 1205,
        window: { opensWeeksBefore: 4, closes: { count: 56, unit: "weeks" } },
        mostBlocks: 2,
      },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "unlimited",
          counts: false,
          windowOpensWeeks: 4,
          windowCloses: 56,
          windowClosesUnit: "weeks",
          mostBlocks: 2,
          unit: "hours",
          arrivalAllowanceMinutes: 605,
          arrivalAllowanceSeveralMinutes: 1205,
        },
      ],
    },
    change: {
      counts: false,
      approval: true,
      allowance: null,
      backdating: "unlimited",
      mostBlocks: 2,
      arrivalUnit: "days",
      carryOverCap: null,
      windowCloses: 56,
      backdatingDays: null,
      arrivalAllowance: null,
      carryOverDeficit: false,
      windowClosesUnit: "weeks",
      windowOpensWeeks: 4,
      carryOverExpiryMonths: null,
      arrivalAllowanceMinutes: 605,
      arrivalAllowanceForSeveral: null,
      arrivalAllowanceForSeveralMinutes: 1205,
    },
  },
  {
    name: "not counted, in hours",
    set: {
      approval: true,
      backdating: "unlimited",
      counting: { per: "none", unit: "hours" },
    },
    rows: {
      policyTypes: [
        {
          approval: true,
          backdating: "unlimited",
          counts: false,
          unit: "hours",
        },
      ],
    },
    change: {
      unit: "hours",
      counts: false,
      approval: true,
      allowance: null,
      backdating: "unlimited",
      carryOverCap: null,
      backdatingDays: null,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
  {
    name: "not counted, its unit left to the layers above",
    set: { approval: false, backdating: 365, counting: { per: "none" } },
    rows: {
      policyTypes: [
        {
          approval: false,
          backdating: "days",
          backdatingDays: 365,
          counts: false,
        },
      ],
    },
    change: {
      counts: false,
      approval: false,
      allowance: null,
      backdating: "days",
      carryOverCap: null,
      backdatingDays: 365,
      carryOverDeficit: false,
      carryOverExpiryMonths: null,
    },
  },
];

describe("a Type's settings as stored", () => {
  it.each(cases)(
    "$name",
    async ({ name, above, set: settings, read, rows, change }) => {
      const typeId = await added(name);
      let policy = await data.defaultPolicy();
      if (above) {
        await set(policy.id, typeId, {
          approval: true,
          backdating: "none",
          counting: {
            per: "leaveYear",
            unit: above,
            allowance: 6000,
            carryOver: noCarryOver,
          },
        });
        const country = await data.policyAt({
          country: "NL",
          region: null,
          accountId: null,
        });
        if (country) policy = country;
        else {
          const added = await data.addPolicy({
            country: "NL",
            region: null,
            accountId: null,
          });
          if (!added.ok) throw new Error("NL was refused");
          policy = added.value;
        }
      }
      await set(policy.id, typeId, settings);

      expect(await rowsOf(policy.id, typeId)).toEqual(rows);
      const [latest] = (
        await readHistory(db, { record: "policy", id: policy.id })
      ).changes;
      expect(latest?.before?.[typeId]).toBeNull();
      expect(latest?.after[typeId]).toEqual(change);
      const after = above
        ? await data.policyAt({ country: "NL", region: null, accountId: null })
        : await data.defaultPolicy();
      expect(after?.entries[typeId]).toEqual(read ?? settings);
    },
  );
});

/** A form for a Type counted each way, with nothing wrong in it. */
const forms = {
  leaveYear: {
    approval: "on",
    backdating: "none",
    counts: "leaveYear",
    unit: "days",
    allowance: "25",
    steps: "[]",
  },
  rolling: {
    approval: "on",
    backdating: "none",
    counts: "rolling",
    unit: "days",
    rollingAllowance: "10",
    rollingLength: "12",
    rollingLengthUnit: "months",
    rollingRuns: "backward",
  },
  occasion: {
    approval: "on",
    backdating: "none",
    counts: "occasion",
    unit: "days",
    occasionAllowance: "5",
  },
  arrival: {
    counts: "arrival",
    unit: "weeks",
    arrivalAllowance: "12",
    windowOpensWeeks: "0",
    windowCloses: "1",
    windowClosesUnit: "years",
  },
};

const refused: {
  name: string;
  form: Record<string, string>;
  errors: Record<string, string>;
}[] = [
  {
    name: "no way of counting or backdating",
    form: { counts: "yearly", backdating: "often" },
    errors: {
      counts: "Choose how it counts",
      backdating: "Choose how far back it may be entered",
    },
  },
  {
    name: "days of backdating beyond a year",
    form: { ...forms.leaveYear, backdating: "days", backdatingDays: "366" },
    errors: { backdatingDays: "Give a whole number of days from 1 to 365" },
  },
  {
    name: "an Allowance in quarters, and a carry-over with no cap or a real expiry",
    form: {
      ...forms.leaveYear,
      allowance: "2.25",
      carriesOver: "on",
      carryOverExpiry: "61",
    },
    errors: {
      allowance: "Give an Allowance in whole or half days, from 0 to 366",
      carryOverCap:
        "Give the most days carried over in whole or half days, from 0.5 to 366",
      carryOverExpiry:
        "Choose how long carried days last: 1 to 60 months, or for good",
    },
  },
  {
    name: "minutes past the hour, in hours",
    form: {
      ...forms.leaveYear,
      unit: "hours",
      allowance: "8",
      allowanceMinutes: "60",
      carriesOver: "on",
      carryOverCap: "0",
    },
    errors: {
      allowance:
        "Give an Allowance in whole hours and minutes, from 0 to 8784h",
      carryOverCap:
        "Give the most carried over in whole hours and minutes, from 1m to 8784h",
    },
  },
  {
    name: "a second Tier that lasts no longer than the first",
    form: {
      ...forms.leaveYear,
      carriesOver: "on",
      carryOverCap: "5",
      carryOverExpiry: "3",
      secondTier: "on",
      secondTierCap: "",
      secondTierExpiry: "3",
    },
    errors: {
      secondTierCap:
        "Give the most days carried over in whole or half days, from 0.5 to 366",
      secondTierExpiry:
        "Make the second Tier last longer than the first: its days are filled first",
    },
  },
  {
    name: "a Waiting period too long, with no variant",
    form: {
      ...forms.leaveYear,
      waitingPeriod: "months",
      waitingPeriodLength: "900",
    },
    errors: {
      waitingPeriodLength: "Give a Waiting period of 1 to 24 months",
      waitingPeriodVariant: "Choose what happens during the Waiting period",
    },
  },
  {
    name: "a Step’s wrong Allowance, said before its Length of service",
    form: {
      ...forms.leaveYear,
      steps: JSON.stringify([
        { years: "0", months: "0", allowance: "26" },
        { years: "2", months: "0", allowance: "x" },
      ]),
    },
    errors: {
      "steps.1": "Give an Allowance in whole or half days, from 0 to 366",
    },
  },
  {
    name: "a first Step that gives no more than the Allowance",
    form: {
      ...forms.leaveYear,
      steps: JSON.stringify([{ years: "1", months: "6", allowance: "25" }]),
    },
    errors: {
      allowance:
        "Give less than its first Step, 25 days at 1 year 6 months, or change its Steps first",
      "steps.0": "More than the 25 days before it",
    },
  },
  {
    name: "Steps and Scheduling rules that aren’t lists",
    form: { ...forms.leaveYear, steps: "{", schedulingRules: "{" },
    errors: {
      steps: "List each Step’s Length of service and Allowance",
      schedulingRules:
        "Give each rule a length: whole or half days from 0.5 to 366, or whole weeks from 1 to 52; notice in whole days, weeks, or months from 1 to 12",
    },
  },
  {
    name: "a Limit in quarter days, and a protecting Type kept too long",
    form: {
      ...forms.leaveYear,
      schedulingRules: JSON.stringify([
        { kind: "mostInOneBlock", length: { amount: 1.25, unit: "days" } },
      ]),
      "protectedBy.x": "61",
    },
    errors: {
      protectedBy:
        "Choose how long each Type keeps them: 1 to 60 months, or for good",
      schedulingRules:
        "Give each rule a length: whole or half days from 0.5 to 366, or whole weeks from 1 to 52; notice in whole days, weeks, or months from 1 to 12",
    },
  },
  {
    name: "per Leave year in weeks",
    form: { ...forms.leaveYear, unit: "weeks" },
    errors: { unit: "Choose days, hours or calendar days" },
  },
  {
    name: "per Rolling period, too long, with carry-over",
    form: {
      ...forms.rolling,
      rollingAllowance: "",
      rollingLength: "13",
      carriesOver: "on",
    },
    errors: {
      rollingAllowance:
        "Give an Allowance in whole or half days, from 0 to 366",
      rollingLength: "Give a whole number of months from 1 to 12",
      counts:
        "A Type counted per Rolling period has no Steps, Accrual, Waiting period, Carry-over, Protected days or Scheduling rules of its own",
    },
  },
  {
    name: "per Occasion, its unit left to the layers above, its Deadline and Blocks wrong",
    form: {
      ...forms.occasion,
      unit: "inherit",
      inheritedUnit: "days",
      deadlineBy: "start",
      blocksLimited: "on",
      mostBlocks: "0",
    },
    errors: {
      unit: "Choose days, hours, weeks or calendar days",
      deadlineUnit: "Choose weeks, months or years",
      mostBlocks: "Give a whole number of Blocks from 1 to 99",
    },
  },
  {
    name: "per Occasion by Case, two of one name and one wrong",
    form: {
      ...forms.occasion,
      occasionGives: "cases",
      cases: JSON.stringify([
        { name: "Marriage", occasionAllowance: "5" },
        { name: " marriage ", occasionAllowance: "0.3" },
      ]),
    },
    errors: {
      "cases.1.name": "Another Case here has this name",
      "cases.1.occasionAllowance":
        "Give an Allowance in whole or half days, from 0 to 366",
    },
  },
  {
    name: "per Arrival with half weeks, and a Window that closes too late",
    form: {
      ...forms.arrival,
      arrivalAllowance: "1.5",
      several: "on",
      windowOpensWeeks: "53",
      windowCloses: "19",
      blocksLimited: "on",
    },
    errors: {
      arrivalAllowance: "Give an Allowance in whole weeks, from 0 to 366",
      arrivalAllowanceForSeveral:
        "Give an Allowance in whole weeks, from 0 to 366",
      windowOpensWeeks: "Give whole weeks from 0 to 52",
      windowCloses: "Give the Window’s close, at most 18 years after",
      mostBlocks: "Give a whole number of Blocks from 1 to 99",
    },
  },
];

describe("a form with something wrong in a Type's settings", () => {
  it.each(refused)("$name", async ({ name, form, errors }) => {
    const typeId = await added(name);
    const { id, version } = await data.defaultPolicy();
    const context = new RouterContextProvider();
    context.set(userContext, alice);
    context.set(fgaContext, fakeAsker(administratorGrants()));
    context.set(policiesDataContext, data);
    context.set(todayContext, "2027-06-01");
    const request = new Request("http://time.poc.localhost/policies/default", {
      method: "POST",
      body: new URLSearchParams({ intent: "set-type", typeId, ...form }),
    });
    const answer = await policyAction(
      request,
      context,
      { country: null, region: null, accountId: null },
      () => Promise.resolve(id),
    );

    expect(
      (answer as unknown as { data: { errors: object } }).data.errors,
    ).toEqual(errors);
    expect((await data.defaultPolicy()).version).toBe(version);
  });
});
