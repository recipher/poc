import { newId, type Author } from "@poc/db";
import {
  entitiesSource,
  payGroupDetailTypes,
  type EventKind,
  type PayGroupEvent,
  type PayGroupRecord,
} from "@poc/events";
import type { ChangeFields } from "@poc/history";
import type { Insertable, Selectable } from "kysely";

import type { PayGroups } from "../../db/types.ts";
import {
  followsLegalEntity,
  type PayDateRule,
  type PayGroup,
  type PayDateStructure,
} from "../lib/pay-groups.ts";

/** A Pay group's columns, as the pages show it: no audit columns. */
export const payGroupColumns = [
  "id",
  "legalEntityId",
  "name",
  "frequency",
  "periodStart",
  "ruleKind",
  "ruleDays",
  "ruleWeekday",
  "ruleWeekdayPlacement",
  "ruleDay",
  "ruleMonth",
  "payrollProviderId",
  "milestoneSetId",
  "archived",
] as const;

/** A `pay_groups` row, as `payGroupColumns` reads it. */
export type PayGroupRow = Pick<
  Selectable<PayGroups>,
  (typeof payGroupColumns)[number]
>;

/**
 * A Pay date rule's kind and parameters, flat, as a row's `rule_*` columns
 * and the Pay group form's fields hold them: a parameter its kind hasn't is
 * `null` or missing.
 */
type RuleColumns = Pick<PayGroups, "ruleKind"> &
  Partial<
    Pick<
      PayGroups,
      | "ruleDays"
      | "ruleWeekday"
      | "ruleWeekdayPlacement"
      | "ruleDay"
      | "ruleMonth"
    >
  >;

/**
 * The Pay date rule `row`'s `rule_*` columns hold, once they're known to be
 * exactly its kind's: a row's check constraints say so, and the Pay group
 * form's schema checks it.
 */
export function payDateRuleOf(row: RuleColumns): PayDateRule {
  switch (row.ruleKind) {
    case "last-day":
      return { kind: "last-day" };
    case "days-before-end":
    case "days-after-end":
      return { kind: row.ruleKind, days: row.ruleDays! };
    case "weekday":
      return {
        kind: "weekday",
        weekday: row.ruleWeekday!,
        placement: row.ruleWeekdayPlacement!,
      };
    case "day-of-month":
      return { kind: "day-of-month", day: row.ruleDay!, month: row.ruleMonth! };
  }
}

/** The Pay group a row holds. */
export function payGroupOf(row: PayGroupRow): PayGroup {
  const {
    id,
    legalEntityId,
    name,
    frequency,
    periodStart,
    payrollProviderId,
    milestoneSetId,
    archived,
  } = row;
  return {
    id,
    legalEntityId,
    name,
    frequency,
    periodStart,
    rule: payDateRuleOf(row),
    payrollProviderId,
    milestoneSetId,
    archived,
  };
}

/**
 * The columns that hold the structure of a Pay group's Pay dates: its
 * frequency, its period start and its rule's kind and parameters, `null`
 * for those its kind hasn't, as an insert or an update writes them.
 */
export function payDateStructureColumnsOf({
  frequency,
  periodStart,
  rule,
}: PayDateStructure) {
  return {
    frequency,
    periodStart,
    ruleKind: rule.kind,
    ruleDays: "days" in rule ? rule.days : null,
    ruleWeekday: rule.kind === "weekday" ? rule.weekday : null,
    ruleWeekdayPlacement: rule.kind === "weekday" ? rule.placement : null,
    ruleDay: rule.kind === "day-of-month" ? rule.day : null,
    ruleMonth: rule.kind === "day-of-month" ? rule.month : null,
  } satisfies Partial<Insertable<PayGroups>>;
}

/**
 * A Pay group's fields as its Changes hold them (record kind `pay-group`):
 * whose it is, its name, its Pay frequency, its period start, its rule as
 * one field, its own Payroll provider by id, or `followsLegalEntity` when
 * it follows its Legal Entity's, its Milestone set as `milestoneSet` gives
 * it, the name of the one it names or "Default", and whether it's
 * Archived, with its `id` and `version` to say which record and version
 * the Change is to.
 */
export function payGroupChangeFields(
  payGroup: PayGroup & { version: number; milestoneSet: string },
) {
  const {
    id,
    version,
    legalEntityId,
    name,
    frequency,
    periodStart,
    rule,
    payrollProviderId,
    milestoneSet,
    archived,
  } = payGroup;
  return {
    id,
    version,
    legalEntityId,
    name,
    frequency,
    periodStart,
    rule,
    payrollProviderId: payrollProviderId ?? followsLegalEntity,
    milestoneSet,
    archived,
  };
}

/**
 * A Pay group as a write leaves it: its columns, and its `version` and who
 * last wrote it, which its Events carry.
 */
export const writtenPayGroupColumns = [
  ...payGroupColumns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** A `pay_groups` row, as `writtenPayGroupColumns` reads it. */
export type WrittenPayGroup = Pick<
  Selectable<PayGroups>,
  (typeof writtenPayGroupColumns)[number]
>;

/** The fields of a Pay group its Events carry, beside its bookkeeping. */
const announcedFields = [
  "name",
  "legalEntityId",
  "payrollProviderId",
  "frequency",
  "archived",
];

/**
 * The Event announcing a write of kind `kind` by `by` that left a Pay group
 * as `row` (ADR 0044): the Pay group as a Copy keeps it, and, of a Change's
 * `before`, only the fields it carries, none if that leaves none, its
 * Payroll provider null where the Change has it follow its Legal
 * Entity's. A write to only the fields it doesn't carry (its Pay date
 * rule, Milestone set) still announces it, so a Copy's `version` keeps up.
 */
export function payGroupEventOf(
  kind: EventKind,
  by: Author,
  row: WrittenPayGroup,
  before: ChangeFields | null = null,
): PayGroupEvent {
  const announced = Object.fromEntries(
    Object.entries(before ?? {})
      .filter(([field]) => announcedFields.includes(field))
      .map(([field, value]) => [
        field,
        field === "payrollProviderId" && value === followsLegalEntity
          ? null
          : value,
      ]),
  );
  return {
    source: entitiesSource,
    detailType: payGroupDetailTypes[kind],
    detail: {
      id: newId(),
      by,
      payGroup: payGroupRecordOf(row),
      ...(Object.keys(announced).length > 0 && { before: announced }),
    },
  };
}

/**
 * A Pay group as its Events carry it, from the row a write left: its own
 * Payroll provider, null when it follows its Legal Entity's, and its Pay
 * frequency, which Track keeps.
 */
export function payGroupRecordOf({
  id,
  name,
  legalEntityId,
  payrollProviderId,
  frequency,
  archived,
  version,
  updatedAt,
  updatedBy,
}: WrittenPayGroup): PayGroupRecord {
  return {
    id,
    name,
    legalEntityId,
    payrollProviderId,
    frequency,
    archived,
    version,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
  };
}
