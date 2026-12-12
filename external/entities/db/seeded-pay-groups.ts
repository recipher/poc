import type { PayGroup } from "../app/lib/pay-groups.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import { seededPayrollProviders } from "./seeded-payroll-providers.ts";

/** A seeded Legal Entity's id, by its legal name. */
function legalEntityId(legalName: string) {
  const legalEntity = seededLegalEntities.find(
    (each) => each.legalName === legalName,
  );
  if (!legalEntity) throw new Error(`No seeded Legal Entity is ${legalName}`);
  return legalEntity.id;
}

/** A seeded Payroll provider's id, by its name. */
function payrollProviderId(name: string) {
  const payrollProvider = seededPayrollProviders.find(
    (each) => each.name === name,
  );
  if (!payrollProvider)
    throw new Error(`No seeded Payroll provider is called ${name}`);
  return payrollProvider.id;
}

/**
 * A seeded Pay group: open, so it has no `archived`, following its Pay
 * frequency and kind's default Milestone set, so it has no
 * `milestoneSetId`, and following its Legal Entity's Payroll provider
 * unless it names its own.
 */
export type SeededPayGroup = Omit<
  PayGroup,
  "archived" | "payrollProviderId" | "milestoneSetId"
> & {
  payrollProviderId?: string;
};

/**
 * Entities' 15 seeded Pay groups, with fixed ULIDs, none Archived: one for
 * every seeded Legal Entity, and a second for Recipher Ltd, Acme
 * Construction Ltd and Harbour Property Group Portugal, Lda. Between them they use every Pay frequency and every
 * kind of Pay date rule. The counted ones start on Monday 5 January 2026.
 * Those two seconds name their own Payroll provider, another than their
 * Legal Entity's (ADR 0050); the rest follow their Legal Entity's.
 *
 * Worker's hand-kept Copy of them, in `packages/worker/db/seeded-entities.ts`,
 * holds the same ids, names and Legal Entities: change one list, change the
 * other.
 */
export const seededPayGroups: SeededPayGroup[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG001",
    legalEntityId: legalEntityId("Recipher Ltd"),
    name: "Monthly salaried",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "last-day" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG002",
    legalEntityId: legalEntityId("Recipher Ltd"),
    name: "Weekly hourly",
    frequency: "weekly",
    periodStart: "2026-01-05",
    rule: { kind: "days-after-end", days: 5 },
    // Recipher Ltd's is Recipher Payroll.
    payrollProviderId: payrollProviderId("Northgate Payroll Services"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG003",
    legalEntityId: legalEntityId("Recipher B.V."),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "day-of-month", day: 25, month: "period-month" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG004",
    legalEntityId: legalEntityId("Acme Construction Ltd"),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "last-day" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
    legalEntityId: legalEntityId("Acme Construction Ltd"),
    name: "Fortnightly site staff",
    frequency: "fortnightly",
    periodStart: "2026-01-05",
    rule: { kind: "weekday", weekday: "friday", placement: "last-of-period" },
    // Acme Construction Ltd's is Northgate Payroll Services.
    payrollProviderId: payrollProviderId("Recipher Payroll"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG006",
    legalEntityId: legalEntityId("Acme Construction (Scotland) Ltd"),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "days-before-end", days: 2 },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG007",
    legalEntityId: legalEntityId("Acme Construction Ireland Ltd"),
    name: "Weekly",
    frequency: "weekly",
    periodStart: "2026-01-05",
    rule: { kind: "weekday", weekday: "friday", placement: "first-after-end" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG008",
    legalEntityId: legalEntityId("Brightside Homes, Inc."),
    name: "Semi-monthly",
    frequency: "semi-monthly",
    periodStart: null,
    rule: { kind: "last-day" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG009",
    legalEntityId: legalEntityId("Dunmore Estates (Pty) Ltd"),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "day-of-month", day: 1, month: "following-month" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG010",
    legalEntityId: legalEntityId("Evergreen Maintenance K.K."),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "day-of-month", day: 25, month: "period-month" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG011",
    legalEntityId: legalEntityId("Fairway Lettings Private Limited"),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "last-day" },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG012",
    legalEntityId: legalEntityId("Granite & Co Pty Ltd"),
    name: "Fortnightly",
    frequency: "fortnightly",
    periodStart: "2026-01-05",
    rule: { kind: "days-after-end", days: 3 },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG013",
    legalEntityId: legalEntityId("Harbour Property Group Ltda."),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "days-after-end", days: 5 },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG014",
    legalEntityId: legalEntityId("Harbour Property Group Portugal, Lda."),
    name: "Four-weekly",
    frequency: "four-weekly",
    periodStart: "2026-01-05",
    rule: { kind: "days-before-end", days: 1 },
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG015",
    legalEntityId: legalEntityId("Harbour Property Group Portugal, Lda."),
    name: "Monthly",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "day-of-month", day: 25, month: "period-month" },
  },
];
