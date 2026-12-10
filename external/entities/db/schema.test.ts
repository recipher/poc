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

/** A counted Pay frequency's period start, or none for the others. */
const periodStartFor = (frequency: string) =>
  ["semi-monthly", "monthly"].includes(frequency) ? null : "2026-01-05";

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
  it.each(["weekly", "fortnightly", "four-weekly", "semi-monthly", "monthly"])(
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
    ["semi-monthly", "2026-01-01"],
    ["monthly", "2026-01-01"],
  ])("refuse %s with a period start of %s", async (frequency, periodStart) => {
    await expect(insertPayGroup({ frequency, periodStart })).rejects.toThrow(
      /pay_groups_period_start_check/,
    );
  });

  it("refuse any other Pay frequency", async () => {
    await expect(insertPayGroup({ frequency: "quarterly" })).rejects.toThrow(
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
