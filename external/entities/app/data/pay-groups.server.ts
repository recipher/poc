import type { Insertable, Selectable } from "kysely";

import type { PayGroups } from "../../db/types.ts";
import type { PayDateRule, PayGroup, PaySchedule } from "../lib/pay-groups.ts";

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
  "archived",
] as const;

/** A `pay_groups` row, as `payGroupColumns` reads it. */
export type PayGroupRow = Pick<
  Selectable<PayGroups>,
  (typeof payGroupColumns)[number]
>;

/**
 * The Pay date rule a row's `rule_*` columns hold, which its check
 * constraints say are exactly its kind's.
 */
function ruleOf(row: PayGroupRow): PayDateRule {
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
  const { id, legalEntityId, name, frequency, periodStart, archived } = row;
  return {
    id,
    legalEntityId,
    name,
    frequency,
    periodStart,
    rule: ruleOf(row),
    archived,
  };
}

/**
 * The columns that hold a Pay schedule: its frequency, its period start
 * and its rule's kind and parameters, `null` for those its kind hasn't, as
 * an insert or an update writes them.
 */
export function scheduleColumnsOf({
  frequency,
  periodStart,
  rule,
}: PaySchedule) {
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
 * one field, and whether it's Archived, with its `id` and `version` to say
 * which record and version the Change is to.
 */
export function payGroupChangeFields(payGroup: PayGroup & { version: number }) {
  const {
    id,
    version,
    legalEntityId,
    name,
    frequency,
    periodStart,
    rule,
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
    archived,
  };
}
