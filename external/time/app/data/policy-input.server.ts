import { newId } from "@poc/db";
import { z } from "zod";

import {
  accrualChoices,
  waitingPeriodLengthMessage,
  waitingPeriodUnits,
  waitingPeriodVariants,
  mostWaitingPeriod,
  arrivalUnits,
  occasionUnits,
  mostRollingLength,
  rollingLengthUnits,
  rollingRuns,
  carryOverExpiryMonths,
  doesNotCount,
  families,
  mostAllowance,
  mostBackdatingDays,
  mostBlocksLimit,
  mostProtectedMonths,
  pauserField,
  protectorField,
  mostTypeNameCharacters,
  mostWindowClose,
  mostWindowOpensWeeks,
  policyMessages as messages,
  settingsFields,
  settingsValues,
  timesheetStates,
  isFullTimeWeek,
  lastsLonger,
  isStandardDay,
  type FullTimeWeek,
  units,
  dayUnits,
  inheritUnit,
  windowCloseUnits,
  type ArrivalUnit,
  type DayUnit,
  type OccasionUnit,
  type RollingLengthUnit,
  type RollingRuns,
  type Unit,
  tiersFrom,
  unlimited,
  type Holidays,
  type Protector,
  type Timesheet,
  type TypeSettings,
  type WindowCloseUnit,
} from "../lib/policies";
import { isIsoDate } from "../lib/days";
import {
  isRuleKind,
  rulesProblem,
  schedulingRuleOf,
  rulesProblemText,
  type SchedulingRule,
  withoutOrphanedNotice,
} from "../lib/scheduling";
import type { Season } from "../lib/seasons";

/** Each wrong field's first error, by field, of `fields`. */
export type FieldErrors<F extends string> = Partial<Record<F, string>>;

/** `error`'s first message for each of `fields`. */
export function fieldErrors<F extends string>(
  error: z.ZodError,
  fields: readonly F[],
): FieldErrors<F> {
  const errors: FieldErrors<F> = {};
  for (const issue of error.issues) {
    const field = fields.find((field) => field === issue.path[0]);
    if (field) errors[field] ??= issue.message;
  }
  return errors;
}

/** A Type's name, as the add and rename forms send it, trimmed. */
const typeName = z
  .string({ error: messages.typeName })
  .trim()
  .min(1, messages.typeName)
  .max(mostTypeNameCharacters, messages.shorterTypeName);

/** What an Administrator submits to add a Type: its name and Family. */
export const addTypeInput = z
  .object({
    typeName,
    family: z.enum(families, { error: messages.family }),
  })
  .transform(({ typeName, family }) => ({ name: typeName, family }));

/** What an Administrator submits to rename a Type. */
export const renameTypeInput = z
  .object({ typeName })
  .transform(({ typeName }) => typeName);

/** A ticked checkbox, as a form sends it: present or not. */
const ticked = z
  .string()
  .optional()
  .transform((value) => value !== undefined);

/** A number typed into a form, or nothing. */
const typedNumber = z
  .string()
  .optional()
  .transform((value) =>
    value === undefined || value.trim() === "" ? undefined : Number(value),
  );

/** The prefix of each protecting Type's field, before its id. */
const protectorPrefix = protectorField("");
/** The prefix of each Type's field pausing Accrual, before its id. */
const pauserPrefix = pauserField("");

/** The Types a form ticks as pausing Accrual, by id (`pauserField`). */
const pausersSent = (values: unknown) =>
  Object.keys(values as Record<string, unknown>).flatMap((field) =>
    field.startsWith(pauserPrefix) ? [field.slice(pauserPrefix.length)] : [],
  );

/**
 * The protecting Types a form sends, one field for each ticked, named by
 * `protectorField`, holding how long it keeps Protected days as sent.
 */
const protectorsSent = (values: unknown) =>
  Object.entries(values as Record<string, unknown>).flatMap(
    ([field, expiry]) =>
      field.startsWith(protectorPrefix) && typeof expiry === "string"
        ? [{ typeId: field.slice(protectorPrefix.length), expiry }]
        : [],
  );

/**
 * How long a protecting Type keeps Protected days, as the form sends it:
 * `never`, `null`, or a whole number of months from 1 to 60; `undefined`
 * for anything else.
 */
function protectedMonthsOf(value: string) {
  if (value === "never") return null;
  const months = Number(value);
  return Number.isInteger(months) &&
    months >= 1 &&
    months <= mostProtectedMonths
    ? months
    : undefined;
}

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

/**
 * The Scheduling rules a form sends, as JSON in `schedulingRules`: none
 * when it sends none, `undefined` when they aren't a list of rules, each
 * a kind and a length, an amount and a unit, whatever the amount, and a
 * Requirement its id, a new one given one, and its Season where it has
 * one.
 */
function schedulingRulesSent(values: unknown): SchedulingRule[] | undefined {
  const sent = (values as Record<string, unknown>).schedulingRules;
  if (sent === undefined || sent === "") return [];
  if (typeof sent !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(sent);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const rules: SchedulingRule[] = [];
  for (const rule of parsed as unknown[]) {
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
      )
    ) {
      return undefined;
    }
    if (id !== undefined && (typeof id !== "string" || id.length > 64)) {
      return undefined;
    }
    if (
      tiedTo !== undefined &&
      (typeof tiedTo !== "string" || tiedTo.length > 64 || kind !== "notice")
    ) {
      return undefined;
    }
    const sentSeason = seasonSent(season);
    if (sentSeason === null || (sentSeason && kind !== "requirement")) {
      return undefined;
    }
    rules.push(
      schedulingRuleOf(
        kind,
        { amount: typeof amount === "number" ? amount : NaN, unit },
        // A new Requirement gets its id here, kept from then on.
        id ?? newId(),
        sentSeason,
        tiedTo,
      ),
    );
  }
  // A notice tied to a Requirement no longer sent goes with it.
  return withoutOrphanedNotice(rules);
}

/** Whether `value` is a whole or half number from 0 to `most`. */
const inHalves = (value: number | undefined, most = mostAllowance) =>
  value !== undefined &&
  Number.isInteger(value * 2) &&
  value >= 0 &&
  value <= most;

/**
 * Hours and minutes typed as whole minutes: whole hours and 0 to 59
 * minutes, either blank as none; nothing when both are blank; `NaN` when
 * either isn't whole or in range.
 */
function minutesTyped(hours: number | undefined, minutes: number | undefined) {
  if (hours === undefined && minutes === undefined) return undefined;
  const h = hours ?? 0;
  const m = minutes ?? 0;
  return Number.isInteger(h) &&
    Number.isInteger(m) &&
    h >= 0 &&
    m >= 0 &&
    m < 60
    ? h * 60 + m
    : Number.NaN;
}

/** The most minutes an amount in hours may be: the largest Allowance's days of 24h. */
const mostMinutes = mostAllowance * 24 * 60;

/** Whether `value` is whole minutes from `least` to the most an amount may be. */
const inMinutes = (value: number | undefined, least = 0) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= mostMinutes;

/** Whether `value` is a whole number from `least` to `most`. */
const wholeIn = (value: number | undefined, least: number, most: number) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= most;

/**
 * What an Administrator submits to set all of a Type's settings in a
 * Policy: `counts`, `none`, `leaveYear`, `rolling`, `occasion` or `arrival`, and the
 * `unit` it's counted in, `days` or `hours`, or `weeks` per Occasion or
 * per Arrival (`arrivalUnit` where it sends none); per Leave year, days
 * without one. Counted neither per Occasion nor per Arrival, `inherit` leaves it to the layers above, which come to `inheritedUnit`.
 * Every amount is typed in the unit, or the one inherited: whole and half days, whole weeks, or in hours whole
 * hours in its field and the minutes left in `<field>Minutes`. For any but
 * a Type counted per Arrival, `approval` ticked or not and `backdating`
 * `none`, `days` with `backdatingDays`, or `unlimited`; per Leave year,
 * its `allowance`, 0 allowed, `accrual` (upfront or monthly, omitted to
 * inherit), the Types pausing Accrual, a field each by `pauserField`,
 * `waitingPeriod` (`none`, or its unit with `waitingPeriodLength` and
 * `waitingPeriodVariant`, omitted to inherit),
 * its carry-over rule and its protecting
 * Types, a field for each by `protectorField`, its Scheduling rules as
 * JSON in `schedulingRules` (`schedulingRulesValues`), and, where `proRateShown`
 * says the form has it, whether it's pro-rated by Working pattern
 * (`proRate` ticked); per Rolling period, its `rollingAllowance`, its
 * length, `rollingLength` of `rollingLengthUnit`, which way it runs
 * (`rollingRuns`) and whether it's pro-rated (`proRate` ticked); per
 * Occasion, its `occasionAllowance` (unless
 * `noFixedAmount`) and, but in weeks, whether it's pro-rated (`proRate`
 * ticked), and per either none of a Leave year's Accrual, Waiting period, carry-over
 * rule, protecting Types or Scheduling rules; per Arrival, its
 * Allowance (unless `noLimit`), another for two or more children (when
 * `several`), Window and most Blocks (when `blocksLimited`). A Type
 * counted per Arrival always needs approval and is backdated without
 * limit, whatever's sent.
 */
export const typeSettingsInput = z
  .preprocess(
    (values) => ({
      ...(values as object),
      protectedBy: protectorsSent(values),
      pausedBy: pausersSent(values),
      schedulingRules: schedulingRulesSent(values),
    }),
    z.object({
      counts: z.enum(["none", "leaveYear", "rolling", "occasion", "arrival"], {
        error: messages.counts,
      }),
      unit: z
        .enum([...units, inheritUnit], { error: messages.unit })
        .optional(),
      inheritedUnit: z.enum(dayUnits).optional(),
      approval: ticked,
      backdating: z.enum(["none", "days", "unlimited"]).optional(),
      backdatingDays: typedNumber,
      allowance: typedNumber,
      allowanceMinutes: typedNumber,
      accrual: z.enum(accrualChoices, { error: messages.accrual }).optional(),
      waitingPeriod: z
        .enum(["none", ...waitingPeriodUnits], {
          error: messages.waitingPeriod,
        })
        .optional(),
      waitingPeriodLength: typedNumber,
      waitingPeriodVariant: z.enum(waitingPeriodVariants).optional(),
      carriesOver: ticked,
      carryOverNoLimit: ticked,
      carryOverCap: typedNumber,
      carryOverCapMinutes: typedNumber,
      carryOverExpiry: z.string().optional(),
      secondTier: ticked,
      secondTierNoLimit: ticked,
      secondTierCap: typedNumber,
      secondTierCapMinutes: typedNumber,
      secondTierExpiry: z.string().optional(),
      deficitCarries: ticked,
      proRate: ticked,
      proRateShown: ticked,
      rollingAllowance: typedNumber,
      rollingAllowanceMinutes: typedNumber,
      rollingLength: typedNumber,
      rollingLengthUnit: z
        .enum(rollingLengthUnits, { error: messages.rollingLengthUnit })
        .optional(),
      rollingRuns: z
        .enum(rollingRuns, { error: messages.rollingRuns })
        .optional(),
      noFixedAmount: ticked,
      occasionAllowance: typedNumber,
      occasionAllowanceMinutes: typedNumber,
      arrivalUnit: z.enum(arrivalUnits).optional(),
      noLimit: ticked,
      arrivalAllowance: typedNumber,
      arrivalAllowanceMinutes: typedNumber,
      several: ticked,
      arrivalAllowanceForSeveral: typedNumber,
      arrivalAllowanceForSeveralMinutes: typedNumber,
      windowOpensWeeks: typedNumber,
      windowCloses: typedNumber,
      windowClosesUnit: z.enum(windowCloseUnits).optional(),
      blocksLimited: ticked,
      mostBlocks: typedNumber,
      protectedBy: z.array(
        z.object({ typeId: z.string(), expiry: z.string() }),
      ),
      pausedBy: z.array(z.string()),
      // Checked below, for a Type counted per Leave year alone.
      schedulingRules: z.custom<SchedulingRule[] | undefined>(),
    }),
  )
  .transform((input) => {
    const inherits = input.unit === inheritUnit;
    const unit: Unit | undefined = inherits
      ? (input.inheritedUnit ?? "days")
      : input.counts === "arrival"
        ? ((input.unit as Unit | undefined) ?? input.arrivalUnit)
        : (input.unit as Unit | undefined);
    const amount = (value: number | undefined, minutes: number | undefined) =>
      unit === "hours" ? minutesTyped(value, minutes) : value;
    return {
      ...input,
      unit,
      inherits,
      allowance: amount(input.allowance, input.allowanceMinutes),
      carryOverCap: amount(input.carryOverCap, input.carryOverCapMinutes),
      secondTierCap: amount(input.secondTierCap, input.secondTierCapMinutes),
      rollingAllowance: amount(
        input.rollingAllowance,
        input.rollingAllowanceMinutes,
      ),
      occasionAllowance: amount(
        input.occasionAllowance,
        input.occasionAllowanceMinutes,
      ),
      arrivalAllowance: amount(
        input.arrivalAllowance,
        input.arrivalAllowanceMinutes,
      ),
      arrivalAllowanceForSeveral: amount(
        input.arrivalAllowanceForSeveral,
        input.arrivalAllowanceForSeveralMinutes,
      ),
    };
  })
  .superRefine((input, ctx) => {
    const issue = (field: (typeof settingsFields)[number], message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    if (input.counts === "arrival") {
      if (input.inherits) issue("unit", messages.unit);
      arrivalIssues(input, issue);
      return;
    }
    const { backdating, backdatingDays, counts, allowance, unit } = input;
    if (backdating === undefined) issue("backdating", messages.backdating);
    if (unit === "weeks" && counts !== "occasion") {
      issue("unit", messages.unit);
    }
    const hours = unit === "hours";
    if (
      backdating === "days" &&
      !wholeIn(backdatingDays, 1, mostBackdatingDays)
    ) {
      issue("backdatingDays", messages.backdatingDays);
    }
    if (counts === "none") return;
    if (counts === "rolling") {
      rollingIssues(input, issue);
      return;
    }
    if (counts === "occasion") {
      occasionIssues(input, issue);
      return;
    }
    const { waitingPeriod } = input;
    if (waitingPeriod !== undefined && waitingPeriod !== "none") {
      if (
        !wholeIn(input.waitingPeriodLength, 1, mostWaitingPeriod[waitingPeriod])
      ) {
        issue("waitingPeriodLength", waitingPeriodLengthMessage(waitingPeriod));
      }
      if (input.waitingPeriodVariant === undefined) {
        issue("waitingPeriodVariant", messages.waitingPeriodVariant);
      }
    }
    if (!(hours ? inMinutes(allowance) : inHalves(allowance))) {
      issue("allowance", hours ? messages.allowanceHours : messages.allowance);
    }
    if (
      input.protectedBy.some(
        ({ expiry }) => protectedMonthsOf(expiry) === undefined,
      )
    ) {
      issue("protectedBy", messages.protectedBy);
    }
    const rulesRefused =
      input.schedulingRules === undefined
        ? "length"
        : rulesProblem(input.schedulingRules);
    if (rulesRefused) {
      issue("schedulingRules", rulesProblemText[rulesRefused]);
    }
    if (!input.carriesOver) return;
    const capped = (cap: number | undefined) =>
      hours ? inMinutes(cap, 1) : inHalves(cap) && cap! >= 0.5;
    const capMessage = hours
      ? messages.carryOverCapHours
      : messages.carryOverCap;
    if (!input.carryOverNoLimit && !capped(input.carryOverCap)) {
      issue("carryOverCap", capMessage);
    }
    const expiry = expiryMonthsOf(input.carryOverExpiry);
    if (expiry === undefined) {
      issue("carryOverExpiry", messages.carryOverExpiry);
    }
    if (!input.secondTier) return;
    if (!input.secondTierNoLimit && !capped(input.secondTierCap)) {
      issue("secondTierCap", capMessage);
    }
    const secondExpiry = expiryMonthsOf(input.secondTierExpiry);
    if (secondExpiry === undefined) {
      issue("secondTierExpiry", messages.carryOverExpiry);
    } else if (
      expiry !== undefined &&
      !lastsLonger(
        { cap: null, expiryMonths: secondExpiry },
        { cap: null, expiryMonths: expiry },
      )
    ) {
      // Filled first, so the order is never in doubt (ADR 0088).
      issue("secondTierExpiry", messages.secondTierLonger);
    }
  })
  .transform((input): TypeSettings => {
    if (input.counts === "arrival") {
      return {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: input.unit as ArrivalUnit,
          allowance: input.noLimit ? null : input.arrivalAllowance!,
          allowanceForSeveral:
            input.noLimit || !input.several
              ? null
              : input.arrivalAllowanceForSeveral!,
          window: {
            opensWeeksBefore: input.windowOpensWeeks ?? 0,
            closes: {
              count: input.windowCloses!,
              unit: input.windowClosesUnit!,
            },
          },
          mostBlocks: input.blocksLimited ? input.mostBlocks! : null,
        },
      };
    }
    const { approval, backdating, backdatingDays, allowance } = input;
    if (input.counts === "occasion") {
      const unit = input.unit as OccasionUnit;
      return {
        approval,
        backdating: backdating === "days" ? backdatingDays! : backdating!,
        counting: {
          per: "occasion",
          unit,
          // Never in weeks, where every calendar day counts.
          proRate: input.proRate && unit !== "weeks",
          gives: {
            allowance: input.noFixedAmount ? null : input.occasionAllowance!,
          },
        },
      };
    }
    // Left to the layers above, it has none of its own; per Leave year,
    // one sending none is in days.
    const unit = input.inherits
      ? undefined
      : ((input.unit as DayUnit | undefined) ??
        (input.counts === "leaveYear" ? "days" : undefined));
    if (input.counts === "rolling") {
      return {
        approval,
        backdating: backdating === "days" ? backdatingDays! : backdating!,
        counting: {
          per: "rolling",
          ...(unit !== undefined && { unit }),
          allowance: input.rollingAllowance!,
          length: {
            count: input.rollingLength!,
            unit: input.rollingLengthUnit!,
          },
          runs: input.rollingRuns!,
          proRate: input.proRate,
        },
      };
    }
    return {
      approval,
      backdating: backdating === "days" ? backdatingDays! : backdating!,
      counting:
        input.counts === "none"
          ? unit === undefined
            ? doesNotCount
            : { ...doesNotCount, unit }
          : {
              per: "leaveYear",
              ...(unit !== undefined && { unit }),
              allowance: allowance!,
              // Only where the dialog showed it, so a form without it
              // leaves it to the layer above.
              ...(input.proRateShown && { proRate: input.proRate }),
              ...(input.accrual && { accrual: input.accrual }),
              ...(input.pausedBy.length > 0 && {
                pausedBy: input.pausedBy.sort(),
              }),
              ...(input.schedulingRules!.length > 0 && {
                schedulingRules: input.schedulingRules!,
              }),
              ...(input.waitingPeriod && {
                waitingPeriod:
                  input.waitingPeriod === "none"
                    ? "none"
                    : {
                        length: input.waitingPeriodLength!,
                        unit: input.waitingPeriod,
                        variant: input.waitingPeriodVariant!,
                      },
              }),
              carryOver: {
                tiers: input.carriesOver
                  ? tiersFrom(
                      {
                        cap: input.carryOverNoLimit
                          ? unlimited
                          : input.carryOverCap!,
                        expiryMonths: expiryMonthsOf(input.carryOverExpiry)!,
                      },
                      input.secondTier
                        ? {
                            cap: input.secondTierNoLimit
                              ? unlimited
                              : input.secondTierCap!,
                            expiryMonths: expiryMonthsOf(
                              input.secondTierExpiry,
                            )!,
                          }
                        : undefined,
                    )
                  : [{ cap: null, expiryMonths: null }],
                deficitCarries: input.deficitCarries,
                protectedBy: input.protectedBy.map(
                  ({ typeId, expiry }): Protector => ({
                    typeId,
                    expiryMonths: protectedMonthsOf(expiry)!,
                  }),
                ),
              },
            },
    };
  });

/** A Leave year's settings, which a Type counted another way hasn't. */
interface YearlySent {
  accrual?: unknown;
  waitingPeriod?: unknown;
  carriesOver: boolean;
  deficitCarries: boolean;
  protectedBy: readonly unknown[];
  pausedBy: readonly unknown[];
  schedulingRules?: readonly unknown[];
}

/** Whether any of a Leave year's settings was sent. */
const sendsYearly = (input: YearlySent) =>
  input.accrual !== undefined ||
  input.waitingPeriod !== undefined ||
  input.carriesOver ||
  input.deficitCarries ||
  input.protectedBy.length > 0 ||
  input.pausedBy.length > 0 ||
  input.schedulingRules?.length !== 0;

/**
 * What's wrong with a per-Rolling-period setting, each said to `issue`:
 * its unit, days or hours, its own or left to the layers above; its
 * Allowance; its length, 1 to 12 months or 1 to 52 weeks, and which way it
 * runs; and any of a Leave year's settings sent with it.
 */
function rollingIssues(
  input: YearlySent & {
    unit?: Unit;
    rollingAllowance?: number;
    rollingLength?: number;
    rollingLengthUnit?: RollingLengthUnit;
    rollingRuns?: RollingRuns;
  },
  issue: (field: (typeof settingsFields)[number], message: string) => void,
) {
  const { unit, rollingLengthUnit: lengthUnit } = input;
  if (unit === undefined) issue("unit", messages.unit);
  if (!isAmount(input.rollingAllowance, unit)) {
    issue("rollingAllowance", amountMessage(unit));
  }
  if (lengthUnit === undefined) {
    issue("rollingLengthUnit", messages.rollingLengthUnit);
  } else if (!wholeIn(input.rollingLength, 1, mostRollingLength[lengthUnit])) {
    issue("rollingLength", messages.rollingLength[lengthUnit]);
  }
  if (input.rollingRuns === undefined) {
    issue("rollingRuns", messages.rollingRuns);
  }
  if (sendsYearly(input)) issue("counts", messages.notPerRolling);
}

/**
 * What's wrong with a per-Occasion setting, each said to `issue`: its unit,
 * always its own; its Allowance, in whole weeks or whole and half days;
 * and any of a Leave year's settings sent with it.
 */
function occasionIssues(
  input: YearlySent & {
    unit?: Unit;
    inherits: boolean;
    noFixedAmount: boolean;
    occasionAllowance?: number;
  },
  issue: (field: (typeof settingsFields)[number], message: string) => void,
) {
  const { unit } = input;
  if (input.inherits || !(occasionUnits as readonly unknown[]).includes(unit)) {
    issue("unit", messages.occasionUnit);
  }
  if (!input.noFixedAmount && !isAmount(input.occasionAllowance, unit)) {
    issue("occasionAllowance", amountMessage(unit));
  }
  if (sendsYearly(input)) issue("counts", messages.notPerOccasion);
}

/** Whether `value` is an Allowance in `unit`: whole weeks or minutes, or half days. */
const isAmount = (value: number | undefined, unit: Unit | undefined) =>
  unit === "weeks"
    ? wholeIn(value, 0, mostAllowance)
    : unit === "hours"
      ? inMinutes(value)
      : inHalves(value);

/** What an Allowance in `unit` that isn't one says. */
const amountMessage = (unit: Unit | undefined) =>
  unit === "weeks"
    ? messages.wholeWeeks
    : unit === "hours"
      ? messages.allowanceHours
      : messages.allowance;

/**
 * What's wrong with a per-Arrival setting, each said to `issue`: its unit,
 * its Allowances, in whole weeks or whole and half days, its Window's
 * opening, from 0 to 52 weeks, and close, required and at most 18 years
 * after, and its most Blocks.
 */
function arrivalIssues(
  input: {
    unit?: Unit;
    noLimit: boolean;
    arrivalAllowance?: number;
    several: boolean;
    arrivalAllowanceForSeveral?: number;
    windowOpensWeeks?: number;
    windowCloses?: number;
    windowClosesUnit?: WindowCloseUnit;
    blocksLimited: boolean;
    mostBlocks?: number;
  },
  issue: (field: (typeof settingsFields)[number], message: string) => void,
) {
  const unit = input.unit;
  if (unit === undefined) issue("arrivalUnit", messages.arrivalUnit);
  if (!input.noLimit) {
    if (!isAmount(input.arrivalAllowance, unit)) {
      issue("arrivalAllowance", amountMessage(unit));
    }
    if (input.several && !isAmount(input.arrivalAllowanceForSeveral, unit)) {
      issue("arrivalAllowanceForSeveral", amountMessage(unit));
    }
  }
  if (
    input.windowOpensWeeks !== undefined &&
    !wholeIn(input.windowOpensWeeks, 0, mostWindowOpensWeeks)
  ) {
    issue("windowOpensWeeks", messages.windowOpensWeeks);
  }
  const closesUnit = input.windowClosesUnit;
  if (closesUnit === undefined) {
    issue("windowClosesUnit", messages.windowClosesUnit);
  } else if (!wholeIn(input.windowCloses, 1, mostWindowClose[closesUnit])) {
    issue("windowCloses", messages.windowCloses);
  }
  if (input.blocksLimited && !wholeIn(input.mostBlocks, 1, mostBlocksLimit)) {
    issue("mostBlocks", messages.mostBlocks);
  }
}

/**
 * How long carried days last, as the form sends it: `never`, or a number
 * of months from 1 to 60; `undefined` for anything else. Nothing sent is
 * for good.
 */
function expiryMonthsOf(value: string | undefined) {
  if (value === undefined || value === "never") return null;
  const months = Number(value);
  return (carryOverExpiryMonths as readonly number[]).includes(months)
    ? months
    : undefined;
}

/** What an Administrator submits to set a Policy's Leave year. */
export const leaveYearInput = z.object({
  day: z.coerce
    .number({ error: messages.day })
    .int(messages.day)
    .min(1, messages.day)
    .max(28, messages.day),
  month: z.coerce
    .number({ error: messages.month })
    .int(messages.month)
    .min(1, messages.month)
    .max(12, messages.month),
});

/**
 * What an Administrator submits to set a Policy's Holidays: `fixed`, or
 * `floating` with the id of the Type they're added to.
 */
export const holidaysInput = z
  .object({
    holidays: z.enum(["fixed", "floating"], { error: messages.holidays }),
    holidaysTypeId: z.string().optional(),
  })
  .superRefine(({ holidays, holidaysTypeId }, ctx) => {
    if (holidays === "floating" && !holidaysTypeId) {
      ctx.addIssue({
        code: "custom",
        path: ["holidaysTypeId"],
        message: messages.holidaysTypeId,
      });
    }
  })
  .transform(({ holidays, holidaysTypeId }): Holidays =>
    holidays === "fixed"
      ? { kind: "fixed" }
      : { kind: "floating", typeId: holidaysTypeId! },
  );

/**
 * What an Administrator submits to set a Policy's Timesheet: `off`,
 * `optional`, or `required` with the date it applies from, which may be in
 * the future.
 */
export const timesheetInput = z
  .object({
    timesheet: z.enum(timesheetStates, { error: messages.timesheet }),
    timesheetFrom: z.string().optional(),
  })
  .superRefine(({ timesheet, timesheetFrom }, ctx) => {
    if (timesheet === "required" && !isIsoDate(timesheetFrom ?? "")) {
      ctx.addIssue({
        code: "custom",
        path: ["timesheetFrom"],
        message: messages.timesheetFrom,
      });
    }
  })
  .transform(({ timesheet, timesheetFrom }): Timesheet =>
    timesheet === "required"
      ? { state: "required", from: timesheetFrom! }
      : { state: timesheet },
  );

/**
 * What an Administrator submits to set a Policy's Standard day, as
 * minutes: whole hours and whole minutes up to 59, coming to more than 0
 * and at most 24h, or both blank, `null`, to leave it to the layer above.
 */
export const standardDayInput = z
  .object({
    hours: z.string().optional(),
    minutes: z.string().optional(),
  })
  .transform(({ hours = "", minutes = "" }, ctx): number | null => {
    if (hours.trim() === "" && minutes.trim() === "") return null;
    // Blank as none; anything but a whole number as no number at all.
    const whole = (text: string) =>
      text.trim() === "" ? 0 : /^\d+$/.test(text.trim()) ? Number(text) : NaN;
    const m = whole(minutes);
    const total = whole(hours) * 60 + m;
    if (!(m <= 59) || !isStandardDay(total)) {
      ctx.addIssue({
        code: "custom",
        path: ["standardDay"],
        message: messages.standardDay,
      });
      return z.NEVER;
    }
    return total;
  });

/**
 * What an Administrator submits to set a Policy's Full-time week: days a
 * week, whole from 1 to 7, and hours a week as whole hours and minutes up
 * to 59, more than 0 and at most 24h for each day; or all blank, `null`,
 * to leave both to the layer above.
 */
export const fullTimeWeekInput = z
  .object({
    days: z.string().optional(),
    hours: z.string().optional(),
    minutes: z.string().optional(),
  })
  .transform(
    ({ days = "", hours = "", minutes = "" }, ctx): FullTimeWeek | null => {
      if ([days, hours, minutes].every((text) => text.trim() === "")) {
        return null;
      }
      // Blank as none; anything but a whole number as no number at all.
      const whole = (text: string) =>
        text.trim() === "" ? 0 : /^\d+$/.test(text.trim()) ? Number(text) : NaN;
      const m = whole(minutes);
      const week = { days: whole(days), minutes: whole(hours) * 60 + m };
      if (!(m <= 59) || !isFullTimeWeek(week)) {
        ctx.addIssue({
          code: "custom",
          path: ["fullTimeWeek"],
          message: messages.fullTimeWeek,
        });
        return z.NEVER;
      }
      return week;
    },
  );

/** `text` parsed as JSON, or `undefined` when it isn't. */
function json(text: unknown) {
  if (typeof text !== "string") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** A Type's settings as their form's fields, or none when they're malformed. */
function asSettingsValues(settings: unknown) {
  try {
    return settingsValues(settings as TypeSettings);
  } catch {
    return {};
  }
}

/**
 * What an Administrator submits to add a Policy set up in one go: its
 * setup as JSON, each part checked as its own form's fields would be. A
 * Type's settings are checked as their form would send them.
 */
export const policySetupInput = z.preprocess(
  json,
  z.object({
    leaveYear: leaveYearInput.nullable(),
    holidays: z
      .preprocess(
        (holidays) =>
          holidays === null
            ? null
            : {
                holidays: (holidays as Partial<Holidays>)?.kind,
                holidaysTypeId: (holidays as { typeId?: string })?.typeId,
              },
        holidaysInput.nullable(),
      )
      .nullable(),
    timesheet: z
      .preprocess(
        (timesheet) =>
          timesheet === null
            ? null
            : {
                timesheet: (timesheet as Partial<Timesheet>)?.state,
                timesheetFrom: (timesheet as { from?: string })?.from,
              },
        timesheetInput.nullable(),
      )
      .nullable(),
    entries: z.record(
      z.string(),
      z.union([
        z.literal("withdrawn"),
        z.preprocess(asSettingsValues, typeSettingsInput),
      ]),
    ),
  }),
);
