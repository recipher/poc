/**
 * A Type's Scheduling rules (ADR 0099), in order. A form sends them as JSON
 * in `schedulingRules`. Notice tied to a Requirement that isn't among them
 * goes with it.
 */
import type { PerLeaveYear } from "../policies.ts";
import {
  isBlockRequirement,
  isNotice,
  isRequirement,
  isRuleKind,
  rulesProblem,
  rulesProblemText,
  type SchedulingRule,
  type SchedulingRuleKind,
  schedulingRuleOf,
  type SchedulingRuleUnit,
  withoutOrphanedNotice,
} from "../scheduling.ts";
import type { Season } from "../seasons.ts";
import type { Fields, Setting } from "./setting.ts";

export type SchedulingRulesSlice = Pick<PerLeaveYear, "schedulingRules">;

export interface SchedulingRulesRow {
  /**
   * Its `policy_type_scheduling_rules`. A Limit is written without its
   * `id`, the column's default, and any rule without what it hasn't.
   */
  rules: readonly {
    position: number;
    kind: SchedulingRuleKind;
    length: string;
    lengthUnit: SchedulingRuleUnit;
    id?: string;
    seasonFromDay?: number | null;
    seasonFromMonth?: number | null;
    seasonToDay?: number | null;
    seasonToMonth?: number | null;
    tiedTo?: string | null;
  }[];
}

/**
 * The form's field for a Type's Scheduling rules: JSON, the list in order,
 * absent for none.
 */
const schedulingRulesValues = (
  rules: readonly SchedulingRule[],
): Record<string, string> =>
  rules.length === 0 ? {} : { schedulingRules: JSON.stringify(rules) };

/**
 * A Requirement's Season as a form sends it: none when it sends none,
 * `null` when it isn't a day and month from and to, each a number,
 * whatever the number, which `rulesProblem` judges.
 */
function seasonSent(season: unknown): Season | undefined | null {
  if (season === undefined || season === null) return undefined;
  const { from, to } = season as Record<string, unknown>;
  const dayMonth = (value: unknown) => {
    const { day, month } = (value ?? {}) as Record<string, unknown>;
    return typeof day === "number" && typeof month === "number"
      ? { day, month }
      : undefined;
  };
  const sent = { from: dayMonth(from), to: dayMonth(to) };
  return sent.from && sent.to ? { from: sent.from, to: sent.to } : null;
}

/** An id as a form may send it, or none. */
const isId = (value: unknown): value is string | undefined =>
  value === undefined || (typeof value === "string" && value.length <= 64);

/** The rule a form sends, whatever its amount, or `undefined` when it isn't one. */
function ruleSent(
  rule: unknown,
  newId: () => string,
): SchedulingRule | undefined {
  const { kind, length, id, season, tiedTo } = (rule ?? {}) as Record<
    string,
    unknown
  >;
  const { amount, unit } = (length ?? {}) as Record<string, unknown>;
  if (
    !isRuleKind(kind) ||
    !(
      unit === "days" ||
      unit === "weeks" ||
      (unit === "months" && kind === "notice")
    ) ||
    !isId(id) ||
    !isId(tiedTo) ||
    (tiedTo !== undefined && kind !== "notice")
  ) {
    return undefined;
  }
  const sentSeason = seasonSent(season);
  if (sentSeason === null || (sentSeason && kind !== "requirement")) {
    return undefined;
  }
  return schedulingRuleOf(
    kind,
    { amount: typeof amount === "number" ? amount : Number.NaN, unit },
    // A new Requirement gets its id here, kept from then on.
    id ?? newId(),
    sentSeason,
    tiedTo,
  );
}

/** The rules a form sends, none when it sends none, `undefined` when they aren't a list of them. */
function rulesSent(
  { schedulingRules: sent }: Fields,
  newId: () => string,
): SchedulingRule[] | undefined {
  if (sent === undefined || sent === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(sent);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const rules = parsed.map((rule) => ruleSent(rule, newId));
  return rules.every((rule) => rule !== undefined)
    ? withoutOrphanedNotice(rules)
    : undefined;
}

export const schedulingRulesSetting: Setting<
  SchedulingRulesSlice,
  SchedulingRulesRow
> = {
  form: {
    write: ({ schedulingRules = [] }) => schedulingRulesValues(schedulingRules),
    read(sent, { newId }, issue) {
      const schedulingRules = rulesSent(sent, newId);
      const problem = schedulingRules
        ? rulesProblem(schedulingRules)
        : "length";
      if (problem) issue("schedulingRules", rulesProblemText[problem]);
      return schedulingRules && schedulingRules.length > 0
        ? { schedulingRules }
        : {};
    },
  },
  rows: {
    none: { rules: [] },
    write: ({ schedulingRules = [] }) => ({
      rules: withoutOrphanedNotice(schedulingRules).map((rule, position) => ({
        position,
        kind: rule.kind,
        length: String(rule.length.amount),
        lengthUnit: rule.length.unit,
        ...(isRequirement(rule) && { id: rule.id }),
        ...(isNotice(rule) &&
          rule.tiedTo !== undefined && { tiedTo: rule.tiedTo }),
        ...(isBlockRequirement(rule) &&
          rule.season && {
            seasonFromDay: rule.season.from.day,
            seasonFromMonth: rule.season.from.month,
            seasonToDay: rule.season.to.day,
            seasonToMonth: rule.season.to.month,
          }),
      })),
    }),
    read: ({ rules }) =>
      rules.length === 0
        ? {}
        : {
            schedulingRules: [...rules]
              .sort((a, b) => a.position - b.position)
              .map((row) =>
                // The checks keep months to notice, and a Season, all four
                // parts of it, to a Requirement.
                schedulingRuleOf(
                  row.kind,
                  { amount: Number(row.length), unit: row.lengthUnit },
                  row.id,
                  row.seasonFromDay == null
                    ? undefined
                    : {
                        from: {
                          day: row.seasonFromDay,
                          month: row.seasonFromMonth!,
                        },
                        to: {
                          day: row.seasonToDay!,
                          month: row.seasonToMonth!,
                        },
                      },
                  row.tiedTo ?? undefined,
                ),
              ),
          },
  },
  change: {
    write({ schedulingRules = [] }) {
      const rules = withoutOrphanedNotice(schedulingRules);
      return rules.length === 0
        ? {}
        : {
            schedulingRules: rules.map((rule) => ({
              kind: rule.kind,
              ...(isRequirement(rule) && { id: rule.id }),
              length: { amount: rule.length.amount, unit: rule.length.unit },
              ...(isBlockRequirement(rule) &&
                rule.season && { season: rule.season }),
              ...(isNotice(rule) &&
                rule.tiedTo !== undefined && { tiedTo: rule.tiedTo }),
            })),
          };
    },
    /** As they are, since a Change's are only counted: a kind it doesn't know still counts. */
    read: ({ schedulingRules }) =>
      Array.isArray(schedulingRules) && schedulingRules.length > 0
        ? { schedulingRules: schedulingRules as SchedulingRule[] }
        : {},
  },
};
