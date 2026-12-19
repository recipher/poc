// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { recipherPayroll } from "../app/test/payroll-providers.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/** Inserts an Internal Legal Entity in `country` with `registrationNumber`. */
const insert = (country: Country, registrationNumber: string | null) =>
  owner
    .insertInto("legalEntities")
    .values({
      id: newId(),
      legalName: "Another Ltd",
      country,
      registrationNumber,
      accountId: null,
      payrollProviderId: recipherPayroll,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();

describe("legal_entities' registration numbers", () => {
  it("clash within a Country, ignoring case and spaces", async () => {
    // Acme's Scottish one is seeded as `SC 123456` in GB.
    await expect(insert("GB", "sc123456")).rejects.toThrow(
      /legal_entities_registration_number_key/,
    );
  });

  it("don't clash across Countries", async () => {
    await expect(insert("IE", "SC 123456")).resolves.toBeDefined();
  });

  it("count hyphens and other punctuation", async () => {
    // Brightside's is seeded as `84-1234567` in US.
    await expect(insert("US", "841234567")).resolves.toBeDefined();
  });

  it("never clash when there's none", async () => {
    await insert("FR", null);
    await expect(insert("FR", null)).resolves.toBeDefined();
  });
});

/** Recipher Ltd and Recipher B.V., seeded. */
const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";
const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";

/**
 * A counted Pay frequency's period start, the 1st of a month for one
 * counted in months, or none for the others.
 */
const periodStartFor = (frequency: string) =>
  ["semi-monthly", "monthly"].includes(frequency)
    ? null
    : ["quarterly", "half-yearly", "annually"].includes(frequency)
      ? "2026-02-01"
      : "2026-01-05";

/**
 * Inserts a Pay group of `legalEntityId`'s, by default a Monthly one paid
 * on the last day of the period, with `columns` over it.
 */
const insertPayGroup = (
  columns: Record<string, unknown>,
  legalEntityId = recipherBv,
) =>
  owner
    .insertInto("payGroups")
    .values({
      id: newId(),
      legalEntityId,
      name: `Group ${newId()}`,
      frequency: "monthly",
      periodStart: null,
      ruleKind: "last-day",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
      ...columns,
    } as never)
    .execute();

describe("pay_groups' names", () => {
  it("clash within a Legal Entity, ignoring case, Archived ones included", async () => {
    await insertPayGroup({ name: "Weekly hourly", archived: true });

    await expect(insertPayGroup({ name: "WEEKLY HOURLY" })).rejects.toThrow(
      /pay_groups_name_key/,
    );
  });

  it("don't clash across Legal Entities", async () => {
    await insertPayGroup({ name: "Shared name" }, recipherLtd);

    await expect(
      insertPayGroup({ name: "Shared name" }, recipherBv),
    ).resolves.toBeDefined();
  });

  it("belong to a Legal Entity that exists", async () => {
    await expect(
      insertPayGroup({}, "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ"),
    ).rejects.toThrow(/pay_groups_legal_entity_id_fkey/);
  });
});

describe("pay_groups' Pay frequency and period start", () => {
  it.each([
    "weekly",
    "fortnightly",
    "four-weekly",
    "semi-monthly",
    "monthly",
    "quarterly",
    "half-yearly",
    "annually",
  ])(
    "take %s, with a period start only when it's counted",
    async (frequency) => {
      await expect(
        insertPayGroup({ frequency, periodStart: periodStartFor(frequency) }),
      ).resolves.toBeDefined();
    },
  );

  it.each([
    ["weekly", null],
    ["fortnightly", null],
    ["four-weekly", null],
    ["quarterly", null],
    ["half-yearly", null],
    ["annually", null],
    ["semi-monthly", "2026-01-01"],
    ["monthly", "2026-01-01"],
  ])("refuse %s with a period start of %s", async (frequency, periodStart) => {
    await expect(insertPayGroup({ frequency, periodStart })).rejects.toThrow(
      /pay_groups_period_start_check/,
    );
  });

  it.each(["quarterly", "half-yearly", "annually"])(
    "refuse %s with a period start that isn't the 1st of a month",
    async (frequency) => {
      await expect(
        insertPayGroup({ frequency, periodStart: "2026-02-02" }),
      ).rejects.toThrow(/pay_groups_period_start_day_check/);
    },
  );

  it("refuse any other Pay frequency", async () => {
    await expect(insertPayGroup({ frequency: "daily" })).rejects.toThrow(
      /pay_groups_frequency_check/,
    );
  });
});

describe("pay_groups' Pay date rules", () => {
  it.each([
    { ruleKind: "last-day" },
    { ruleKind: "days-before-end", ruleDays: 3 },
    { ruleKind: "days-after-end", ruleDays: 1 },
    {
      ruleKind: "weekday",
      ruleWeekday: "friday",
      ruleWeekdayPlacement: "last-of-period",
    },
    {
      ruleKind: "weekday",
      ruleWeekday: "monday",
      ruleWeekdayPlacement: "first-after-end",
    },
    { ruleKind: "day-of-month", ruleDay: 25, ruleMonth: "period-month" },
    { ruleKind: "day-of-month", ruleDay: 1, ruleMonth: "following-month" },
  ])("take %o", async (rule) => {
    await expect(insertPayGroup(rule)).resolves.toBeDefined();
  });

  it.each([
    { ruleKind: "last-day", ruleDays: 1 },
    { ruleKind: "days-before-end" },
    { ruleKind: "days-after-end", ruleDays: 1, ruleWeekday: "friday" },
    { ruleKind: "weekday", ruleWeekday: "friday" },
    { ruleKind: "weekday", ruleWeekdayPlacement: "last-of-period" },
    {
      ruleKind: "weekday",
      ruleWeekday: "friday",
      ruleWeekdayPlacement: "last-of-period",
      ruleDays: 2,
    },
    { ruleKind: "day-of-month", ruleDay: 25 },
    { ruleKind: "day-of-month", ruleMonth: "period-month" },
    { ruleKind: "last-day", ruleDay: 25, ruleMonth: "period-month" },
    { ruleKind: "next-tuesday" },
  ])("refuse %o, its parameters not its kind's", async (rule) => {
    await expect(insertPayGroup(rule)).rejects.toThrow(
      /pay_groups_rule_check|pay_groups_rule_kind_check/,
    );
  });

  it.each([
    { ruleWeekday: "funday", ruleWeekdayPlacement: "last-of-period" },
    { ruleWeekday: "friday", ruleWeekdayPlacement: "sometime" },
  ])("refuse a weekday rule of %o", async (rule) => {
    await expect(
      insertPayGroup({ ruleKind: "weekday", ...rule }),
    ).rejects.toThrow(/pay_groups_rule_weekday/);
  });

  it.each([0, 32])("refuse a day of the month of %i", async (ruleDay) => {
    await expect(
      insertPayGroup({
        ruleKind: "day-of-month",
        ruleDay,
        ruleMonth: "period-month",
      }),
    ).rejects.toThrow(/pay_groups_rule_day_check/);
  });

  it("refuse a day of the month in any other month", async () => {
    await expect(
      insertPayGroup({
        ruleKind: "day-of-month",
        ruleDay: 1,
        ruleMonth: "next-year",
      }),
    ).rejects.toThrow(/pay_groups_rule_month_check/);
  });

  it.each(["quarterly", "half-yearly", "annually"])(
    "take a day of the month for %s",
    async (frequency) => {
      await expect(
        insertPayGroup({
          frequency,
          periodStart: periodStartFor(frequency),
          ruleKind: "day-of-month",
          ruleDay: 25,
          ruleMonth: "following-month",
        }),
      ).resolves.toBeDefined();
    },
  );

  it.each(["weekly", "fortnightly", "four-weekly", "semi-monthly"])(
    "refuse a day of the month for %s",
    async (frequency) => {
      await expect(
        insertPayGroup({
          frequency,
          periodStart: periodStartFor(frequency),
          ruleKind: "day-of-month",
          ruleDay: 1,
          ruleMonth: "period-month",
        }),
      ).rejects.toThrow(/pay_groups_day_of_month_check/);
    },
  );

  it.each([
    ["weekly", 7],
    ["fortnightly", 14],
    ["four-weekly", 28],
    ["semi-monthly", 15],
    ["monthly", 31],
    ["quarterly", 92],
    ["half-yearly", 184],
    ["annually", 366],
  ])(
    "take N from 1 to %s's period, %i days, and no more",
    async (frequency, most) => {
      const periodStart = periodStartFor(frequency);
      for (const ruleKind of ["days-before-end", "days-after-end"]) {
        for (const ruleDays of [1, most]) {
          await expect(
            insertPayGroup({ frequency, periodStart, ruleKind, ruleDays }),
          ).resolves.toBeDefined();
        }
        for (const ruleDays of [0, most + 1]) {
          await expect(
            insertPayGroup({ frequency, periodStart, ruleKind, ruleDays }),
          ).rejects.toThrow(/pay_groups_rule_days_check/);
        }
      }
    },
  );
});

/** Inserts a Payroll provider, by default an Internal one in GB, with `columns` over it. */
const insertPayrollProvider = (columns: Record<string, unknown>) =>
  owner
    .insertInto("payrollProviders")
    .values({
      id: newId(),
      name: `Provider ${newId()}`,
      kind: "internal",
      country: "GB",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
      ...columns,
    } as never)
    .execute();

describe("payroll_providers' names", () => {
  it("clash within a Country, ignoring case, Archived ones included", async () => {
    await insertPayrollProvider({ name: "Northwind Payroll", archived: true });

    await expect(
      insertPayrollProvider({ name: "NORTHWIND payroll" }),
    ).rejects.toThrow(/payroll_providers_name_key/);
  });

  it("don't clash across Countries", async () => {
    await insertPayrollProvider({ name: "Southwind Payroll", country: "GB" });

    await expect(
      insertPayrollProvider({ name: "Southwind Payroll", country: "NL" }),
    ).resolves.toBeDefined();
  });
});

describe("legal_entities' and payroll_providers' Regions", () => {
  /** Inserts, one at a time, a Legal Entity and a Payroll provider in `region`. */
  const withRegion = (region: string | null) => [
    () =>
      owner
        .insertInto("legalEntities")
        .values({
          id: newId(),
          legalName: "Regional Ltd",
          country: "GB",
          region,
          registrationNumber: null,
          accountId: null,
          payrollProviderId: recipherPayroll,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })
        .execute(),
    () => insertPayrollProvider({ name: `Regional ${newId()}`, region }),
  ];

  it.each([null, "GB-SCT", "FR-971"])("take %s", async (region) => {
    for (const insert of withRegion(region)) {
      await expect(insert()).resolves.toBeDefined();
    }
  });

  it.each(["", "gb-sct", "Scotland", "GB-ABCD"])(
    "refuse %j, not shaped as an ISO 3166-2 code",
    async (region) => {
      for (const insert of withRegion(region)) {
        await expect(insert()).rejects.toThrow(/region_check/);
      }
    },
  );
});

describe("payroll_providers' kinds", () => {
  it.each(["internal", "external"])("take %s", async (kind) => {
    await expect(insertPayrollProvider({ kind })).resolves.toBeDefined();
  });

  it("refuse any other kind", async () => {
    await expect(insertPayrollProvider({ kind: "outsourced" })).rejects.toThrow(
      /payroll_providers_kind_check/,
    );
  });
});

describe("legal_entities' Payroll providers", () => {
  it("are Payroll providers that exist", async () => {
    await expect(
      owner
        .updateTable("legalEntities")
        .set({ payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PPZZZ" })
        .where("id", "=", recipherLtd)
        .execute(),
    ).rejects.toThrow(/legal_entities_payroll_provider_id_fkey/);
  });

  it("are required: no Legal Entity is stored without one", async () => {
    await expect(
      owner
        .insertInto("legalEntities")
        .values({
          id: newId(),
          legalName: "Ohne Ltd",
          country: "FR",
          registrationNumber: null,
          accountId: null,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
          // What the schema must refuse, which the types already do.
        } as never)
        .execute(),
    ).rejects.toThrow(/null value in column "payroll_provider_id"/);
  });
});

describe("pay_groups' Payroll providers", () => {
  it("are Payroll providers that exist", async () => {
    await expect(
      insertPayGroup({
        name: "Overridden",
        payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PPZZZ",
      }),
    ).rejects.toThrow(/pay_groups_payroll_provider_id_fkey/);
  });

  it("may be one of its own", async () => {
    await expect(
      insertPayGroup({
        name: "Its own",
        payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
      }),
    ).resolves.toBeDefined();
  });

  it("may be none, following its Legal Entity's, for good", async () => {
    await expect(
      insertPayGroup({ name: "Following", payrollProviderId: null }),
    ).resolves.toBeDefined();
  });
});

describe("pay_groups' Milestone sets", () => {
  it("are Milestone sets that exist", async () => {
    await expect(
      insertPayGroup({ name: "Unknown set", milestoneSetId: newId() }),
    ).rejects.toThrow(/pay_groups_milestone_set_id_fkey/);
  });

  it("may be one it names", async () => {
    const milestoneSetId = await insertMilestoneSet({ frequency: "monthly" });
    await expect(
      insertPayGroup({ name: "Named set", milestoneSetId }),
    ).resolves.toBeDefined();
  });

  it("may be none, following the default, for good", async () => {
    await expect(
      insertPayGroup({ name: "Default set", milestoneSetId: null }),
    ).resolves.toBeDefined();
  });
});

/** Inserts a Milestone set, by default an open Weekly Internal one. */
async function insertMilestoneSet(columns: Record<string, unknown> = {}) {
  const id = newId();
  await owner
    .insertInto("milestoneSets")
    .values({
      id,
      name: `Set ${id}`,
      frequency: "weekly",
      kind: "internal",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
      ...columns,
    } as never)
    .execute();
  return id;
}

/** Inserts a version of the Milestone set `milestoneSetId`, by default 1. */
async function insertVersion(
  milestoneSetId: string,
  columns: Record<string, unknown> = {},
) {
  const id = newId();
  await owner
    .insertInto("milestoneSetVersions")
    .values({
      id,
      milestoneSetId,
      number: 1,
      madeBy: SYSTEM,
      ...columns,
    } as never)
    .execute();
  return id;
}

/**
 * Inserts a Milestone of the version `versionId`, by default the Payroll
 * provider's, before the Pay date.
 */
const insertMilestone = (
  versionId: string,
  columns: Record<string, unknown> = {},
) =>
  owner
    .insertInto("milestones")
    .values({
      versionId,
      position: 0,
      side: "before",
      name: `Milestone ${newId()}`,
      days: 2,
      role: null,
      legalEntity: false,
      account: false,
      payrollProvider: true,
      ...columns,
    } as never)
    .execute();

describe("milestone_sets' names", () => {
  it("clash within a Pay frequency and kind, ignoring case, Archived ones included", async () => {
    await insertMilestoneSet({ name: "Tight weekly", archived: true });

    await expect(insertMilestoneSet({ name: "TIGHT weekly" })).rejects.toThrow(
      /milestone_sets_name_key/,
    );
  });

  it("don't clash across Pay frequencies or kinds", async () => {
    await insertMilestoneSet({ name: "Loose" });

    await expect(
      insertMilestoneSet({ name: "Loose", frequency: "monthly" }),
    ).resolves.toBeDefined();
    await expect(
      insertMilestoneSet({ name: "Loose", kind: "external" }),
    ).resolves.toBeDefined();
  });

  it.each(["quarterly", "half-yearly", "annually"])(
    "take %s",
    async (frequency) => {
      await expect(insertMilestoneSet({ frequency })).resolves.toBeDefined();
    },
  );
  it("clash within the Off-cycle pool and kind, ignoring case, Archived ones included", async () => {
    await insertMilestoneSet({
      name: "Bonus run",
      frequency: null,
      archived: true,
    });

    await expect(
      insertMilestoneSet({ name: "BONUS run", frequency: null }),
    ).rejects.toThrow(/milestone_sets_name_key/);
  });

  it("don't clash between the Off-cycle pool and a Pay frequency", async () => {
    await insertMilestoneSet({ name: "Retention", frequency: null });

    await expect(
      insertMilestoneSet({ name: "Retention", frequency: "weekly" }),
    ).resolves.toBeDefined();
  });

  it("refuse any other Pay frequency or kind", async () => {
    await expect(insertMilestoneSet({ frequency: "daily" })).rejects.toThrow(
      /milestone_sets_frequency_check/,
    );
    await expect(insertMilestoneSet({ kind: "shared" })).rejects.toThrow(
      /milestone_sets_kind_check/,
    );
  });
});

describe("milestone_sets' defaults", () => {
  it("are one per Pay frequency and kind, as seeded", async () => {
    await expect(insertMilestoneSet({ isDefault: true })).rejects.toThrow(
      /milestone_sets_default_key/,
    );
  });

  it("are one per kind in the Off-cycle pool, as seeded", async () => {
    await expect(
      insertMilestoneSet({ frequency: null, isDefault: true }),
    ).rejects.toThrow(/milestone_sets_default_key/);
    await expect(
      insertMilestoneSet({
        frequency: null,
        kind: "external",
        isDefault: true,
      }),
    ).rejects.toThrow(/milestone_sets_default_key/);
  });

  it("aren't Archived", async () => {
    await expect(
      insertMilestoneSet({ isDefault: true, archived: true }),
    ).rejects.toThrow(/milestone_sets_default_check/);
  });
});

describe("milestone_set_versions", () => {
  it("are numbered from 1, uniquely within their set", async () => {
    const set = await insertMilestoneSet();
    await insertVersion(set);

    await expect(insertVersion(set)).rejects.toThrow(
      /milestone_set_versions_number_key/,
    );
    await expect(insertVersion(set, { number: 0 })).rejects.toThrow(
      /milestone_set_versions_number_check/,
    );
  });

  it("are reverted only from an earlier version", async () => {
    const set = await insertMilestoneSet();

    await expect(
      insertVersion(set, { number: 2, revertedFrom: 2 }),
    ).rejects.toThrow(/milestone_set_versions_reverted_from_check/);
    await expect(
      insertVersion(set, { number: 2, revertedFrom: 1 }),
    ).resolves.toBeDefined();
  });

  it("belong to a set that exists", async () => {
    await expect(insertVersion("01KJ4M8Z2B3W5Q6R7T8V9XYZZZ")).rejects.toThrow(
      /milestone_set_versions_milestone_set_id_fkey/,
    );
  });
});

describe("milestones", () => {
  it("need at least one Party", async () => {
    const version = await insertVersion(await insertMilestoneSet());

    await expect(
      insertMilestone(version, { payrollProvider: false }),
    ).rejects.toThrow(/milestones_parties_check/);
    await expect(
      insertMilestone(version, { payrollProvider: false, account: true }),
    ).resolves.toBeDefined();
    await expect(
      insertMilestone(version, {
        payrollProvider: false,
        operationsTeam: true,
        name: "Ops",
        position: 1,
      }),
    ).resolves.toBeDefined();
  });

  it.each([-1, 367])("refuse a gap of %i days", async (days) => {
    const version = await insertVersion(await insertMilestoneSet());

    await expect(insertMilestone(version, { days })).rejects.toThrow(
      /milestones_days_check/,
    );
  });

  it.each([0, 31, 366])("take a gap of %i days", async (days) => {
    const version = await insertVersion(await insertMilestoneSet());

    await expect(insertMilestone(version, { days })).resolves.toBeDefined();
  });

  it("refuse any other side", async () => {
    const version = await insertVersion(await insertMilestoneSet());

    await expect(insertMilestone(version, { side: "during" })).rejects.toThrow(
      /milestones_side_check/,
    );
  });

  it("have unique names within their version, ignoring case", async () => {
    const version = await insertVersion(await insertMilestoneSet());
    await insertMilestone(version, { name: "Approval" });

    await expect(
      insertMilestone(version, { name: "APPROVAL", position: 1 }),
    ).rejects.toThrow(/milestones_name_key/);
    const another = await insertVersion(await insertMilestoneSet());
    await expect(
      insertMilestone(another, { name: "Approval" }),
    ).resolves.toBeDefined();
  });

  it("have unique roles within their version, but any number of none", async () => {
    const version = await insertVersion(await insertMilestoneSet());
    await insertMilestone(version, { role: "funding-due" });
    await insertMilestone(version, { position: 1 });
    await insertMilestone(version, { position: 2 });

    await expect(
      insertMilestone(version, { role: "funding-due", position: 3 }),
    ).rejects.toThrow(/milestones_role_key/);
  });

  it("have unique positions within their version", async () => {
    const version = await insertVersion(await insertMilestoneSet());
    await insertMilestone(version);

    await expect(insertMilestone(version)).rejects.toThrow(/milestones_pkey/);
  });

  it("have one Pay date a version, on the same day, with no role and its Legal Entity alone", async () => {
    const version = await insertVersion(await insertMilestoneSet());
    const payDate = {
      side: "pay-date",
      name: "Pay date",
      days: 0,
      legalEntity: true,
      payrollProvider: false,
    };
    await insertMilestone(version, payDate);

    await expect(
      insertMilestone(version, { ...payDate, name: "Another", position: 1 }),
    ).rejects.toThrow(/milestones_pay_date_key/);
    const another = await insertVersion(await insertMilestoneSet());
    for (const wrong of [
      { days: 1 },
      { role: "funding-due" },
      { payrollProvider: true },
      { legalEntity: false, account: true },
      { operationsTeam: true },
    ]) {
      await expect(
        insertMilestone(another, { ...payDate, ...wrong }),
      ).rejects.toThrow(/milestones_pay_date_check/);
    }
  });
});

/** Inserts `country`'s Working week, Monday to Friday unless `days` says. */
const insertWorkingWeek = (
  country: string,
  days: (number | null)[] = [1, 2, 3, 4, 5],
) =>
  owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    } as never)
    .execute();

describe("working_weeks", () => {
  it("hold one row per Country, removed ones included", async () => {
    await insertWorkingWeek("GB");
    await owner
      .updateTable("workingWeeks")
      .set({ removed: true })
      .where("country", "=", "GB")
      .execute();

    await expect(insertWorkingWeek("GB", [1, 2, 3, 4])).rejects.toThrow(
      /working_weeks_country_key/,
    );
  });

  it("need at least one working day", async () => {
    await expect(insertWorkingWeek("FR", [])).rejects.toThrow(
      /working_weeks_days_check/,
    );
  });

  it.each([[[0, 1]], [[1, 8]], [[1, null]]])(
    "take only ISO weekdays, 1 to 7, not %j",
    async (days) => {
      await expect(insertWorkingWeek("FR", days)).rejects.toThrow(
        /working_weeks_days_check/,
      );
    },
  );

  it("take any of the seven days", async () => {
    await expect(
      insertWorkingWeek("FR", [1, 2, 3, 4, 5, 6, 7]),
    ).resolves.toBeDefined();
  });
});

describe("schedules and their dates", () => {
  /** Recipher Ltd's seeded Monthly Pay group. */
  const payGroupId = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
  const approval = { number: 1, approvedAt: new Date(), approvedBy: SYSTEM };

  /** Adds a Generation of the Pay group's. Its id. */
  async function insertGeneration() {
    const id = newId();
    await owner
      .insertInto("generations")
      .values({
        id,
        payGroupId,
        fromFirstDay: "2030-01-01",
        toFirstDay: "2030-01-01",
        madeBy: SYSTEM,
        outcomes: JSON.stringify([]),
      })
      .execute();
    return id;
  }

  /**
   * Inserts a Schedule of the Pay group's for the period from `first`, a
   * Draft unless `columns` say otherwise. Its id.
   */
  async function insertSchedule(
    first: string,
    columns: Record<string, unknown> = {},
  ) {
    const id = newId();
    const version = await owner
      .selectFrom("milestoneSetVersions")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    await owner
      .insertInto("schedules")
      .values({
        id,
        payGroupId,
        periodFirstDay: first,
        periodLastDay: first,
        state: "draft",
        generationId: await insertGeneration(),
        milestoneSetVersionId: version.id,
        structure: {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "last-day" },
        },
        parties: {},
        workingWeeks: JSON.stringify([]),
        ...columns,
      } as never)
      .execute();
    return id;
  }

  /** Inserts a date of `scheduleId`'s, on `side`. */
  const insertDate = (
    scheduleId: string,
    side: "before" | "pay-date" | "after",
    gapAlone: string,
    landed: string,
  ) =>
    owner
      .insertInto("scheduleDates")
      .values({ scheduleId, position: 0, side, gapAlone, landed })
      .execute();

  it("allow one Draft and one Live for each period, numbered uniquely", async () => {
    await insertSchedule("2030-01-01");
    await insertSchedule("2030-01-01", { state: "live", ...approval });
    await insertSchedule("2030-01-01", {
      state: "superseded",
      ...approval,
      number: 2,
    });

    await expect(insertSchedule("2030-01-01")).rejects.toThrow(
      /schedules_draft_key/,
    );
    await expect(
      insertSchedule("2030-01-01", { state: "live", ...approval, number: 3 }),
    ).rejects.toThrow(/schedules_live_key/);
    await expect(
      insertSchedule("2030-01-01", { state: "superseded", ...approval }),
    ).rejects.toThrow(/schedules_number_key/);
  });

  it("are numbered and approved exactly when they aren't Drafts", async () => {
    await expect(insertSchedule("2030-02-01", { ...approval })).rejects.toThrow(
      /schedules_approval_check/,
    );
    await expect(
      insertSchedule("2030-02-01", { state: "live", number: 1 }),
    ).rejects.toThrow(/schedules_approval_check/);
    await expect(
      insertSchedule("2030-02-01", { state: "withdrawn", ...approval }),
    ).rejects.toThrow(/schedules_state_check/);
  });

  it("never end before they start", async () => {
    await expect(
      insertSchedule("2030-03-01", { periodLastDay: "2030-02-28" }),
    ).rejects.toThrow(/schedules_period_check/);
  });

  it("land no nearer the Pay date than their gap alone put them", async () => {
    const id = await insertSchedule("2030-04-01");

    await expect(
      insertDate(id, "before", "2030-04-10", "2030-04-11"),
    ).rejects.toThrow(/schedule_dates_landed_check/);
    await expect(
      insertDate(id, "after", "2030-04-10", "2030-04-09"),
    ).rejects.toThrow(/schedule_dates_landed_check/);
    await expect(
      insertDate(id, "pay-date", "2030-04-10", "2030-04-11"),
    ).resolves.toBeDefined();
  });
});

/** The `entities_app` role, which ADR 0057's guard holds to its rules. */
const app = await testDb<DB>();

/** Recipher Ltd's seeded Monthly and Weekly Pay groups. */
const monthlySalaried = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
const weeklyHourly = "01KJ4M8Z2B3W5Q6R7T8V9PG002";

/**
 * Inserts a Supplementary cycle of `payGroupId`'s, by default a Quarterly
 * one from 1 January paid on the last day, with `columns` over it. Its id.
 */
async function insertSupplementaryCycle(
  columns: Record<string, unknown> = {},
  payGroupId = monthlySalaried,
) {
  const id = newId();
  await owner
    .insertInto("supplementaryCycles")
    .values({
      id,
      payGroupId,
      name: `Cycle ${id}`,
      frequency: "quarterly",
      periodStart: "2026-01-01",
      ruleKind: "last-day",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
      ...columns,
    } as never)
    .execute();
  return id;
}

/**
 * Inserts an Off-cycle of `payGroupId`'s, by default paid on 15 June
 * 2031, with `columns` over it. Its id.
 */
async function insertOffCycle(
  columns: Record<string, unknown> = {},
  payGroupId = monthlySalaried,
) {
  const id = newId();
  await owner
    .insertInto("offCycles")
    .values({
      id,
      payGroupId,
      name: `Off-cycle ${id}`,
      payDate: "2031-06-15",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
      ...columns,
    } as never)
    .execute();
  return id;
}

/** Adds a Generation of the Monthly salaried Pay group's Off-cycle `offCycleId`. Its id. */
async function insertOffCycleGeneration(offCycleId: string) {
  const id = newId();
  await owner
    .insertInto("generations")
    .values({
      id,
      payGroupId: monthlySalaried,
      offCycleId,
      fromFirstDay: null,
      toFirstDay: null,
      madeBy: SYSTEM,
      outcomes: JSON.stringify([]),
    } as never)
    .execute();
  return id;
}

describe("supplementary_cycles", () => {
  it("have names unique within their Pay group, ignoring case, Archived ones included", async () => {
    await insertSupplementaryCycle({
      name: "Quarterly incentive",
      archived: true,
    });

    await expect(
      insertSupplementaryCycle({ name: "QUARTERLY INCENTIVE" }),
    ).rejects.toThrow(/supplementary_cycles_name_key/);
    await expect(
      insertSupplementaryCycle({ name: "Quarterly incentive" }, weeklyHourly),
    ).resolves.toBeDefined();
  });

  it("belong to a Pay group that exists", async () => {
    await expect(
      insertSupplementaryCycle({}, "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ"),
    ).rejects.toThrow(/supplementary_cycles_pay_group_id_fkey/);
  });

  it("take every Pay frequency, with a period start only when it's counted", async () => {
    for (const frequency of [
      "weekly",
      "fortnightly",
      "four-weekly",
      "semi-monthly",
      "monthly",
      "quarterly",
      "half-yearly",
      "annually",
    ]) {
      await expect(
        insertSupplementaryCycle({
          frequency,
          periodStart: periodStartFor(frequency),
        }),
      ).resolves.toBeDefined();
    }
  });

  it.each([
    [{ frequency: "daily" }, /supplementary_cycles_frequency_check/],
    [{ periodStart: null }, /supplementary_cycles_period_start_check/],
    [
      { frequency: "monthly", periodStart: "2026-01-01" },
      /supplementary_cycles_period_start_check/,
    ],
    [
      { periodStart: "2026-01-02" },
      /supplementary_cycles_period_start_day_check/,
    ],
    [{ ruleKind: "days-before-end" }, /supplementary_cycles_rule_check/],
    [
      { ruleKind: "days-after-end", ruleDays: 93 },
      /supplementary_cycles_rule_days_check/,
    ],
    [
      {
        frequency: "weekly",
        periodStart: "2026-01-05",
        ruleKind: "day-of-month",
        ruleDay: 25,
        ruleMonth: "period-month",
      },
      /supplementary_cycles_day_of_month_check/,
    ],
  ])("refuse %o", async (columns, error) => {
    await expect(insertSupplementaryCycle(columns)).rejects.toThrow(error);
  });

  it("name a Milestone set that exists, or none", async () => {
    await expect(
      insertSupplementaryCycle({
        milestoneSetId: "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ",
      }),
    ).rejects.toThrow(/supplementary_cycles_milestone_set_id_fkey/);
  });

  it("are never deleted by the App", async () => {
    const id = await insertSupplementaryCycle();

    await expect(
      app.deleteFrom("supplementaryCycles").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("off_cycles", () => {
  it("have names unique within their Pay group, ignoring case, Archived ones included", async () => {
    await insertOffCycle({ name: "Retention award", archived: true });

    await expect(insertOffCycle({ name: "RETENTION AWARD" })).rejects.toThrow(
      /off_cycles_name_key/,
    );
    await expect(
      insertOffCycle({ name: "Retention award" }, weeklyHourly),
    ).resolves.toBeDefined();
  });

  it("may share a Pay date", async () => {
    await insertOffCycle({ payDate: "2031-07-01" });

    await expect(
      insertOffCycle({ payDate: "2031-07-01" }),
    ).resolves.toBeDefined();
  });

  it("belong to a Pay group that exists, and need a Pay date", async () => {
    await expect(
      insertOffCycle({}, "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ"),
    ).rejects.toThrow(/off_cycles_pay_group_id_fkey/);
    await expect(insertOffCycle({ payDate: null })).rejects.toThrow(/pay_date/);
  });

  it("name a Milestone set that exists, or none", async () => {
    await expect(
      insertOffCycle({ milestoneSetId: "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ" }),
    ).rejects.toThrow(/off_cycles_milestone_set_id_fkey/);
  });

  it("are never deleted by the App", async () => {
    const id = await insertOffCycle();

    await expect(
      app.deleteFrom("offCycles").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("schedules and generations of an Off-cycle", () => {
  const approval = { number: 1, approvedAt: new Date(), approvedBy: SYSTEM };

  /**
   * Adds a Generation of `payGroupId`'s Off-cycle `offCycleId`, with no
   * range, or of its Regular cycle for `null`, with one, and `columns`
   * over it. Its id.
   */
  async function insertGeneration(
    offCycleId: string | null,
    payGroupId = monthlySalaried,
    columns: Record<string, unknown> = {},
  ) {
    const id = newId();
    await owner
      .insertInto("generations")
      .values({
        id,
        payGroupId,
        offCycleId,
        fromFirstDay: offCycleId ? null : "2031-06-01",
        toFirstDay: offCycleId ? null : "2031-06-01",
        madeBy: SYSTEM,
        outcomes: JSON.stringify([]),
        ...columns,
      } as never)
      .execute();
    return id;
  }

  /**
   * Inserts a Schedule of the Monthly salaried Pay group's Off-cycle
   * `offCycleId`, with no period, a Draft unless `columns` say otherwise,
   * as `db`. Its id.
   */
  async function insertSchedule(
    offCycleId: string | null,
    columns: Record<string, unknown> = {},
    db = owner,
  ) {
    const id = newId();
    const version = await owner
      .selectFrom("milestoneSetVersions")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    await db
      .insertInto("schedules")
      .values({
        id,
        payGroupId: monthlySalaried,
        offCycleId,
        periodFirstDay: null,
        periodLastDay: null,
        state: "draft",
        generationId:
          columns.generationId ?? (await insertGeneration(offCycleId)),
        milestoneSetVersionId: version.id,
        structure: { payDate: "2031-06-15" },
        parties: {},
        workingWeeks: JSON.stringify([]),
        ...columns,
      } as never)
      .execute();
    return id;
  }

  it("belong to an Off-cycle of their own Pay group", async () => {
    const another = await insertOffCycle({}, weeklyHourly);

    await expect(
      insertSchedule(another, { generationId: await insertGeneration(null) }),
    ).rejects.toThrow(/schedules_off_cycle_fkey/);
    await expect(insertGeneration(another)).rejects.toThrow(
      /generations_off_cycle_fkey/,
    );
    await expect(
      insertGeneration(another, weeklyHourly),
    ).resolves.toBeDefined();
  });

  it("belong to an Off-cycle or a Supplementary cycle, never both", async () => {
    const offCycle = await insertOffCycle();
    const cycle = await insertSupplementaryCycle();

    await expect(
      insertSchedule(offCycle, { supplementaryCycleId: cycle }),
    ).rejects.toThrow(/schedules_cycle_check/);
    await expect(
      insertGeneration(offCycle, monthlySalaried, {
        supplementaryCycleId: cycle,
      }),
    ).rejects.toThrow(/generations_cycle_check/);
  });

  it("have no Pay period or range, which every other row has", async () => {
    const offCycle = await insertOffCycle();

    await expect(
      insertSchedule(offCycle, {
        periodFirstDay: "2031-06-01",
        periodLastDay: "2031-06-30",
      }),
    ).rejects.toThrow(/schedules_off_cycle_period_check/);
    await expect(
      insertSchedule(null, {
        periodFirstDay: null,
        periodLastDay: null,
      }),
    ).rejects.toThrow(/schedules_off_cycle_period_check/);
    await expect(
      insertSchedule(null, {
        periodFirstDay: "2031-06-01",
        periodLastDay: null,
      }),
    ).rejects.toThrow(/schedules_off_cycle_period_check/);
    await expect(
      insertGeneration(offCycle, monthlySalaried, {
        fromFirstDay: "2031-06-01",
        toFirstDay: "2031-06-01",
      }),
    ).rejects.toThrow(/generations_off_cycle_range_check/);
    await expect(
      insertGeneration(null, monthlySalaried, {
        fromFirstDay: null,
        toFirstDay: null,
      }),
    ).rejects.toThrow(/generations_off_cycle_range_check/);
  });

  it("allow one Draft and one Live for each Off-cycle, numbered uniquely", async () => {
    const offCycle = await insertOffCycle();
    const other = await insertOffCycle();
    await insertSchedule(offCycle);
    await insertSchedule(offCycle, { state: "live", ...approval });
    await insertSchedule(other);
    await insertSchedule(other, { state: "live", ...approval });

    await expect(insertSchedule(offCycle)).rejects.toThrow(
      /schedules_off_cycle_draft_key/,
    );
    await expect(
      insertSchedule(offCycle, { state: "live", ...approval, number: 2 }),
    ).rejects.toThrow(/schedules_off_cycle_live_key/);
    await expect(
      insertSchedule(offCycle, { state: "superseded", ...approval }),
    ).rejects.toThrow(/schedules_off_cycle_number_key/);
  });

  it("are deleted by the App only while Drafts, and never move to a Cycle", async () => {
    const offCycle = await insertOffCycle();
    const draft = await insertSchedule(offCycle, {}, app);
    const live = await insertSchedule(
      offCycle,
      { state: "live", ...approval },
      app,
    );

    await expect(
      app
        .updateTable("schedules")
        .set({ offCycleId: null })
        .where("id", "=", draft)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.deleteFrom("schedules").where("id", "=", live).execute(),
    ).rejects.toThrow(/permission denied/);
    await app.deleteFrom("schedules").where("id", "=", draft).execute();
    expect(
      await app
        .selectFrom("schedules")
        .select("id")
        .where("id", "in", [draft, live])
        .execute(),
    ).toEqual([{ id: live }]);
  });
});

describe("schedules and generations of a Supplementary cycle", () => {
  const approval = { number: 1, approvedAt: new Date(), approvedBy: SYSTEM };

  /** Adds a Generation of `payGroupId`'s, of its cycle `cycleId` if given. Its id. */
  async function insertGeneration(
    payGroupId = monthlySalaried,
    cycleId: string | null = null,
  ) {
    const id = newId();
    await owner
      .insertInto("generations")
      .values({
        id,
        payGroupId,
        supplementaryCycleId: cycleId,
        fromFirstDay: "2031-01-01",
        toFirstDay: "2031-01-01",
        madeBy: SYSTEM,
        outcomes: JSON.stringify([]),
      })
      .execute();
    return id;
  }

  /**
   * Inserts a Schedule of the Monthly salaried Pay group's, of its cycle
   * `cycleId` (the Regular cycle for `null`), for the period from
   * `first`, a Draft unless `columns` say otherwise, as `db`. Its id.
   */
  async function insertSchedule(
    cycleId: string | null,
    first: string,
    columns: Record<string, unknown> = {},
    db = owner,
  ) {
    const id = newId();
    const version = await owner
      .selectFrom("milestoneSetVersions")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    await db
      .insertInto("schedules")
      .values({
        id,
        payGroupId: monthlySalaried,
        supplementaryCycleId: cycleId,
        periodFirstDay: first,
        periodLastDay: first,
        state: "draft",
        generationId: await insertGeneration(),
        milestoneSetVersionId: version.id,
        structure: {
          frequency: "quarterly",
          periodStart: "2026-01-01",
          rule: { kind: "last-day" },
        },
        parties: {},
        workingWeeks: JSON.stringify([]),
        ...columns,
      } as never)
      .execute();
    return id;
  }

  it("belong to a cycle of their own Pay group", async () => {
    const another = await insertSupplementaryCycle({}, weeklyHourly);

    await expect(insertSchedule(another, "2031-01-01")).rejects.toThrow(
      /schedules_supplementary_cycle_fkey/,
    );
    await expect(insertGeneration(monthlySalaried, another)).rejects.toThrow(
      /generations_supplementary_cycle_fkey/,
    );
    await expect(
      insertGeneration(weeklyHourly, another),
    ).resolves.toBeDefined();
  });

  it("stand beside the Regular cycle's Draft and Live of the same period", async () => {
    const cycle = await insertSupplementaryCycle();
    await insertSchedule(null, "2031-01-01");
    await insertSchedule(null, "2031-01-01", { state: "live", ...approval });

    await expect(insertSchedule(cycle, "2031-01-01")).resolves.toBeDefined();
    await expect(
      insertSchedule(cycle, "2031-01-01", { state: "live", ...approval }),
    ).resolves.toBeDefined();
  });

  it("allow one Draft and one Live for each cycle and period, numbered uniquely", async () => {
    const cycle = await insertSupplementaryCycle();
    const other = await insertSupplementaryCycle();
    await insertSchedule(cycle, "2031-04-01");
    await insertSchedule(cycle, "2031-04-01", { state: "live", ...approval });
    await insertSchedule(other, "2031-04-01");
    await insertSchedule(other, "2031-04-01", { state: "live", ...approval });

    await expect(insertSchedule(cycle, "2031-04-01")).rejects.toThrow(
      /schedules_supplementary_draft_key/,
    );
    await expect(
      insertSchedule(cycle, "2031-04-01", {
        state: "live",
        ...approval,
        number: 2,
      }),
    ).rejects.toThrow(/schedules_supplementary_live_key/);
    await expect(
      insertSchedule(cycle, "2031-04-01", { state: "superseded", ...approval }),
    ).rejects.toThrow(/schedules_supplementary_number_key/);
  });

  it("are deleted by the App only while Drafts, and never move between cycles", async () => {
    const cycle = await insertSupplementaryCycle();
    const draft = await insertSchedule(cycle, "2031-07-01", {}, app);
    const live = await insertSchedule(
      cycle,
      "2031-10-01",
      { state: "live", ...approval },
      app,
    );

    await expect(
      app
        .updateTable("schedules")
        .set({ supplementaryCycleId: null })
        .where("id", "=", draft)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.deleteFrom("schedules").where("id", "=", live).execute(),
    ).rejects.toThrow(/permission denied/);
    await app.deleteFrom("schedules").where("id", "=", draft).execute();
    expect(
      await app
        .selectFrom("schedules")
        .select("id")
        .where("id", "in", [draft, live])
        .execute(),
    ).toEqual([{ id: live }]);
  });

  // ADR 0012: the server a deploy behind, v1, runs on this schema. Its
  // statements, as on main: no ON CONFLICT and no constraint names, each
  // write naming no cycle and giving its period, so each row it writes is
  // the Regular cycle's.
  it("still take v1's Regular generate and approve, beside a Supplementary cycle's and an Off-cycle's", async () => {
    const cycle = await insertSupplementaryCycle();
    await insertSchedule(cycle, "2032-01-01");
    await insertSchedule(cycle, "2032-01-01", { state: "live", ...approval });
    const offCycle = await insertOffCycle({ payDate: "2032-01-30" });
    for (const columns of [{}, { state: "live", ...approval }]) {
      await insertSchedule(null, "2032-01-01", {
        offCycleId: offCycle,
        periodFirstDay: null,
        periodLastDay: null,
        generationId: await insertOffCycleGeneration(offCycle),
        structure: { payDate: "2032-01-30" },
        ...columns,
      });
    }
    const version = await owner
      .selectFrom("milestoneSetVersions")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();

    /** v1's generating: a Generation, then a Draft and its dates in it. */
    async function v1Generate() {
      const generationId = newId();
      await app
        .insertInto("generations")
        .values({
          id: generationId,
          payGroupId: monthlySalaried,
          fromFirstDay: "2032-01-01",
          toFirstDay: "2032-01-01",
          madeBy: SYSTEM,
          outcomes: JSON.stringify([]),
        })
        .execute();
      const id = newId();
      await app
        .insertInto("schedules")
        .values({
          id,
          payGroupId: monthlySalaried,
          periodFirstDay: "2032-01-01",
          periodLastDay: "2032-01-31",
          state: "draft",
          generationId,
          milestoneSetVersionId: version.id,
          structure: {
            frequency: "monthly",
            periodStart: null,
            rule: { kind: "last-day" },
          },
          parties: {},
          workingWeeks: JSON.stringify([]),
        })
        .execute();
      await app
        .insertInto("scheduleDates")
        .values({
          scheduleId: id,
          position: 0,
          side: "pay-date",
          gapAlone: "2032-01-30",
          landed: "2032-01-30",
        })
        .execute();
      return id;
    }

    /** v1's approving: any Live Superseded, then the Draft Live, numbered on. */
    async function v1Approve(draft: string, number: number, live?: string) {
      if (live) {
        await app
          .updateTable("schedules")
          .set({ state: "superseded" })
          .where("id", "=", live)
          .execute();
      }
      await app
        .updateTable("schedules")
        .set({
          state: "live",
          number,
          approvedAt: new Date(),
          approvedBy: SYSTEM,
        })
        .where("id", "=", draft)
        .execute();
    }

    const first = await v1Generate();
    await expect(v1Generate()).rejects.toThrow(/schedules_draft_key/);
    // Regenerating replaces the Draft.
    await app.deleteFrom("schedules").where("id", "=", first).execute();
    const draft = await v1Generate();
    await v1Approve(draft, 1);
    const next = await v1Generate();
    await v1Approve(next, 2, draft);

    expect(
      await app
        .selectFrom("schedules")
        .select(["id", "state", "number", "supplementaryCycleId", "offCycleId"])
        .where("payGroupId", "=", monthlySalaried)
        .where("periodFirstDay", "=", "2032-01-01")
        .where("supplementaryCycleId", "is", null)
        .orderBy("number")
        .execute(),
    ).toEqual([
      {
        id: draft,
        state: "superseded",
        number: 1,
        supplementaryCycleId: null,
        offCycleId: null,
      },
      {
        id: next,
        state: "live",
        number: 2,
        supplementaryCycleId: null,
        offCycleId: null,
      },
    ]);
  });
});
