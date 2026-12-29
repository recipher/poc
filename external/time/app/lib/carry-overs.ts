/**
 * Carry-overs (ADR 0073): what a Worker's Leave year carries into the next
 * when it ends, fixed by the rule and Allowance of their Effective Policy
 * the day it's made. Pure and client-safe; today is always an argument.
 */
import { type DayCount, dayCountField } from "./day-counts.ts";
import { addDays, addMonths } from "./days.ts";
import type {
  CutFrom,
  LeaveYearBounds,
  WorkerLeaveYear,
} from "./leave-year.ts";
import { carriedYearOf, carriedYearText } from "./leave-year-names.ts";
import type { Steps } from "./steps.ts";
import {
  amountIn,
  amountsAlike,
  type AmountUnit,
  type AverageDayOn,
} from "./average-working-day.ts";
import {
  amountText,
  capAmount,
  type CarryOverRule,
  type LeaveYearUnit,
  fillingOrderOf,
  secondTierOf,
  sentenceCase,
  type TierNumber,
  unlimited,
  type WaitingPeriod,
  withCaps,
} from "./policies.ts";

/**
 * How long the days left of a cut-down Leave year last: the whole next one,
 * which may be a day more than this (`CutFrom.leftUsableTo`).
 */
const cutDownMonths = 12;

/**
 * The carry-over rule a Leave year ends by, of a Type whose Policy gives
 * `rule`: that one, or for one cut down (`cutFrom`), all that's left, to
 * the last day of the next Leave year, and any deficit, whatever `rule`'s
 * Tiers say (ADR 0106). With no cap to protect days beyond, a protecting
 * Type then counts only where it keeps them for longer than that.
 */
export const ruleEnding = (
  rule: CarryOverRule,
  cutFrom: LeaveYearBounds | undefined,
): CarryOverRule =>
  cutFrom
    ? {
        tiers: [{ cap: unlimited, expiryMonths: cutDownMonths }],
        deficitCarries: true,
        protectedBy: rule.protectedBy.filter(
          ({ expiryMonths }) =>
            expiryMonths === null || expiryMonths > cutDownMonths,
        ),
      }
    : rule;

/**
 * The last day the Leave year `bounds`' own days may be used: its last, or
 * where it's cut down (`cutFrom`), as what's left of them carries, the last
 * of the year after (ADR 0106).
 */
export const ownDaysLastTo = (
  bounds: LeaveYearBounds,
  cutFrom: CutFrom | undefined,
) =>
  cutFrom
    ? (cutFrom.leftUsableTo ??
      expiryDateOf(addDays(bounds.end, 1), cutDownMonths)!)
    : bounds.end;

/** The kind of record a Carry-over's History is of (ADR 0027). */
export const carryOverRecord = "carry-over";

/**
 * A Carry-over: what one Worker's Leave year carried of one Type into the
 * next, with the rule and Allowance it was fixed by, as stored. It counts
 * in whichever Leave year contains its `anchor`, as an Adjustment does.
 */
export interface CarryOver {
  id: string;
  typeId: string;
  /** The first day of the Leave year that ended. */
  yearFirstDay: string;
  /** The last day of the Leave year that ended. */
  yearLastDay: string;
  /** The first day of the next Leave year, which it counts in. */
  anchor: string;
  /**
   * The whole twelve months its Leave year was cut down from, only where it
   * counted just from the day after the one closed before it (ADR 0106):
   * its share of the Allowance is worked out again from them, and how long
   * its days last goes by them.
   */
  cutFrom?: CutFrom;
  /**
   * The whole months after the Start date its Leave year started on (ADR
   * 0104), by which a corrected Start date redraws it: none where it went
   * by a fixed day and month.
   */
  monthsAfterStart?: number;
  /**
   * The unit it was fixed in, days where absent: in hours, its cap,
   * Allowance, what was left, the days carried and its Protected days'
   * are all minutes.
   */
  unit?: LeaveYearUnit;
  /** The Day count its year closed by, in calendar days: every day where missing. */
  dayCount?: DayCount;
  /** The rule it was fixed by. */
  rule: CarryOverRule;
  /**
   * The Allowance it was fixed by, a Leave year, not pro-rated: the one
   * its `steps` gave the year, where it has any.
   */
  allowance: number;
  /**
   * The Steps its year closed by (ADR 0105), which a corrected date picks
   * its Allowance from again: none where its Type had none, or it was made
   * before they were stored.
   */
  steps?: ClosedSteps;
  /**
   * The Waiting period from the Start date it was fixed by (ADR 0098):
   * none where its Policy had none, or it was made before they were stored.
   */
  waitingPeriod?: WaitingPeriod;
  /**
   * The Types whose Standing Time off paused its Type's Accrual when it
   * was fixed (ADR 0097, ADR 0098), which its closed year stays cut by:
   * none where its Type was upfront or paused by none, or it was made
   * before they were stored.
   */
  pausedBy?: readonly string[];
  /**
   * Whether its year was closed by a Policy that gives joiners the whole
   * first Leave year, so the Start date never cuts it: none where it didn't,
   * or it was made before that was stored.
   */
  wholeFirstYear?: true;
  /**
   * Whether its year was closed by a Policy that scales its Allowance up for
   * more than full-time: none where it didn't, or it was made before that
   * was stored.
   */
  scalesUp?: true;
  /**
   * The Floating Holidays its year's Entitlement gained beside the
   * Allowance (ADR 0078), where its Type's Holidays were Floating when it
   * was made: none where they were Fixed, or it was made before they could
   * float.
   */
  floatingHolidays?: number;
  /** The Balance the year ended with, below nothing when over. */
  leftOver: number;
  /** The days carried by the ordinary rule, below nothing for a deficit carried. */
  days: number;
  /**
   * When the Worker was reminded its days carried by the ordinary rule are
   * about to lapse, an ISO timestamp, where it was read with them and
   * they were.
   */
  remindedAt?: string | null;
  /**
   * Its parts beside its first Tier's days: its Protected days (ADR 0085),
   * a part for each protecting Type its rule names, even one that kept
   * nothing, the parts passing through from the Carry-over before,
   * Protected or carried by the ordinary rule (ADR 0088), in the order
   * they were filled, and its second Tier's. None for one made before them.
   */
  parts?: readonly CarryOverPart[];
  /**
   * The calendar days an Administrator extended its first Tier's use-by
   * date by (ADR 0088), in all, where they did.
   */
  extendedBy?: number;
  /** Each extension of a part's use-by date, oldest first, where there are any. */
  extensions?: readonly CarryOverExtension[];
}

/** The Steps a Leave year closed by, over its Type's own Allowance then. */
export interface ClosedSteps extends Steps {
  /** What the Type gave before the first Step. */
  ownAllowance: number;
}

/**
 * An Administrator's extension of a part of a Carry-over's use-by date
 * (ADR 0088): of a Tier's part, or another part by its id, by signed
 * calendar days, with a reason the Worker reads.
 */
export interface CarryOverExtension {
  id: string;
  /** The Tier whose part it extends, or none for another part. */
  tier: TierNumber | null;
  /** The other part it extends, by its id. */
  partId: string | null;
  /** Calendar days added to its date. */
  extensionDays: number;
  reason: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  madeBy: { name: string };
}

/**
 * The last day days carried by a Tier of `expiryMonths` may be used, into
 * the Leave year starting on `anchor`, out of one cut down from `cutFrom`,
 * if it was: the anchor plus the months, less a day, or for a cut-down one,
 * the last day of the next Leave year; none for good.
 */
export const tierUseByOf = (
  anchor: string,
  expiryMonths: number | null,
  cutFrom: CutFrom | undefined,
) => cutFrom?.leftUsableTo ?? expiryDateOf(anchor, expiryMonths);

/**
 * The last day a Carry-over's first Tier's days may be used, with any
 * extension of it: none for good.
 */
export function ordinaryUseByOf(
  carryOver: Pick<CarryOver, "anchor" | "rule" | "extendedBy" | "cutFrom">,
): string | null {
  const useBy = tierUseByOf(
    carryOver.anchor,
    carryOver.rule.tiers[0].expiryMonths,
    carryOver.cutFrom,
  );
  return useBy === null ? null : addDays(useBy, carryOver.extendedBy ?? 0);
}

/**
 * `carryOver` with `extensions` of its parts' use-by dates made: its first
 * Tier's in `extendedBy`, each other part's in its `useBy` and
 * `extendedBy`, and every one listed. As it is with none.
 */
export function withExtensions<T extends CarryOver>(
  carryOver: T,
  extensions: readonly CarryOverExtension[] = [],
): T {
  if (extensions.length === 0) return carryOver;
  const sum = (of: (extension: CarryOverExtension) => boolean) =>
    extensions
      .filter(of)
      .reduce((total, { extensionDays }) => total + extensionDays, 0);
  const first = sum(({ tier }) => tier === 1);
  return {
    ...carryOver,
    ...(first !== 0 ? { extendedBy: first } : {}),
    ...(carryOver.parts && {
      parts: carryOver.parts.map((part) => {
        const by = sum((extension) =>
          isTierPart(part)
            ? extension.tier === part.tier
            : extension.partId !== null && extension.partId === part.partId,
        );
        return by === 0 || part.useBy === null
          ? part
          : { ...part, useBy: addDays(part.useBy, by), extendedBy: by };
      }),
    }),
    extensions: [...extensions],
  };
}

/**
 * A part of a Carry-over beside its first Tier's days: Protected days (ADR
 * 0085), kept beyond the caps for one protecting Type, with a use-by date
 * of their own; days carried by the ordinary rule into the Carry-over
 * before that outlast its year, passing through with their date (ADR
 * 0088), with no protecting Type; or its second Tier's days.
 */
export interface CarryOverPart {
  /** The protecting Type, none for days carried by the ordinary rule. */
  protectorTypeId: string | null;
  /** The protecting Type's name, its reason: none for days carried by the ordinary rule. */
  protectorName: string | null;
  /**
   * The first day of the Leave year its days were left in: its
   * Carry-over's own year where not given.
   */
  carriedFrom?: string;
  /**
   * That Leave year's last day, where it's read from storage: the last day
   * its own Carry-over closed.
   */
  carriedTo?: string;
  /**
   * Whether it passed through from the Carry-over before, keeping its
   * use-by date, reason and reminded mark; otherwise newly Protected.
   */
  passing: boolean;
  /** The months it lasts from the anchor it was first protected at, or for good. */
  expiryMonths: number | null;
  /** The last day it may be used, or none where it's kept for good. */
  useBy: string | null;
  /**
   * Newly Protected only: the Working days the protecting Type's Standing
   * Time off covered in the closed year, Half days as halves, and of them
   * those counted inside leave in weeks or calendar days when it was made (ADR 0084);
   * or, in calendar days, every day it covered, and none counted apart.
   */
  covered?: number;
  coveredInWeeks?: number;
  /** The days kept. */
  days: number;
  /** When the Worker was reminded it's about to lapse, an ISO timestamp. */
  remindedAt: string | null;
  /**
   * Newly carried by the rule's second Tier (ADR 0088), with no protecting
   * Type: the days it kept, up to its cap, and its use-by date from the
   * anchor. Its first Tier's are the Carry-over's own `days`.
   */
  tier?: 2;
  /** Where it's read from storage and isn't a Tier's, its id. */
  partId?: string;
  /**
   * The calendar days an Administrator extended its use-by date by, in
   * all, where they did: `useBy` is with them.
   */
  extendedBy?: number;
}

/**
 * Whether `part` holds days carried by the ordinary rule for good: a second
 * Tier's, or those that passed through a cut-down Leave year. Used as a
 * first Tier's kept for good are, before the year's own.
 */
export const isKeptForGood = ({
  protectorTypeId,
  useBy,
}: Pick<CarryOverPart, "protectorTypeId" | "useBy">) =>
  protectorTypeId === null && useBy === null;

/** Whether `part` is newly carried by a second Tier, rather than Protected or passing through. */
export const isTierPart = (part: Pick<CarryOverPart, "tier">) =>
  part.tier !== undefined;

/** What names the Leave year a part of a Carry-over came from, and why. */
type PartSource = Pick<
  CarryOverPart,
  "protectorName" | "carriedFrom" | "carriedTo"
>;
/** What names the Leave year a Carry-over closed. */
type ClosedYear = Pick<CarryOver, "yearFirstDay" | "yearLastDay">;

/**
 * Where days carried come from, in lower case, always naming the Leave year
 * they were left in (ADR 0088): "carried from the year to 14 Jul 2027", or
 * from 1 January to 31 December, "carried from 2026"; or of Protected days,
 * by the Type `protectedBy`, "protected by Sickness, from 2026".
 */
export const carriedSourceText = (
  leftIn: LeaveYearBounds,
  protectedBy?: string | null,
) =>
  protectedBy == null
    ? `carried from ${carriedYearText(leftIn)}`
    : `protected by ${protectedBy}, from ${carriedYearText(leftIn)}`;

/** `carriedSourceText` of a part of `carryOver`. */
export const partSourceText = (part: PartSource, carryOver: ClosedYear) =>
  carriedSourceText(carriedYearOf(part, carryOver), part.protectorName);

/** `carriedSourceText` of the days `carryOver`'s own rule carried. */
export const ordinarySourceText = (carryOver: ClosedYear) =>
  partSourceText({ protectorName: null }, carryOver);

/**
 * The same in a sum, where a protecting Type isn't named: "carried from
 * 2026", "carried from 2026 and protected".
 */
export const sourceInSumText = (part: PartSource, carryOver: ClosedYear) =>
  `${carriedSourceText(carriedYearOf(part, carryOver))}${part.protectorName === null ? "" : " and protected"}`;

/** `carriedSourceText` as a label: "Protected by Sickness, from 2026", "Carried from 2026". */
export const carriedLabelOf = (
  ...of: Parameters<typeof carriedSourceText>
): string => {
  const text = carriedSourceText(...of);
  return sentenceCase(text);
};

/** `carriedLabelOf` a part of `carryOver`, or its own days' without one. */
export const partLabelOf = (
  carryOver: ClosedYear,
  part: PartSource = { protectorName: null },
) => carriedLabelOf(carriedYearOf(part, carryOver), part.protectorName);

/**
 * `carryOver` in `counts`' unit, each of its amounts converted from the unit
 * and Day count it was fixed in at the average working day on its anchor: as
 * it counts in a Balance in them.
 */
export function carryOverIn<T extends CarryOver>(
  carryOver: T,
  counts: AmountUnit,
  averageOn: AverageDayOn,
): T {
  const from = { unit: carryOver.unit ?? "days", dayCount: carryOver.dayCount };
  if (amountsAlike(from, counts)) return carryOver;
  const { unit } = counts;
  const average = averageOn(carryOver.anchor);
  const converted = (amount: number) => amountIn(amount, from, counts, average);
  const rest = { ...carryOver };
  delete rest.unit;
  delete rest.dayCount;
  return {
    ...rest,
    ...(unit !== "days" && { unit }),
    ...dayCountField(counts.dayCount),
    rule: {
      ...carryOver.rule,
      tiers: withCaps(carryOver.rule.tiers, ({ cap }) =>
        typeof cap === "number" ? converted(cap) : cap,
      ),
    },
    allowance: converted(carryOver.allowance),
    ...(carryOver.steps && {
      steps: {
        ...carryOver.steps,
        ownAllowance: converted(carryOver.steps.ownAllowance),
        list: carryOver.steps.list.map((step) => ({
          ...step,
          allowance: converted(step.allowance),
        })),
      },
    }),
    leftOver: converted(carryOver.leftOver),
    days: converted(carryOver.days),
    ...(carryOver.parts
      ? {
          parts: carryOver.parts.map((part) => ({
            ...part,
            ...(part.covered === undefined
              ? {}
              : {
                  covered: converted(part.covered),
                  coveredInWeeks: converted(part.coveredInWeeks ?? 0),
                }),
            days: converted(part.days),
          })),
        }
      : {}),
  } as T;
}

/**
 * How a Carry-over's amounts read, in the unit it's in: "3 days", or in
 * hours "7h 30m".
 */
export const amountsTextOf =
  ({ unit = "days" }: Pick<CarryOver, "unit">) =>
  (amount: number) =>
    amountText(amount, unit);

/** The days of Protected `parts`, in all. */
export const partsTotalOf = (parts: readonly Pick<CarryOverPart, "days">[]) =>
  parts.reduce((total, { days }) => total + days, 0);

/** A Carry-over's Protected days, in all. */
export const partsTotalOfCarryOver = ({ parts = [] }: CarryOver) =>
  partsTotalOf(parts);

/**
 * The carry sum: of `left`, what a Leave year ended with, the days that
 * carry over by `rule`. With something left, the lesser of it and the
 * caps of its Tiers together, all of it with no limit, nothing without a
 * cap; when over, the deficit in full where the rule carries one,
 * otherwise nothing, the deficit written off.
 */
export function carriedOf(left: number, rule: CarryOverRule): number {
  if (left < 0) return rule.deficitCarries ? left : 0;
  return Math.min(
    left,
    rule.tiers.reduce((total, { cap }) => total + capAmount(cap), 0),
  );
}

/**
 * The expiry date of days carried into the Leave year starting on
 * `anchor` for `expiryMonths`: the last day they may be used, the anchor
 * plus the months, less a day (anchor 1 January, 3 months: 31 March;
 * 15 June, 3 months: 14 September). Where the months land past a shorter
 * month's last day, they clamp to it first, then the day comes off
 * (31 January, 1 month: 27 February, or 28th in a leap year). None where
 * they never expire.
 */
export function expiryDateOf(
  anchor: string,
  expiryMonths: number | null,
): string | null {
  if (expiryMonths === null) return null;
  return addDays(addMonths(anchor, expiryMonths), -1);
}

/**
 * What became of a Carry-over's days, carried first: of them, those
 * Standing Time off uses (`used`) and those it doesn't (`unused`), its
 * `expiryDate` and whether `today` is past it, and the Lapse: the unused
 * days once expired, nothing before. All nothing for a deficit or
 * nothing carried, which has no expiry.
 */
export interface CarriedUse {
  expiryDate: string | null;
  used: number;
  unused: number;
  expired: boolean;
  /** The days lapsed, taken off the Entitlement: none until expired. */
  lapse: number;
}

/**
 * How many days before their expiry date carried days are about to lapse
 * (ADR 0074): when a Carry-over is reminded, and when its unused days want
 * an Administrator's look.
 */
export const reminderLead = 28;

/**
 * Whether `today` is within `reminderLead` days of `expiryDate`, up to and
 * including it.
 */
export const nearExpiry = (expiryDate: string, today: string) =>
  today <= expiryDate && today >= addDays(expiryDate, -reminderLead);

/**
 * Whether some of the days carried are unused on `today`, as `use` says,
 * and near their expiry date: about to lapse.
 */
export const unusedExpiring = (use: CarriedUse | undefined, today: string) =>
  use !== undefined &&
  use.unused > 0 &&
  use.expiryDate !== null &&
  nearExpiry(use.expiryDate, today);

/**
 * How Standing `days` use `carryOver` on `today` (ADR 0073), worked out
 * when read: carried days are used first, by every Standing day of its
 * Type from the anchor up to and including the expiry date (Requested
 * included), never more than were carried. `days` should be those of the
 * Leave year the Carry-over counts in.
 */
export function carriedUseOf(
  carryOver: CarryOver,
  days: readonly { typeId: string; date: string; amount: number }[],
  today: string,
): CarriedUse {
  if (carryOver.days <= 0) {
    return { expiryDate: null, used: 0, unused: 0, expired: false, lapse: 0 };
  }
  const expiryDate = ordinaryUseByOf(carryOver);
  const standing = days
    .filter(
      ({ typeId, date }) =>
        typeId === carryOver.typeId &&
        date >= carryOver.anchor &&
        (expiryDate === null || date <= expiryDate),
    )
    .reduce((total, { amount }) => total + amount, 0);
  const used = Math.min(carryOver.days, standing);
  const unused = carryOver.days - used;
  const expired = expiryDate !== null && today > expiryDate;
  return { expiryDate, used, unused, expired, lapse: expired ? unused : 0 };
}

/**
 * What a Leave year's end does to one Type's Balance: what's `left` on
 * its `lastDay`, below nothing when over, the days that carry over (below
 * nothing for a deficit carried), the days that lapse, whether a deficit
 * carries, and the last day carried days are usable to, if they expire.
 * `ended` once the year has, from its stored Carry-over; otherwise a
 * forecast, as the Policy stands today.
 */
export interface YearEnd {
  lastDay: string;
  ended: boolean;
  left: number;
  carried: number;
  lapse: number;
  deficitCarries: boolean;
  expiryDate: string | null;
  /**
   * The Protected days that carry over beside them (ADR 0085), where
   * there are any.
   */
  protected?: number;
  /**
   * The days carried by the ordinary rule into the year that outlast it,
   * which pass through beside them (ADR 0088), where there are any.
   */
  passing?: number;
  /**
   * Where the rule has two Tiers (ADR 0088) and something carries, what
   * each Tier carries of `carried`, the first first, and the last day its
   * days are usable to.
   */
  tiers?: TierAtEnd[];
  /**
   * Whether the year is a cut-down one (ADR 0106), so that all that's left
   * carries over, whatever the Policy says.
   */
  cutDown?: true;
}

/** What one Tier carries at a year's end, and the last day it's usable to. */
export interface TierAtEnd {
  tier: TierNumber;
  carried: number;
  expiryDate: string | null;
}

/**
 * What each of `rule`'s Tiers carries of `carried` into the year starting
 * on `anchor`, filled the longest-lasting first, each up to its cap: none
 * with one Tier or nothing carried. `ended` gives a stored Carry-over's
 * own, for the Tiers it holds.
 */
function tiersAtEnd(
  anchor: string,
  carried: number,
  rule: CarryOverRule,
  ended?: readonly TierAtEnd[],
): { tiers?: TierAtEnd[] } {
  if (!secondTierOf(rule) || carried <= 0) return {};
  if (ended) return { tiers: [...ended] };
  let remaining = carried;
  const tiers = fillingOrderOf(rule).map(({ tier, cap, expiryMonths }) => {
    const kept = Math.min(remaining, capAmount(cap));
    remaining -= kept;
    return {
      tier,
      carried: kept,
      expiryDate: expiryDateOf(anchor, expiryMonths),
    };
  });
  return { tiers: tiers.sort((a, b) => a.tier - b.tier) };
}

/**
 * The figures of a year's end, what `left` comes to by `rule`, with
 * `kept` Protected days and `passing` days carried passing through beside
 * those `carried`.
 */
function yearEndOf(
  lastDay: string,
  left: number,
  carried: number,
  rule: CarryOverRule,
  ended: boolean,
  kept = 0,
  passing = 0,
  {
    cutFrom,
    endedTiers,
  }: {
    cutFrom?: CutFrom | undefined;
    endedTiers?: readonly TierAtEnd[];
  } = {},
): YearEnd {
  return {
    lastDay,
    ended,
    left,
    carried,
    lapse: left > 0 ? left - carried - kept - passing : 0,
    deficitCarries: rule.deficitCarries,
    expiryDate:
      carried > 0
        ? tierUseByOf(addDays(lastDay, 1), rule.tiers[0].expiryMonths, cutFrom)
        : null,
    ...(kept > 0 ? { protected: kept } : {}),
    ...(passing > 0 ? { passing } : {}),
    ...tiersAtEnd(addDays(lastDay, 1), carried, rule, endedTiers),
  };
}

/**
 * What a Leave year's Protected days come to at its end: the days unused
 * of the parts that lapse by then (`lapsing`) and of those that outlast it
 * (`outlasting`), which pass through, and the days the rule's
 * protecting Types covered in it (`covered`), which its end would newly
 * protect. Of the days carried by the ordinary rule, those that outlast
 * it (`carried`, ADR 0088) pass through too; `lapsing` and `outlasting`
 * count those that are parts, passing through from an earlier year.
 */
export interface ProtectedAtEnd {
  lapsing: number;
  outlasting: number;
  covered: number;
  carried?: number;
}

/**
 * The forecast of the Leave year `bounds`' end, as the Policy stands: of
 * `left`, the Balance with Requested Leave counted as used, what would
 * carry over by the `rule` it ends by (`ruleEnding`, `carriedOf`) and what
 * would lapse. Given its Protected days (`protectedAtEnd`), those that
 * lapse by the end are left out, and those that outlast it carry over first, then those the
 * end would newly protect, then the ordinary rule's (ADR 0085).
 */
export function forecastOf(
  left: number,
  rule: CarryOverRule,
  { bounds, cutFrom }: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
  protectedAtEnd?: ProtectedAtEnd,
): YearEnd {
  const cutDown = cutFrom ? { cutDown: true as const } : {};
  if (!protectedAtEnd) {
    return {
      ...yearEndOf(bounds.end, left, carriedOf(left, rule), rule, false, 0, 0, {
        cutFrom,
      }),
      ...cutDown,
    };
  }
  // Parts that lapse by the end are gone; those that outlast it, and the
  // days carried that do, pass through first, then the newly Protected,
  // then the ordinary rule carries what's left.
  const atEnd = left - protectedAtEnd.lapsing;
  const passing = atEnd > 0 ? Math.min(protectedAtEnd.carried ?? 0, atEnd) : 0;
  const kept =
    atEnd > 0
      ? Math.min(
          protectedAtEnd.outlasting + protectedAtEnd.covered,
          atEnd - passing,
        )
      : 0;
  const carried = carriedOf(atEnd < 0 ? left : atEnd - kept - passing, rule);
  return {
    ...yearEndOf(bounds.end, left, carried, rule, false, kept, passing, {
      cutFrom,
    }),
    ...cutDown,
  };
}

/**
 * The year's end a stored Carry-over fixed: what it carried and what
 * lapsed, its Protected days and its days carried passing through apart.
 */
export const yearEndedOf = (carryOver: CarryOver): YearEnd => {
  const parts = carryOver.parts ?? [];
  const passing = partsTotalOf(
    parts.filter((part) => part.protectorTypeId === null && part.passing),
  );
  // A second Tier's days are carried by the rule, beside the first's.
  const second = parts.filter(isTierPart);
  const tiers = partsTotalOf(second);
  return yearEndOf(
    carryOver.yearLastDay,
    carryOver.leftOver,
    carryOver.days + tiers,
    carryOver.rule,
    true,
    partsTotalOfCarryOver(carryOver) - passing - tiers,
    passing,
    {
      cutFrom: carryOver.cutFrom,
      endedTiers: [
        {
          tier: 1,
          carried: Math.max(carryOver.days, 0),
          expiryDate: ordinaryUseByOf(carryOver),
        },
        ...second.map((part) => ({
          tier: 2 as const,
          carried: part.days,
          expiryDate: part.useBy,
        })),
      ],
    },
  );
};

/**
 * Whether a Worker leaving on `leavingDate`, if any, is still employed the
 * day after the Leave year `bounds` ends: only then does its end make a
 * Carry-over (ADR 0073).
 */
export const employedPast = (
  leavingDate: string | null | undefined,
  { end }: LeaveYearBounds,
) => leavingDate == null || leavingDate > end;

/**
 * Whether the end of the Leave year `bounds` makes a Carry-over of the Type
 * with `typeId` for a Worker with these dates (ADR 0073): they're employed
 * the day after it, and on a day in it or with one of `adjustments` made
 * for it.
 */
export const makesCarryOver = (
  { startDate, leavingDate }: { startDate: string; leavingDate: string | null },
  typeId: string,
  bounds: LeaveYearBounds,
  adjustments: readonly { typeId: string; leaveYearStart: string }[],
) =>
  startDate <= addDays(bounds.end, 1) &&
  employedPast(leavingDate, bounds) &&
  // Before they started, it holds nothing to carry but an Adjustment, and
  // closed, would cut down the next Leave year were its start to move.
  (startDate <= bounds.end ||
    adjustments.some(
      (adjustment) =>
        adjustment.typeId === typeId &&
        adjustment.leaveYearStart >= bounds.start &&
        adjustment.leaveYearStart <= bounds.end,
    ));

/**
 * The first day of the Leave year `bounds`' last three months, when its
 * Balances forecast its end: three months before the next year's first
 * day, clamped to a shorter month's last day.
 */
export function forecastsFrom(bounds: LeaveYearBounds): string {
  return addMonths(addDays(bounds.end, 1), -3);
}
