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

export type PayGroupRow = Pick<
  Selectable<PayGroups>,
  (typeof payGroupColumns)[number]
>;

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

export const writtenPayGroupColumns = [
  ...payGroupColumns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

export type WrittenPayGroup = Pick<
  Selectable<PayGroups>,
  (typeof writtenPayGroupColumns)[number]
>;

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
