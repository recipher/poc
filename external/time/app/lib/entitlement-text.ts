/**
 * An Entitlement in words (ADR 0069): its sum, and how it's made up, the
 * same to the Worker, their Approver and an Administrator. Worked out by
 * `entitlementOf`. Pure and client-safe.
 */
import {
  type Adjustment,
  type Entitlement,
  proRatedDaysOf,
  type ProRating,
} from "./balances.ts";
import {
  amountsTextOf,
  type CarriedUse,
  type CarryOver,
  type CarryOverPart,
  expiryDateOf,
  isKeptForGood,
  ordinarySourceText,
  ownDaysLastTo,
  partSourceText,
  partsTotalOfCarryOver,
  sourceInSumText,
} from "./carry-overs.ts";
import { addDays, shortDayText } from "./days.ts";
import type { WorkerLeaveYear } from "./leave-year.ts";
import {
  amountText,
  capAmount,
  daysText,
  type DayUnit,
  hoursText,
  shownDays,
} from "./policies.ts";

/** Signed days as a sum shows them: "+3", "−2" (a real minus sign). */
export const signedText = (days: number, unit: DayUnit = "days") =>
  unit === "hours"
    ? `${days < 0 ? "−" : "+"}${hoursText(Math.abs(days))}`
    : days < 0
      ? `−${shownDays(-days)}`
      : `+${shownDays(days)}`;

/**
 * An Entitlement's sum, where it isn't simply the Allowance: the
 * Allowance, what pro-rating brings it to, the days carried over into it
 * and any of them lapsed, then each Adjustment, signed: "30 → 27.5
 * pro-rated +3", "28 +3 carried from 2026 −2 lapsed". Nothing when it's the
 * Allowance alone.
 */
export function sumText(
  entitlement: Entitlement,
  unit: DayUnit = "days",
): string | undefined {
  const figure = (amount: number) =>
    unit === "hours" ? hoursText(amount) : String(shownDays(amount));
  const signed = (amount: number) => signedText(amount, unit);
  const {
    allowance,
    proRated,
    paused,
    floatingHolidays = 0,
    adjustments = [],
    carryOvers = [],
    lapse = 0,
  } = entitlement;
  const carried = carryOvers.filter(({ days }) => days !== 0);
  const kept = carryOvers.flatMap((carryOver) =>
    (carryOver.parts ?? []).flatMap((part) =>
      part.days > 0
        ? [{ days: part.days, from: sourceInSumText(part, carryOver) }]
        : [],
    ),
  );
  if (
    !proRated &&
    !paused &&
    floatingHolidays === 0 &&
    adjustments.length === 0 &&
    carried.length === 0 &&
    kept.length === 0
  ) {
    return undefined;
  }
  const parts = [figure(allowance)];
  if (proRated) {
    parts.push(`→ ${figure(proRatedDaysOf(entitlement))} pro-rated`);
  }
  if (paused) {
    parts.push(`${signed(-(paused.cut - (paused.roundedUp ?? 0)))} paused`);
  }
  if (floatingHolidays > 0) {
    parts.push(`${signed(floatingHolidays)} Holidays`);
  }
  parts.push(
    ...carried.map(
      (carryOver) =>
        `${signed(carryOver.days)} ${ordinarySourceText(carryOver)}`,
    ),
    ...kept.map(({ days, from }) => `${signed(days)} ${from}`),
  );
  if (lapse > 0) parts.push(`${signed(-lapse)} lapsed`);
  parts.push(...adjustments.map(({ days }) => signed(days)));
  return parts.join(" ");
}

/** When an Adjustment was made, as its sentence says it: "2 Mar 2026". */
const madeAtText = (madeAt: string) => shortDayText(madeAt.slice(0, 10));

/** One Adjustment in a sentence: who added or took away what, when and why. */
const adjustmentText = (adjustment: Adjustment) =>
  `${adjustment.madeBy.name} ${adjustment.days < 0 ? "took away" : "added"} ${amountText(Math.abs(adjustment.days), adjustment.unit ?? "days")} on ${madeAtText(adjustment.madeAt)}: “${adjustment.reason}”.`;

/**
 * Whether the day an Entitlement's pro-rating runs from is the one after a
 * Waiting period in which nothing is earned, not the Start date.
 */
export const runsFromWait = ({ proRated, waitingPeriod }: Entitlement) =>
  waitingPeriod?.variant === "nothingUntilEnd" &&
  proRated?.from === waitingPeriod.yoursFrom;

/**
 * How `entitlement` of the Type `typeName` is made up, in sentences: the
 * Allowance a Leave year, where the Start date or the Leaving date
 * pro-rates it what it comes to and why, or a Waiting period that a
 * Leaving date cuts short gives none of it, how many Floating Holidays it
 * has, and each Adjustment with its days, reason, who and when, in the
 * Leave year `leaveYear`, or a whole one where not given.
 * Worded alike for the Worker and their Approver.
 */
export function madeUpText(
  typeName: string,
  entitlement: Entitlement,
  unit: DayUnit = "days",
  leaveYear?: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
) {
  const {
    allowance,
    proRated,
    paused,
    floatingHolidays,
    adjustments = [],
    carryOvers = [],
    uses,
    partUses,
  } = entitlement;
  const days = proRatedDaysOf(entitlement);
  const sentences = [
    allowance === 0
      ? `The Policy gives no ${typeName} a Leave year.`
      : `The Policy gives ${amountText(allowance, unit)} of ${typeName} a Leave year.`,
  ];
  const { waitingPeriod } = entitlement;
  if (waitingPeriod?.cutShortBy && allowance > 0) {
    sentences.push(
      `The Leaving date, ${shortDayText(waitingPeriod.cutShortBy)}, comes before the Waiting period is over on ${shortDayText(addDays(waitingPeriod.yoursFrom, -1))}, so none of it became theirs.`,
    );
  } else if (proRated && allowance > 0) {
    sentences.push(
      proRatedText(proRated, days, unit, runsFromWait(entitlement)),
    );
  }
  if (paused) sentences.push(pausedText(paused, unit, days));
  if (floatingHolidays !== undefined) {
    sentences.push(floatingText(floatingHolidays, cutWhileEmployed(proRated)));
  }
  carryOvers.forEach((carryOver, index) => {
    sentences.push(...carriedText(carryOver, uses?.[index]));
    (carryOver.parts ?? []).forEach((part, partIndex) =>
      sentences.push(
        ...protectedText(
          carryOver,
          part,
          partUses?.[index]?.[partIndex],
          leaveYear
            ? ownDaysLastTo(leaveYear.bounds, leaveYear.cutFrom)
            : expiryDateOf(carryOver.anchor, 12)!,
        ),
      ),
    );
  });
  sentences.push(...adjustments.map(adjustmentText));
  return sentences;
}

/**
 * The days Accrual was paused in a sentence: how many, by which Types'
 * Time off, from when to when, and what they took off the year; in a
 * closed year, what that's rounded up to from what the Allowance came to
 * (`proRated`).
 */
export function pausedText(
  { runs, days, cut, roundedUp }: NonNullable<Entitlement["paused"]>,
  unit: DayUnit = "days",
  proRated = 0,
) {
  const each = runs.map(
    ({ from, to, typeName }) =>
      `${typeName} from ${shortDayText(from)} to ${shortDayText(to)}`,
  );
  const listed =
    each.length === 1
      ? each[0]!
      : `${each.slice(0, -1).join(", ")} and ${each.at(-1)!}`;
  if (roundedUp === undefined) {
    return `Accrual pauses on ${daysText(days)}, while on ${listed}, so it earns ${amountText(cut, unit)} less.`;
  }
  const rounded = roundedUp > 1e-9;
  const figure = proRated - cut + roundedUp;
  return `Accrual paused on ${daysText(days)}, while on ${listed}, so it earns ${amountText(cut, unit)} less${rounded ? `, rounded up to ${unit === "hours" ? hoursText(figure) : shownDays(figure)}` : ""}.`;
}

/**
 * Whether the Start date or the Leaving date cut a Leave year short, by how
 * it's `proRated`: not where it's only cut down to start later (ADR 0106).
 */
export const cutWhileEmployed = (proRated: ProRating | undefined) =>
  proRated !== undefined &&
  ((proRated.from !== undefined && !proRated.cutDown) ||
    proRated.to !== undefined);

/**
 * An Entitlement's Floating Holidays in a sentence: how many Holidays fall
 * on a Working day in the Leave year, while employed where the Start date
 * or the Leaving date cuts it short.
 */
export function floatingText(count: number, cut: boolean) {
  const when = `${cut ? "while employed " : ""}this Leave year`;
  if (count === 0) {
    return `Holidays float, but none falls on a Working day ${when}.`;
  }
  return `Holidays float: ${count} ${count === 1 ? "falls" : "fall"} on a Working day ${when}, adding ${daysText(count)}.`;
}

/**
 * A Carry-over in sentences: what carried over, from which Leave year and
 * why that many, and, given how Time off uses it, that carried days are
 * used first and until when, and what will lapse or did. A deficit says
 * what it took off; nothing carried says nothing.
 */
function carriedText(carryOver: CarryOver, use: CarriedUse | undefined) {
  const { days, leftOver, rule, yearLastDay } = carryOver;
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  const from = `the Leave year to ${shortDayText(yearLastDay)}`;
  if (days < 0) {
    return [
      `${daysText(-days)} taken off: ${from} ended ${daysText(-days)} over, and ${carryOver.cutFrom ? "a Leave year cut down carries it over" : "the Policy carries a deficit over"}.`,
    ];
  }
  if (days === 0) return [];
  // What was left beside the Protected days, which are filled first.
  const kept = partsTotalOfCarryOver(carryOver);
  const rest = leftOver - kept;
  const beside = kept > 0 ? " beside the Protected days" : "";
  const why =
    rest > days
      ? `${daysText(rest)} ${rest === 1 ? "was" : "were"} left${beside}, and the Policy carried over up to ${daysText(capAmount(rule.tiers[0].cap))}.`
      : `all that was left${beside}.`;
  const sentences = [`${daysText(days)} carried over from ${from}: ${why}`];
  if (!use) return sentences;
  const { expiryDate, used, unused, expired } = use;
  if (expiryDate === null) {
    sentences.push("Carried-over days are used first, and never expire.");
  } else if (expired) {
    sentences.push(
      unused > 0
        ? `They could be used until ${shortDayText(expiryDate)}. ${used === 0 ? "None" : daysText(used)} ${used === 1 ? "was" : "were"} used by then, so ${daysText(unused)} lapsed.`
        : `They could be used until ${shortDayText(expiryDate)}, and all were.`,
    );
  } else {
    const first = `Carried-over days are used first, until ${shortDayText(expiryDate)}.`;
    sentences.push(
      unused === 0
        ? `${first} Time off up to then uses them all, so none will lapse.`
        : used === 0
          ? `${first} No Time off up to then uses them, so ${daysText(unused)} will lapse unless taken by then.`
          : `${first} Time off up to then uses ${daysText(used)} of them, so ${daysText(unused)} will lapse unless more is taken by then.`,
    );
  }
  return sentences;
}

/**
 * A part of a Carry-over's Protected days in sentences (ADR 0085): what
 * was kept, for which protecting Type and from which Leave year, and,
 * given how Time off uses it, when it's used and until when, and what
 * will lapse or did, in a Leave year whose own days last to `ownLastTo`.
 * A part that kept nothing says nothing.
 */
function protectedText(
  carryOver: CarryOver,
  part: CarryOverPart,
  use: CarriedUse | undefined,
  ownLastTo: string,
) {
  const { yearLastDay } = carryOver;
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  if (part.days <= 0) return [];
  const from = `the Leave year to ${shortDayText(yearLastDay)}`;
  const sentences = [
    part.passing
      ? `${daysText(part.days)} ${partSourceText(part, carryOver)}, passed through ${from}.`
      : `${daysText(part.days)} protected by ${part.protectorName} from ${from}.`,
  ];
  if (!use) return sentences;
  const { expiryDate, used, unused, expired } = use;
  if (expiryDate === null) {
    sentences.push(
      isKeptForGood(part)
        ? "Carried-over days are used first, and never expire."
        : "They’re used after this year’s own, and never expire: what’s left of them carries over.",
    );
  } else if (expired) {
    sentences.push(
      unused > 0
        ? `They could be used until ${shortDayText(expiryDate)}. ${used === 0 ? "None" : daysText(used)} ${used === 1 ? "was" : "were"} used by then, so ${daysText(unused)} lapsed.`
        : `They could be used until ${shortDayText(expiryDate)}, and all were.`,
    );
  } else if (expiryDate > ownLastTo) {
    sentences.push(
      `They’re used after this year’s own, and what’s left of them carries over, to use by ${shortDayText(expiryDate)}.`,
    );
  } else {
    const first = `They’re used before this year’s own, until ${shortDayText(expiryDate)}`;
    sentences.push(
      unused === 0
        ? `${first}, and Time off up to then uses them all.`
        : `${first}: ${daysText(unused)} will lapse unless taken by then.`,
    );
  }
  return sentences;
}

/**
 * What a cut-down Leave year counts from (ADR 0106), as its shares say it,
 * before the day itself.
 */
export const lastEndedText = "the day after the last Leave year that had ended";

/**
 * Why a Leave year's first day, `start`, isn't its Policy's, for one cut
 * down, to the Worker or `forApprover`. What moved it isn't kept, a changed
 * Policy or another Country or Account, so it says only what's true of all.
 */
export const cutDownYearText = (start: string, forApprover: boolean) =>
  `When the start of ${forApprover ? "their" : "your"} Leave year moved, this Leave year was cut down to start the day after the last one that had ended, ${shortDayText(start)}. That leaves part of the Allowance.`;

/**
 * Why pro-rating brought an Allowance to `days`, in a sentence: by
 * Working pattern, each period's ratio from its date, or by the Start date
 * (or, `waited`, the end of a first-variant Waiting period, or in a
 * cut-down year the last one's) and Leaving date alone.
 */
export function proRatedText(
  { from, to, cutDown, days: of_, of, periods }: ProRating,
  days: number,
  unit: DayUnit = "days",
  /** Whether `from` is the first day after a Waiting period, not the Start date. */
  waited = false,
) {
  const starts = waited
    ? "the day after the Waiting period"
    : cutDown
      ? lastEndedText
      : "the Start date";
  if (periods && periods.length > 0) {
    const rates = periods.map(
      (period, index) =>
        `${Math.round(period.ratio * 100)}% from ${
          index === 0 && from !== undefined
            ? `${starts}, ${shortDayText(from)}`
            : shortDayText(period.from)
        }`,
    );
    const listed =
      rates.length === 1
        ? rates[0]!
        : `${rates.slice(0, -1).join(", ")} and ${rates.at(-1)!}`;
    const leaving =
      to === undefined ? "" : ` to the Leaving date, ${shortDayText(to)}`;
    return `Pro-rated by Working pattern against the Full-time week, at ${listed}${leaving}, it comes to ${amountText(days, unit)}, rounded up once to the nearest ${unit === "hours" ? "minute" : "half day"}.`;
  }
  const start = from && `${starts}, ${shortDayText(from)}`;
  const leaving = to && `the Leaving date, ${shortDayText(to)}`;
  if (of_ === 0) {
    return start
      ? `${starts.charAt(0).toUpperCase()}${starts.slice(1)}, ${shortDayText(from!)}, is after this Leave year, so there’s none of it.`
      : `The Leaving date, ${shortDayText(to!)}, is before this Leave year, so there’s none of it.`;
  }
  const cause = [start, leaving].filter(Boolean).join(", and ");
  const leaves = start && leaving ? "leave" : "leaves";
  return `${cause[0]!.toUpperCase()}${cause.slice(1)}, ${leaves} ${of_} of the Leave year’s ${of} days, so it’s pro-rated to ${amountText(days, unit)}, rounded up to the nearest ${unit === "hours" ? "minute" : "half day"}.`;
}
