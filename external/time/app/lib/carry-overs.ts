/**
 * Carry-overs (ADR 0073): what a Worker's Leave year carries into the next
 * when it ends, fixed by the rule and Allowance of their Effective Policy
 * the day it's made. Pure and client-safe; today is always an argument.
 */
import { formatDate } from "@poc/ui/lib/date";

import { type DayCount, dayCountField } from "./day-counts.ts";
import { addDays, addMonths, isoFrom, partsOf } from "./days.ts";
import type {
  CutFrom,
  LeaveYearBounds,
  LeaveYearEnding,
} from "./leave-year.ts";
import { carriedYearOf, carriedYearText } from "./leave-year-names.ts";
import type { NthLeaveYear } from "./leave-year-setting.ts";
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
  type FirstYearByMonth,
  type LeaveYearUnit,
  fillingOrderOf,
  secondTierOf,
  sentenceCase,
  type TierNumber,
  unlimited,
  type WaitingPeriod,
  withCaps,
} from "./policies.ts";
import type { CountedAddition } from "./yearly-additions.ts";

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

export interface CarryOver {
  id: string;
  /**
   * Whether it's only what the Leave year still running is expected to carry
   * (ADR 0125): never stored, and never beside the one its end fixes.
   */
  expected?: true;
  typeId: string;
  yearFirstDay: string;
  yearLastDay: string;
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
  dayCount?: DayCount;
  rule: CarryOverRule;
  allowance: number;
  /**
   * The Steps its year closed by (ADR 0105), which a corrected date picks
   * its Allowance from again: none where its Type had none, or it was made
   * before they were stored.
   */
  steps?: ClosedSteps;
  /**
   * The Yearly additions that joined its year's Allowance (ADR 0124), whatever
   * becomes of them since: none where none did, or it was made before they were
   * stored.
   */
  yearlyAdditions?: readonly CountedAddition[];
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
   * Whether what its year earned could be taken only from the next Leave year
   * (ADR 0125): none where it could be as it was earned, or it was made before
   * that was stored.
   */
  takenNextYear?: true;
  wholeFirstYear?: true;
  /** What its year gave a joiner for each full month: none where it didn't, or it was made before that was stored. */
  firstYearByMonth?: FirstYearByMonth;
  /**
   * From which Leave year its Policy gave leavers the whole of their last, by
   * which a Leaving date entered since goes: none where it didn't, or it was
   * made before that was stored.
   */
  wholeLastYearFrom?: NthLeaveYear;
  scalesUp?: true;
  /**
   * The Floating Holidays its year's Entitlement gained beside the
   * Allowance (ADR 0078), where its Type's Holidays were Floating when it
   * was made: none where they were Fixed, or it was made before they could
   * float.
   */
  floatingHolidays?: number;
  leftOver: number;
  days: number;
  /**
   * Its first Tier's use-by date as it was stored, before any extension, only
   * where that isn't `expiryDateOf` its anchor alone (ADR 0104).
   */
  useBy?: string;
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
  extensions?: readonly CarryOverExtension[];
}

export interface ClosedSteps extends Steps {
  ownAllowance: number;
}

/**
 * An Administrator's extension of a part of a Carry-over's use-by date
 * (ADR 0088): of a Tier's part, or another part by its id, by signed
 * calendar days, with a reason the Worker reads.
 */
export interface CarryOverExtension {
  id: string;
  tier: TierNumber | null;
  partId: string | null;
  extensionDays: number;
  reason: string;
  madeAt: string;
  madeBy: { name: string };
}

/**
 * The use-by date of days that a Leave year's end carries for `expiryMonths`,
 * as its Protected days are: for whole years, the last day of the Leave year
 * that many on (ADR 0104).
 */
export const useByAfter = (
  { bounds, shortFebruary }: LeaveYearEnding,
  expiryMonths: number | null,
) => expiryDateOf(addDays(bounds.end, 1), expiryMonths, shortFebruary);

/** `useByAfter` of a Tier's days, which a cut-down year's rule carries to the end of the next (ADR 0106). */
export const tierUseByAfter = (
  leaveYear: LeaveYearEnding,
  expiryMonths: number | null,
) => leaveYear.cutFrom?.leftUsableTo ?? useByAfter(leaveYear, expiryMonths);

/** A Carry-over's first Tier's `useBy`, as a field: none where it's `expiryDateOf` its anchor alone. */
export const useByField = (
  useBy: string | null,
  anchor: string,
  expiryMonths: number | null,
): Pick<CarryOver, "useBy"> =>
  useBy === null || useBy === expiryDateOf(anchor, expiryMonths)
    ? {}
    : { useBy };

type FirstTier = Pick<CarryOver, "anchor" | "rule" | "useBy" | "cutFrom">;

/** The use-by date a Carry-over's first Tier was stored with, before any extension. */
const firstUseByOf = ({ anchor, rule, useBy, cutFrom }: FirstTier) =>
  useBy ??
  cutFrom?.leftUsableTo ??
  expiryDateOf(anchor, rule.tiers[0].expiryMonths);

export function ordinaryUseByOf(
  carryOver: FirstTier & Pick<CarryOver, "extendedBy">,
): string | null {
  const useBy = firstUseByOf(carryOver);
  return useBy === null ? null : addDays(useBy, carryOver.extendedBy ?? 0);
}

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
  protectorTypeId: string | null;
  protectorName: string | null;
  carriedFrom?: string;
  carriedTo?: string;
  passing: boolean;
  expiryMonths: number | null;
  useBy: string | null;
  /**
   * Newly Protected only: the Working days the protecting Type's Standing
   * Time off covered in the closed year, Half days as halves, and of them
   * those counted inside leave in weeks or calendar days when it was made (ADR 0084);
   * or, in calendar days, every day it covered, and none counted apart.
   */
  covered?: number;
  coveredInWeeks?: number;
  days: number;
  remindedAt: string | null;
  /**
   * Newly carried by the rule's second Tier (ADR 0088), with no protecting
   * Type: the days it kept, up to its cap, and its use-by date from the
   * anchor. Its first Tier's are the Carry-over's own `days`.
   */
  tier?: 2;
  partId?: string;
  extendedBy?: number;
}

/** A part's use-by date before an Administrator's extensions (`withExtensions`). */
export const useByBeforeExtension = ({
  useBy,
  extendedBy = 0,
}: Pick<CarryOverPart, "useBy" | "extendedBy">) =>
  useBy === null ? null : addDays(useBy, -extendedBy);

/** The use-by date an Administrator extended `part` to, where they did. */
export const extendedToOf = (
  part: Pick<CarryOverPart, "useBy" | "extendedBy"> | undefined,
): { extendedTo?: string } =>
  part?.extendedBy && part.useBy !== null ? { extendedTo: part.useBy } : {};

export const isKeptForGood = ({
  protectorTypeId,
  useBy,
}: Pick<CarryOverPart, "protectorTypeId" | "useBy">) =>
  protectorTypeId === null && useBy === null;

export const isTierPart = (part: Pick<CarryOverPart, "tier">) =>
  part.tier !== undefined;

type PartSource = Pick<
  CarryOverPart,
  "protectorName" | "carriedFrom" | "carriedTo"
>;
type ClosedYear = Pick<CarryOver, "yearFirstDay" | "yearLastDay" | "expected">;

/**
 * Where days carried come from, in lower case, always naming the Leave year
 * they were left in (ADR 0088): "carried from the year to 14 Jul 2027", or
 * from 1 January to 31 December, "carried from 2026"; or of Protected days,
 * by the Type `protectedBy`, "protected by Sickness, from 2026". Those only
 * `expected` to be (ADR 0125), "expected to be carried from 2027".
 */
export const carriedSourceText = (
  leftIn: LeaveYearBounds,
  protectedBy?: string | null,
  expected = false,
) =>
  `${expected ? "expected to be " : ""}${
    protectedBy == null ? "carried" : `protected by ${protectedBy},`
  } from ${carriedYearText(leftIn)}`;

/** `carriedSourceText` of a part of `carryOver`. */
export const partSourceText = (part: PartSource, carryOver: ClosedYear) =>
  carriedSourceText(
    carriedYearOf(part, carryOver),
    part.protectorName,
    carryOver.expected,
  );

/** `carriedSourceText` of the days `carryOver`'s own rule carried. */
export const ordinarySourceText = (carryOver: ClosedYear) =>
  partSourceText({ protectorName: null }, carryOver);

/**
 * The same in a sum, where a protecting Type isn't named: "carried from
 * 2026", "carried from 2026 and protected".
 */
export const sourceInSumText = (part: PartSource, carryOver: ClosedYear) =>
  `${partSourceText({ ...part, protectorName: null }, carryOver)}${part.protectorName === null ? "" : " and protected"}`;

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
) =>
  carriedLabelOf(
    carriedYearOf(part, carryOver),
    part.protectorName,
    carryOver.expected,
  );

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
    ...(carryOver.firstYearByMonth && {
      firstYearByMonth: {
        amount: converted(carryOver.firstYearByMonth.amount),
        most: converted(carryOver.firstYearByMonth.most),
      },
    }),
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
    ...(carryOver.yearlyAdditions && {
      yearlyAdditions: carryOver.yearlyAdditions.map((addition) => ({
        ...addition,
        days: converted(addition.days),
      })),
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

/** What each protecting Type newly Protected in a Carry-over's own Leave year, as `covered`: what it kept, which may be fewer than it covered. */
export const newlyProtectedBy = ({ parts = [] }: Pick<CarryOver, "parts">) =>
  parts.flatMap((part) =>
    part.protectorTypeId !== null && !part.passing
      ? [
          {
            typeId: part.protectorTypeId,
            expiryMonths: part.expiryMonths,
            covered: part.days,
            ...extendedToOf(part),
          },
        ]
      : [],
  );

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
 * (31 January, 1 month: 27 February, or 28th in a leap year). Where the
 * anchor is 28 February only because that year has no 29th
 * (`shortFebruary`), whole years land on February's last day (ADR 0104).
 * None where they never expire.
 */
export function expiryDateOf(
  anchor: string,
  expiryMonths: number | null,
  shortFebruary = false,
): string | null {
  if (expiryMonths === null) return null;
  if (shortFebruary && expiryMonths % 12 === 0) {
    const march = isoFrom(partsOf(anchor).year + expiryMonths / 12, 3, 1);
    return addDays(march, -2);
  }
  return addDays(addMonths(anchor, expiryMonths), -1);
}

/**
 * What became of a Carry-over's days, carried first: of them, those
 * Standing Time off uses (`used`) and those it doesn't (`unused`), its
 * `expiryDate` and whether they've expired, as `today` is past it and the
 * Worker hadn't left by it, and the Lapse: the unused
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
  /**
   * Of the `unused`, those the Leave year's end keeps as Protected days, or as
   * things stand would, so that they never lapse (ADR 0125): none where it
   * keeps none.
   */
  protected?: number;
  /**
   * Where they're kept before their expiry date, as they outlast that Leave
   * year: its last day, after which they're Protected, and whether it's `past`.
   */
  protectedAfter?: { day: string; past: boolean };
  /** As {@link keptOnLeaving} has it: where it's there, they never lapse. */
  keptOnLeaving?: string;
}

/**
 * The Leaving date, where days with this `expiryDate` never lapse because of
 * it (ADR 0073): the Worker leaves by then, and has what's left as they do.
 * The one rule of it, which goes with whatever says when days lapse.
 */
export const keptOnLeaving = (
  expiryDate: string | null,
  leavingDate: string | null | undefined,
): { keptOnLeaving?: string } =>
  expiryDate !== null && leavingDate != null && expiryDate >= leavingDate
    ? { keptOnLeaving: leavingDate }
    : {};

/** That days {@link keptOnLeaving} never lapse, before they'd have or after. */
export const wontLapseText = (leavingDate: string) =>
  `won’t lapse, as the Leaving date is ${formatDate(leavingDate)}`;

/** Of the days `use` leaves unused, those that lapse on their expiry date, or did. */
export const toLapse = (
  use: Pick<CarriedUse, "unused" | "protected" | "keptOnLeaving">,
) => (use.keptOnLeaving ? 0 : use.unused - (use.protected ?? 0));

/**
 * When the Leave year's end keeps those of `use` that are `protected`: after
 * its last day, which is their expiry date unless they outlast it, and whether
 * that's past.
 */
export const protectedWhen = ({
  expired,
  expiryDate,
  protectedAfter,
}: Pick<CarriedUse, "expired" | "expiryDate" | "protectedAfter">) => ({
  after: protectedAfter?.day ?? expiryDate!,
  past: expired || protectedAfter?.past === true,
});

/** Whether all that `use` leaves unused is kept so, of a Worker who doesn't leave first. */
export const allProtected = (use: CarriedUse) =>
  use.protected !== undefined &&
  use.protected > 0 &&
  !use.keptOnLeaving &&
  toLapse(use) === 0;

/**
 * What became by `today` of days carried that may be used to `expiryDate`,
 * `used` of them and `unused`, of a Worker leaving on `leavingDate`, if any.
 */
export function carriedUse(
  {
    expiryDate,
    used,
    unused,
  }: Pick<CarriedUse, "expiryDate" | "used" | "unused">,
  today: string,
  leavingDate: string | null | undefined,
): CarriedUse {
  const kept = keptOnLeaving(expiryDate, leavingDate);
  const expired =
    expiryDate !== null && !kept.keptOnLeaving && today > expiryDate;
  return {
    expiryDate,
    used,
    unused,
    expired,
    lapse: expired ? unused : 0,
    ...kept,
  };
}

/**
 * What becomes of the days `use` leaves unused at its expiry date, or became
 * of them once expired, in `daysText`: those that lapse, `unless` something,
 * and those the Leave year's end keeps as Protected days (ADR 0125): "15 days
 * will lapse unless taken by then, and 5 days will be protected", or "will be
 * protected after 31 Mar 2029" where that's before their expiry date.
 */
export function unusedEndsText(
  use: CarriedUse,
  daysText: (amount: number) => string,
  unless = "",
) {
  const { expired, protected: kept = 0, protectedAfter } = use;
  const lapsing = toLapse(use);
  const { past } = protectedWhen(use);
  return [
    ...(lapsing > 0
      ? [`${daysText(lapsing)} ${expired ? "lapsed" : `will lapse${unless}`}`]
      : []),
    ...(kept > 0
      ? [
          `${daysText(kept)} ${past ? (kept === 1 ? "was" : "were") : "will be"} protected${protectedAfter ? ` after ${formatDate(protectedAfter.day)}` : ""}`,
        ]
      : []),
  ].join(", and ");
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
 * and near their expiry date: about to lapse, but for those kept as Protected
 * days.
 */
export const unusedExpiring = (use: CarriedUse | undefined, today: string) =>
  use !== undefined &&
  toLapse(use) > 0 &&
  use.expiryDate !== null &&
  nearExpiry(use.expiryDate, today);

/**
 * How Standing `days` use `carryOver` on `today` (ADR 0073), worked out
 * when read: carried days are used first, by every Standing day of its
 * Type from the anchor up to and including the expiry date (Requested
 * included), never more than were carried. `days` should be those of the
 * Leave year the Carry-over counts in, and `leavingDate` the Worker's, if any.
 */
export function carriedUseOf(
  carryOver: CarryOver,
  days: readonly { typeId: string; date: string; amount: number }[],
  today: string,
  leavingDate: string | null | undefined,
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
  return carriedUse(
    { expiryDate, used, unused: carryOver.days - used },
    today,
    leavingDate,
  );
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
  /** Where those of `expiryDate` never lapse, as {@link keptOnLeaving} has it. */
  keptOnLeaving?: string;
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
  keptOnLeaving?: string;
}

/**
 * What each of `rule`'s Tiers carries of `carried` into the next year, its
 * use-by date as `useByOf` has it, filled the longest-lasting first, each up to its cap: none
 * with one Tier or nothing carried. `ended` gives a stored Carry-over's
 * own, for the Tiers it holds.
 */
function tiersAtEnd(
  useByOf: (expiryMonths: number | null) => string | null,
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
      expiryDate: useByOf(expiryMonths),
    };
  });
  return { tiers: tiers.sort((a, b) => a.tier - b.tier) };
}

/**
 * The figures of a year's end, what `left` comes to by `rule`, with
 * `kept` Protected days and `passing` days carried passing through beside
 * those `carried`, each Tier's to use by what `useByOf` its months says.
 */
function yearEndOf(
  lastDay: string,
  left: number,
  carried: number,
  rule: CarryOverRule,
  ended: boolean,
  {
    kept = 0,
    passing = 0,
    useByOf,
    endedTiers,
  }: {
    kept?: number;
    passing?: number;
    useByOf: (expiryMonths: number | null) => string | null;
    endedTiers?: readonly TierAtEnd[];
  },
): YearEnd {
  return {
    lastDay,
    ended,
    left,
    carried,
    lapse: left > 0 ? left - carried - kept - passing : 0,
    deficitCarries: rule.deficitCarries,
    expiryDate: carried > 0 ? useByOf(rule.tiers[0].expiryMonths) : null,
    ...(kept > 0 ? { protected: kept } : {}),
    ...(passing > 0 ? { passing } : {}),
    ...tiersAtEnd(useByOf, carried, rule, endedTiers),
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
  leaveYear: LeaveYearEnding,
  protectedAtEnd?: ProtectedAtEnd,
): YearEnd {
  const { bounds, cutFrom } = leaveYear;
  const useByOf = (expiryMonths: number | null) =>
    tierUseByAfter(leaveYear, expiryMonths);
  const cutDown = cutFrom ? { cutDown: true as const } : {};
  if (!protectedAtEnd) {
    return {
      ...yearEndOf(bounds.end, left, carriedOf(left, rule), rule, false, {
        useByOf,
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
    ...yearEndOf(bounds.end, left, carried, rule, false, {
      kept,
      passing,
      useByOf,
    }),
    ...cutDown,
  };
}

/**
 * The forecast of the end of a Leave year whose leave is taken from the next
 * (ADR 0125): `left` as in `forecastOf`, days carried that lapse by the end
 * among it, and what its end would fill a Carry-over with (`filled`), its caps
 * pro-rated, just as the daily job then does.
 */
export const forecastFilledOf = (
  left: number,
  filled: Pick<CarryOver, "days"> & {
    parts: readonly CarryOverPart[];
    proRated: CarryOverRule;
  },
  leaveYear: LeaveYearEnding,
): YearEnd => {
  const daysOf = (of: (part: CarryOverPart) => boolean) =>
    partsTotalOf(filled.parts.filter(of));
  return {
    ...yearEndOf(
      leaveYear.bounds.end,
      left,
      filled.days + daysOf(isTierPart),
      filled.proRated,
      false,
      {
        kept: daysOf(({ protectorTypeId }) => protectorTypeId !== null),
        passing: daysOf(
          (part) => part.protectorTypeId === null && part.passing,
        ),
        useByOf: (expiryMonths) => tierUseByAfter(leaveYear, expiryMonths),
      },
    ),
    ...(leaveYear.cutFrom && { cutDown: true as const }),
  };
};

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
    {
      kept: partsTotalOfCarryOver(carryOver) - passing - tiers,
      passing,
      useByOf: () => firstUseByOf(carryOver),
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
 * `yearEnd`, saying which of the days it carries never lapse, of a Worker
 * leaving on `leavingDate`, if any (`keptOnLeaving`).
 */
export const yearEndLeaving = (
  yearEnd: YearEnd,
  leavingDate: string | null | undefined,
): YearEnd => ({
  ...yearEnd,
  ...keptOnLeaving(yearEnd.expiryDate, leavingDate),
  ...(yearEnd.tiers && {
    tiers: yearEnd.tiers.map((tier) => ({
      ...tier,
      ...keptOnLeaving(tier.expiryDate, leavingDate),
    })),
  }),
});

/**
 * Whether a Worker leaving on `leavingDate`, if any, is still employed the
 * day after the Leave year `bounds` ends: only then does its end make a
 * Carry-over (ADR 0073).
 */
export const employedPast = (
  leavingDate: string | null | undefined,
  { end }: Pick<LeaveYearBounds, "end">,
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
