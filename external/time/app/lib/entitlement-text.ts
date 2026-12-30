/**
 * An Entitlement in words (ADR 0069): its sum, and how it's made up, the
 * same to the Worker, their Approver and an Administrator. Worked out by
 * `entitlementOf`. Pure and client-safe.
 */
import {
  type Adjustment,
  type Entitlement,
  proRatedDaysOf,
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
  unusedEndsText,
  wontLapseText,
} from "./carry-overs.ts";
import { addDays, shortDayText } from "./days.ts";
import type { EarnedForNextYear } from "./for-next-year.ts";
import { lateStartText, leavesOfYearText } from "./late-start-text.ts";
import type { WorkerLeaveYear } from "./leave-year.ts";
import {
  amountText,
  capAmount,
  daysText,
  type LeaveYearUnit,
  figureText,
  sentenceCase,
  shownIn,
} from "./policies.ts";
import type { ProRating } from "./pro-rated-allowance.ts";
import type { CountedAddition } from "./yearly-additions.ts";

/** Signed days as a sum shows them: "+3", "−2" (a real minus sign). */
export const signedText = (days: number, unit: LeaveYearUnit) =>
  `${days < 0 ? "−" : "+"}${figureText(Math.abs(days), unit)}`;

/** What an amount in `unit` is rounded up to, as a sentence says it. */
const roundedToText = (unit: LeaveYearUnit) =>
  ({ days: "half day", hours: "minute", calendarDays: "calendar day" })[unit];

/**
 * What paused Accrual takes off `proRated`, what the Allowance came to, as
 * it's shown: its cut, less what a closed year rounds back up, or 0 where
 * that's all of it. Worked out between the two figures shown either side of
 * it, so that they add up once each is rounded (ADR 0097).
 */
export function pausedOff(
  { cut, roundedUp = 0 }: NonNullable<Entitlement["paused"]>,
  proRated: number,
  unit: LeaveYearUnit,
) {
  const shown = shownIn(unit);
  return shown(shown(proRated) - shown(proRated - cut + roundedUp));
}

/**
 * An Entitlement's sum, where it isn't simply the Allowance: the
 * Allowance, each Yearly addition to it, what pro-rating brings it to, the days carried over into it
 * and any of them lapsed, then each Adjustment, signed: "30 → 27.5
 * pro-rated +3", "28 +3 carried from 2026 −2 lapsed". Nothing when it's the
 * Allowance alone.
 */
export function sumText(
  entitlement: Entitlement,
  unit: LeaveYearUnit,
): string | undefined {
  const figure = (amount: number) => figureText(amount, unit);
  const signed = (amount: number) => signedText(amount, unit);
  const {
    allowance,
    yearlyAdditions = [],
    proRated,
    paused,
    floatingHolidays = 0,
    adjustments = [],
    carryOvers = [],
    lapse = 0,
    forNextYear,
  } = entitlement;
  const base = proRatedDaysOf(entitlement);
  const off = paused ? pausedOff(paused, base, unit) : 0;
  const carried = carryOvers.filter(({ days }) => days !== 0);
  const kept = carryOvers.flatMap((carryOver) =>
    (carryOver.parts ?? []).flatMap((part) =>
      part.days > 0
        ? [{ days: part.days, from: sourceInSumText(part, carryOver) }]
        : [],
    ),
  );
  if (
    yearlyAdditions.length === 0 &&
    !proRated &&
    off === 0 &&
    !forNextYear &&
    floatingHolidays === 0 &&
    adjustments.length === 0 &&
    carried.length === 0 &&
    kept.length === 0
  ) {
    return undefined;
  }
  const parts = [
    figure(allowance),
    ...yearlyAdditions.map(({ days }) => `${signed(days)} yearly`),
  ];
  if (proRated) {
    parts.push(`→ ${figure(base)} ${proRatedInSumText(proRated, base)}`);
  }
  if (off !== 0) parts.push(`${signed(-off)} paused`);
  if (forNextYear) {
    parts.push(
      `${signed(-shownIn(unit)(forNextYear.days))} ${forNextYearReason(forNextYear)}`,
    );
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

/** Why what a Leave year earns isn't in its Entitlement (ADR 0125), as a sum says it. */
export const forNextYearReason = ({ onLeaving }: EarnedForNextYear) =>
  onLeaving ? "until the Leaving date" : "for the next Leave year";

/** Why what a Leave year earns isn't in its Entitlement (ADR 0125), in a sentence. */
export const forNextYearEarnedText = (
  { days, usableFrom, onLeaving }: EarnedForNextYear,
  unit: LeaveYearUnit,
) =>
  `The ${amountText(shownIn(unit)(days), unit)} this Leave year earns can be taken only from the next, so ${
    onLeaving
      ? `none of it counts here until the Leaving date, ${shortDayText(usableFrom)}`
      : `it counts there, from ${shortDayText(usableFrom)}, and not here`
  }.`;

/** When an Adjustment was made, as its sentence says it: "2 Mar 2026". */
const madeAtText = (madeAt: string) => shortDayText(madeAt.slice(0, 10));

/** One Adjustment in a sentence: who added or took away what, when and why. */
const adjustmentText = (adjustment: Adjustment) =>
  `${adjustment.madeBy.name} ${adjustment.days < 0 ? "took away" : "added"} ${amountText(Math.abs(adjustment.days), adjustment.unit ?? "days")} on ${madeAtText(adjustment.madeAt)}: “${adjustment.reason}”.`;

const yearlyAdditionText = (
  { days, reason }: CountedAddition,
  unit: LeaveYearUnit,
) => `A Yearly addition gives ${amountText(days, unit)} more: “${reason}”.`;

/** Whether there's an Allowance to cut: the Policy's, a Yearly addition or both. */
const givesSome = ({
  allowance,
  yearlyAdditions = [],
  proRated,
}: Pick<Entitlement, "allowance" | "yearlyAdditions" | "proRated">) =>
  allowance > 0 ||
  yearlyAdditions.length > 0 ||
  proRated?.byMonth !== undefined;

/** What a Waiting period or pro-rating brings what's given to, and why: nothing where neither cuts it. */
export function cutDownText(entitlement: Entitlement, unit: LeaveYearUnit) {
  const { waitingPeriod, proRated } = entitlement;
  if (!givesSome(entitlement)) return undefined;
  if (waitingPeriod?.cutShortBy) {
    return `The Leaving date, ${shortDayText(waitingPeriod.cutShortBy)}, comes before the Waiting period is over on ${shortDayText(addDays(waitingPeriod.yoursFrom, -1))}, so none of it became theirs.`;
  }
  return proRated && proRatedText(proRated, proRatedDaysOf(entitlement), unit);
}

/**
 * How `entitlement` of the Type `typeName` is made up, in sentences: the
 * Allowance a Leave year, each Yearly addition with its reason, where the
 * Start date or the Leaving date pro-rates them what they come to and why, or
 * a Waiting period that a Leaving date cuts short gives none of it, how many
 * Floating Holidays it has, and each Adjustment with its days, reason, who
 * and when, in the Leave year `leaveYear`, or a whole one where not given.
 * Worded alike for the Worker and their Approver.
 */
export function madeUpText(
  typeName: string,
  entitlement: Entitlement,
  unit: LeaveYearUnit,
  leaveYear?: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
) {
  const {
    allowance,
    yearlyAdditions = [],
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
    ...yearlyAdditions.map((addition) => yearlyAdditionText(addition, unit)),
  ];
  sentences.push(...givenWholeTexts(entitlement));
  const cut = cutDownText(entitlement, unit);
  if (cut !== undefined) sentences.push(cut);
  if (paused) sentences.push(pausedText(paused, unit, days));
  if (entitlement.forNextYear) {
    sentences.push(forNextYearEarnedText(entitlement.forNextYear, unit));
  }
  if (floatingHolidays !== undefined) {
    sentences.push(floatingText(floatingHolidays, employedInPart(entitlement)));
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
  paused: NonNullable<Entitlement["paused"]>,
  unit: LeaveYearUnit,
  proRated: number,
) {
  const { runs, days, cut, roundedUp } = paused;
  const each = runs.map(
    ({ from, to, typeName }) =>
      `${typeName} from ${shortDayText(from)} to ${shortDayText(to)}`,
  );
  const listed =
    each.length === 1
      ? each[0]!
      : `${each.slice(0, -1).join(", ")} and ${each.at(-1)!}`;
  if (roundedUp === undefined) {
    return `Accrual pauses on ${daysText(days)}, while on ${listed}, so it earns ${amountText(pausedOff(paused, proRated, unit), unit)} less.`;
  }
  const rounded = roundedUp > 1e-9;
  const figure = proRated - cut + roundedUp;
  return `Accrual paused on ${daysText(days)}, while on ${listed}, so it earns ${amountText(cut, unit)} less${rounded ? `, rounded up to ${figureText(figure, unit)}` : ""}.`;
}

/**
 * Whether the Start date or the Leaving date falls in the Leave year, by how
 * its Entitlement came out, even where a joiner or leaver has the whole of it: not
 * where it's only cut down to start later (ADR 0106).
 */
export const employedInPart = ({
  proRated,
  wholeFrom,
  wholeTo,
}: Pick<Entitlement, "proRated" | "wholeFrom" | "wholeTo">) =>
  wholeFrom !== undefined ||
  wholeTo !== undefined ||
  (proRated !== undefined &&
    ((proRated.from !== undefined && proRated.from.reason !== "cutDown") ||
      proRated.to !== undefined));

const wholeFromText = (entitlement: Entitlement) =>
  entitlement.wholeFrom === undefined ||
  entitlement.waitingPeriod?.cutShortBy ||
  !givesSome(entitlement)
    ? undefined
    : `The Policy gives joiners the whole first Leave year, so the Start date, ${shortDayText(entitlement.wholeFrom)}, doesn’t cut it down.`;

export const wholeToText = (entitlement: Entitlement) =>
  entitlement.wholeTo === undefined || !givesSome(entitlement)
    ? undefined
    : `The Policy gives leavers the whole last Leave year, so the Leaving date, ${shortDayText(entitlement.wholeTo)}, doesn’t cut it down.`;

/** Why the Start date, the Leaving date or both don't cut an Entitlement down. */
export const givenWholeTexts = (entitlement: Entitlement) =>
  [wholeFromText(entitlement), wholeToText(entitlement)].filter(
    (sentence) => sentence !== undefined,
  );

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
  if (carryOver.expected) {
    return days === 0
      ? []
      : [
          days < 0
            ? `${daysText(-days)} expected to be taken off, as ${from} is set to end ${daysText(-days)} over. That’s fixed when it ends.`
            : `${daysText(days)} expected to carry over from ${from}, less any more Time off taken in it. They’re fixed when it ends.`,
          ...usedText(carryOver, use),
        ];
  }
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
  // A cap scaled up with the Allowance is what it carried (ADR 0088).
  const why =
    rest > days
      ? `${daysText(rest)} ${rest === 1 ? "was" : "were"} left${beside}, and the Policy carried over up to ${daysText(Math.max(capAmount(rule.tiers[0].cap), days))}.`
      : `all that was left${beside}.`;
  return [
    `${daysText(days)} carried over from ${from}: ${why}`,
    ...usedText(carryOver, use),
  ];
}

/** What of days carried is used, and that the rest never lapse, as the Worker leaves first. */
const keptText = (
  { used, unused }: CarriedUse,
  leavingDate: string,
  daysText: (amount: number) => string,
) =>
  `${used > 0 ? `Time off uses ${daysText(used)} of them, and the` : "The"} ${daysText(unused)} unused ${wontLapseText(leavingDate)}.`;

/** How Time off uses `carryOver`'s days and until when, and what will lapse or did. */
function usedText(carryOver: CarryOver, use: CarriedUse | undefined) {
  if (!use || carryOver.days <= 0) return [];
  const daysText = amountsTextOf(carryOver);
  const sentences: string[] = [];
  const { expiryDate, used, unused, expired } = use;
  if (expiryDate === null) {
    sentences.push("Carried-over days are used first, and never expire.");
  } else if (expired) {
    sentences.push(
      unused > 0
        ? `They could be used until ${shortDayText(expiryDate)}. ${used === 0 ? "None" : daysText(used)} ${used === 1 ? "was" : "were"} used by then, so ${unusedEndsText(use, daysText)}.`
        : `They could be used until ${shortDayText(expiryDate)}, and all were.`,
    );
  } else if (use.keptOnLeaving && unused > 0) {
    sentences.push(
      `Carried-over days are used first. ${keptText(use, use.keptOnLeaving, daysText)}`,
    );
  } else {
    const first = `Carried-over days are used first, until ${shortDayText(expiryDate)}.`;
    sentences.push(
      unused === 0
        ? `${first} Time off up to then uses them all, so none will lapse.`
        : used === 0
          ? `${first} No Time off up to then uses them, so ${unusedEndsText(use, daysText, " unless taken by then")}.`
          : `${first} Time off up to then uses ${daysText(used)} of them, so ${unusedEndsText(use, daysText, " unless more is taken by then")}.`,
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
    carryOver.expected
      ? `${daysText(part.days)} ${partSourceText(part, carryOver)}, as ${from} ends.`
      : part.passing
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
        ? `They could be used until ${shortDayText(expiryDate)}. ${used === 0 ? "None" : daysText(used)} ${used === 1 ? "was" : "were"} used by then, so ${unusedEndsText(use, daysText)}.`
        : `They could be used until ${shortDayText(expiryDate)}, and all were.`,
    );
  } else if (use.keptOnLeaving && unused > 0) {
    sentences.push(
      `They’re used ${expiryDate > ownLastTo ? "after" : "before"} this year’s own. ${keptText(use, use.keptOnLeaving, daysText)}`,
    );
  } else if (expiryDate > ownLastTo && use.protected) {
    sentences.push(
      `They’re used after this year’s own, until ${shortDayText(expiryDate)}: ${unusedEndsText(use, daysText, " unless taken by then")}.`,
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
        : `${first}: ${unusedEndsText(use, daysText, " unless taken by then")}.`,
    );
  }
  return sentences;
}

/**
 * Why a Leave year's first day, `start`, isn't its Policy's, for one cut
 * down, to the Worker or `forApprover`. What moved it isn't kept, a changed
 * Policy or another Country or Account, so it says only what's true of all.
 */
export const cutDownYearText = (start: string, forApprover: boolean) =>
  `When the start of ${forApprover ? "their" : "your"} Leave year moved, this Leave year was cut down to start the day after the last one that had ended, ${shortDayText(start)}. That leaves part of the Allowance.`;

const fullMonthsText = (months: number) =>
  `${months} full ${months === 1 ? "month" : "months"}`;

/** What a joiner gets by the month: "2 days for each of 6 full months". */
export const byMonthText = (
  { amount, months }: NonNullable<ProRating["byMonth"]>,
  unit: LeaveYearUnit,
) =>
  `${amountText(amount, unit)} for ${
    months === 0
      ? "each full month"
      : months === 1
        ? fullMonthsText(months)
        : `each of ${fullMonthsText(months)}`
  }`;

/**
 * What brings an Allowance to `days`, as a sum says it after the figure: the
 * full months only where they alone do, not a Working pattern, a Yearly
 * addition or a Waiting period too.
 */
export const proRatedInSumText = ({ byMonth }: ProRating, days: number) =>
  byMonth && days === Math.min(byMonth.most, byMonth.amount * byMonth.months)
    ? `for ${fullMonthsText(byMonth.months)}`
    : "pro-rated";

/** `proRatedText` of a joiner's first Leave year given `byMonth`. */
function proRatedByMonthText(
  { from, to, days: of_, of }: ProRating,
  byMonth: NonNullable<ProRating["byMonth"]>,
  patterned: string | undefined,
  days: number,
  unit: LeaveYearUnit,
) {
  const { amount, most, months, cutsAdditions } = byMonth;
  const between = [
    ...(from ? [` from ${lateStartText(from)}`] : []),
    ...(to === undefined ? [] : [` to the Leaving date, ${shortDayText(to)}`]),
  ].join("");
  const gives = `In their first Leave year, the Policy gives joiners ${byMonthText(byMonth, unit)}${between}${
    amount * months > most ? `, up to ${amountText(most, unit)}` : ""
  }`;
  const additions = cutsAdditions
    ? ` Yearly additions are cut to ${of_} of the Leave year’s ${of} days.`
    : "";
  const rounded = `, rounded up to the nearest ${roundedToText(unit)}`;
  if (patterned !== undefined) {
    return `${gives}.${additions} ${patterned}, it comes to ${amountText(days, unit)}${rounded}.`;
  }
  if (cutsAdditions) {
    return `${gives}.${additions} Together they come to ${amountText(days, unit)}${rounded}.`;
  }
  return months === 0
    ? `${gives}, and there’s no full month, so there’s none of it.`
    : `${gives}, so it comes to ${amountText(days, unit)}.`;
}

/**
 * Why pro-rating brought an Allowance to `days`, in a sentence: by
 * Working pattern, each period's ratio from its date, or by the Leave year's
 * late start (`lateStartText`) and Leaving date alone.
 */
export function proRatedText(
  proRated: ProRating,
  days: number,
  unit: LeaveYearUnit,
) {
  const { from, to, days: of_, of, periods, byMonth } = proRated;
  if (periods && periods.length > 0) {
    const rates = periods.map(
      (period, index) =>
        `${Math.round(period.ratio * 100)}% from ${
          index === 0 && from ? lateStartText(from) : shortDayText(period.from)
        }`,
    );
    const listed =
      rates.length === 1
        ? rates[0]!
        : `${rates.slice(0, -1).join(", ")} and ${rates.at(-1)!}`;
    const patterned = `Pro-rated by Working pattern against the Full-time week, at ${listed}`;
    if (byMonth) {
      return proRatedByMonthText(proRated, byMonth, patterned, days, unit);
    }
    const leaving =
      to === undefined ? "" : ` to the Leaving date, ${shortDayText(to)}`;
    return `${patterned}${leaving}, it comes to ${amountText(days, unit)}, rounded up once to the nearest ${roundedToText(unit)}.`;
  }
  if (of_ === 0) {
    return from
      ? `${sentenceCase(lateStartText(from))}, is after this Leave year, so there’s none of it.`
      : `The Leaving date, ${shortDayText(to!)}, is before this Leave year, so there’s none of it.`;
  }
  if (byMonth) {
    return proRatedByMonthText(proRated, byMonth, undefined, days, unit);
  }
  return `${leavesOfYearText({ from, to, days: of_, of })} it’s pro-rated to ${amountText(days, unit)}, rounded up to the nearest ${roundedToText(unit)}.`;
}
