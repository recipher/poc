/**
 * What the Entitlements Section says of a Carry-over (ADR 0073): the status
 * line of a cell, the Carry-over's entry in the Adjustment dialog, why a
 * Worker has none, and the Adjustments that put one right. Nothing of a
 * Carry-over is editable: an Adjustment in the Leave year the Worker is
 * in is how one is put right. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import { potAmountText } from "./balance-text.ts";
import {
  amountsTextOf,
  type CarriedUse,
  type CarryOver,
  type CarryOverPart,
  isTierPart,
  ordinarySourceText,
  partLabelOf,
  partSourceText,
  partsTotalOf,
  partsTotalOfCarryOver,
  allProtected,
  employedPast,
  protectedWhen,
  unusedEndsText,
  unusedExpiring,
  wontLapseText,
} from "./carry-overs.ts";
import { causeText } from "./cause-text.ts";
import { addDays } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { leaveYearDatesText } from "./leave-year-names.ts";
import {
  amountText,
  carryOverText,
  type LeaveYearUnit,
  protectedDaysText,
  type CarryOverRule,
  secondTierOf,
} from "./policies.ts";
import { onDay, type Said, said } from "./said.ts";

export interface CarryOverFixing {
  at: string;
  cause: string;
  before: { leftOver?: number; days?: number; unit?: LeaveYearUnit };
  /**
   * The Allowance before and after, in the Carry-over's unit, where its
   * Steps gave its year another (ADR 0105).
   */
  allowance?: { before: number; after: number };
  /** The days its Leave year counted before and after, where they moved (ADR 0104). */
  leaveYear?: { before: LeaveYearBounds; after: LeaveYearBounds };
}

export interface CarryOverHistory {
  carryOverId: string;
  madeAt: string;
  fixings: CarryOverFixing[];
}

/** The dates a Worker is employed between, the last of them none while they stay. */
export interface EmployedDates {
  startDate: string;
  leavingDate: string | null;
}

/**
 * Whether a Worker with these dates was employed the day after the Leave year
 * `carryOver` closed, whatever its rule (ADR 0073): otherwise it carried
 * nothing, with nothing to give back or take off, as nothing was owed.
 */
const employedOnAnchor = (
  { yearLastDay, anchor }: CarryOver,
  { startDate, leavingDate }: EmployedDates,
) => startDate <= anchor && employedPast(leavingDate, { end: yearLastDay });

/**
 * What of `carryOver` didn't carry, by why: days that lapsed, a deficit
 * written off, or either not carried, as the Worker wasn't employed the day
 * after its Leave year ended.
 */
export function missedOf(carryOver: CarryOver, employment: EmployedDates) {
  const { leftOver, days } = carryOver;
  const employed = employedOnAnchor(carryOver, employment);
  return {
    cappedOff:
      leftOver > 0 && employed
        ? leftOver - days - partsTotalOfCarryOver(carryOver)
        : 0,
    writtenOff: leftOver < 0 && days === 0 && employed ? -leftOver : 0,
    notCarried: employed ? 0 : Math.abs(leftOver),
  };
}

const closedText = ({ yearLastDay }: CarryOver) =>
  `the Leave year to ${formatDate(yearLastDay)}`;

/** A cell's status line: the one thing most worth knowing, amber when it wants a look. */
export interface CarryOverStatus {
  text: string;
  amber: boolean;
}

/**
 * The one thing most worth knowing of `carryOver`, used as `use` says on
 * `today`: days lapsed or unused before the expiry date; else what didn't
 * carry over, a deficit carried, or that the days carried are all in use.
 * Nothing where nothing was left or carried. Amber, as wanting a look,
 * for days lapsed, or unused within `reminderLead` days of the expiry date
 * (`unusedExpiring`).
 */
export function carryOverStatusOf(
  carryOver: CarryOver,
  employment: EmployedDates,
  use: CarriedUse | undefined,
  today: string,
): CarryOverStatus | undefined {
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  const unusedText = use && potAmountText(use.unused, carryOver.unit ?? "days");
  const { cappedOff, writtenOff, notCarried } = missedOf(carryOver, employment);
  if (use && use.lapse > 0 && use.expiryDate !== null) {
    return {
      text: `${daysText(use.lapse)} lapsed ${formatDate(use.expiryDate, { year: false })}`,
      amber: true,
    };
  }
  if (use && allProtected(use)) {
    // All that's unused of them, kept as the Leave year ends (ADR 0125).
    const { after: day, past } = protectedWhen(use);
    const after = `protected after ${formatDate(day, { year: false })}`;
    return {
      text: past
        ? `${daysText(use.protected!)} ${after}`
        : `${unusedText} unused, ${after}`,
      amber: false,
    };
  }
  if (use?.keptOnLeaving && use.unused > 0) {
    return {
      text: `${unusedText} unused, ${wontLapseText(use.keptOnLeaving)}`,
      amber: false,
    };
  }
  if (use && use.unused > 0 && use.expiryDate !== null && !use.expired) {
    return {
      text: `${unusedText} unused, use by ${formatDate(use.expiryDate, { year: false })}${use.protected ? `, ${daysText(use.protected)} protected${use.protectedAfter ? ` after ${formatDate(use.protectedAfter.day, { year: false })}` : ""}` : ""}`,
      amber: unusedExpiring(use, today),
    };
  }
  if (cappedOff > 0) {
    return {
      text:
        carryOver.days > 0
          ? `${daysText(cappedOff)} over the cap lapsed`
          : `${daysText(cappedOff)} left lapsed`,
      amber: false,
    };
  }
  if (writtenOff > 0) {
    return { text: `${daysText(writtenOff)} over, written off`, amber: false };
  }
  if (notCarried > 0) {
    return {
      text: `${daysText(notCarried)} ${carryOver.leftOver < 0 ? "over" : "left"}, not carried`,
      amber: false,
    };
  }
  if (carryOver.days < 0) {
    return { text: `${daysText(-carryOver.days)} over, carried`, amber: false };
  }
  if (carryOver.days > 0 && use) {
    if (use.expiryDate === null) {
      return {
        text:
          use.unused > 0 ? `${unusedText} unused, never expire` : "all in use",
        amber: false,
      };
    }
    return {
      text: use.expired
        ? `all used by ${formatDate(use.expiryDate, { year: false })}`
        : "all in use",
      amber: false,
    };
  }
  return undefined;
}

/** An Adjustment the dialog offers to fill in, to put a Carry-over right. */
export interface CarryOverFix {
  /** What its button says. */
  label: string;
  /** Signed days, in halves. */
  days: number;
  /** The reason it fills in, which the Worker reads. */
  reason: string;
}

/**
 * The Adjustments that put `carryOver` right, used as `use` says, in the
 * Leave year it counts in: give back the days that didn't carry over,
 * give back the days that lapsed, of each part of its Protected days too
 * (as `partUses` says), take off the days written off, or write
 * off the days carried as a deficit. None for what didn't carry as the
 * Worker wasn't employed on its anchor day. The first is the one most
 * offered.
 */
export function carryOverFixesOf(
  carryOver: CarryOver,
  employment: EmployedDates,
  use: CarriedUse | undefined,
  partUses: readonly (CarriedUse | undefined)[] = [],
): CarryOverFix[] {
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  const { cappedOff, writtenOff } = missedOf(carryOver, employment);
  const year = closedText(carryOver);
  const fixes: CarryOverFix[] = [];
  if (cappedOff > 0) {
    fixes.push({
      label: `Give back the ${daysText(cappedOff)} that didn’t carry over`,
      days: cappedOff,
      reason: `${daysText(cappedOff)} left in ${year} that didn’t carry over, given back.`,
    });
  }
  if (use && use.lapse > 0 && use.expiryDate !== null) {
    fixes.push({
      label: `Give back the ${daysText(use.lapse)} that lapsed on ${formatDate(use.expiryDate, { year: false })}`,
      days: use.lapse,
      reason: `${daysText(use.lapse)} ${ordinarySourceText(carryOver)} that lapsed on ${formatDate(use.expiryDate)}, given back.`,
    });
  }
  (carryOver.parts ?? []).forEach((part, index) => {
    const lapsed = partUses[index];
    if (!lapsed || lapsed.lapse <= 0 || lapsed.expiryDate === null) return;
    const its = `${daysText(lapsed.lapse)} ${partSourceText(part, carryOver)}`;
    fixes.push({
      label: `Give back the ${its}${part.protectorName === null ? "" : ","} that lapsed on ${formatDate(lapsed.expiryDate, { year: false })}`,
      days: lapsed.lapse,
      reason: `${its}, that lapsed on ${formatDate(lapsed.expiryDate)}, given back.`,
    });
  });
  if (writtenOff > 0) {
    fixes.push({
      label: `Take off the ${daysText(writtenOff)} written off`,
      days: -writtenOff,
      reason: `${daysText(writtenOff)} over in ${year}, taken off this year’s.`,
    });
  }
  if (carryOver.days < 0) {
    fixes.push({
      label: `Write off the ${daysText(-carryOver.days)} carried over as a deficit`,
      days: -carryOver.days,
      reason: `${daysText(-carryOver.days)} over in ${year}, written off.`,
    });
  }
  return fixes;
}

/** "was" or "were", for `days`. */
const were = (days: number) => (days === 1 ? "was" : "were");

/**
 * `carryOver`'s entry in the Adjustment dialog, in sentences: what was
 * left, what carried and what didn't (`what`); what's been used and by
 * when (`use`); the rule and Allowance it was fixed by and when
 * (`fixedBy`); each fixing again, why and what it was before, from its
 * `history`; and, where today's `rule` differs from the stored one, what
 * the Policy now says and that it applies from the next Carry-over, or
 * where its Leave year was cut down (ADR 0106), that that's why it all
 * carried.
 */
export function carryOverEntryText(
  carryOver: CarryOver,
  employment: EmployedDates,
  use: CarriedUse | undefined,
  rule: CarryOverRule,
  history?: CarryOverHistory,
  typeName: (typeId: string) => string | undefined = () => undefined,
  partUses: readonly (CarriedUse | undefined)[] = [],
): Said[] {
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  const { leftOver, days, allowance } = carryOver;
  // Beside the first Tier's days, those passing through, those Protected
  // and a second Tier's (ADR 0088).
  const parts = carryOver.parts ?? [];
  const passed = partsTotalOf(
    parts.filter(
      ({ protectorTypeId, passing }) => protectorTypeId === null && passing,
    ),
  );
  const kept = partsTotalOf(
    parts.filter(({ protectorTypeId }) => protectorTypeId !== null),
  );
  const tiers = days + partsTotalOf(parts.filter(isTierPart));
  const { cappedOff, writtenOff } = missedOf(carryOver, employment);
  const year = closedText(carryOver);
  const sentences: Said[] = [];
  if (leftOver < 0) {
    sentences.push(
      days < 0
        ? `${daysText(-leftOver)} over in ${year}: carried over, and taken off this year’s.`
        : !employedOnAnchor(carryOver, employment)
          ? `${daysText(-leftOver)} over in ${year}: none carried over, as they weren’t employed the day after it ended.`
          : `${daysText(writtenOff)} over in ${year}: written off.`,
    );
  } else if (leftOver === 0) {
    sentences.push(`Nothing was left in ${year}.`);
  } else {
    const carried = !employedOnAnchor(carryOver, employment)
      ? "none carried over, as they weren’t employed the day after it ended"
      : kept > 0 || passed > 0
        ? [
            ...(passed > 0 ? [`${daysText(passed)} passed through`] : []),
            ...(kept > 0 ? [`${daysText(kept)} protected`] : []),
            ...(tiers > 0 ? [`${daysText(tiers)} carried over`] : []),
            ...(cappedOff > 0
              ? [`${daysText(cappedOff)} over the cap lapsed`]
              : []),
          ]
            .join(", ")
            .replace(/, ([^,]*)$/, ", and $1")
        : cappedOff === 0
          ? "all carried over"
          : tiers === 0
            ? "none carried over, so they lapsed"
            : `${daysText(tiers)} carried over, and ${daysText(cappedOff)} over the cap lapsed`;
    sentences.push(
      `${daysText(leftOver)} ${were(leftOver)} left in ${year}: ${carried}.`,
    );
  }
  if (days > 0 && use) {
    const { expiryDate, used, unused, expired } = use;
    if (expiryDate === null) {
      sentences.push(
        `${daysText(used)} used or booked so far. They never expire.`,
      );
    } else if (expired) {
      sentences.push(
        unused > 0
          ? `${daysText(used)} used by ${formatDate(expiryDate)}; ${unusedEndsText(use, daysText)}.`
          : `All used by ${formatDate(expiryDate)}.`,
      );
    } else if (use.keptOnLeaving && unused > 0) {
      sentences.push(
        `${daysText(used)} used or booked so far; the ${daysText(unused)} unused ${wontLapseText(use.keptOnLeaving)}.`,
      );
    } else {
      sentences.push(
        unused > 0
          ? `${daysText(used)} used or booked so far; ${daysText(unused)} more to use by ${formatDate(expiryDate)}, or ${use.protected ? unusedEndsText(use, daysText) : "they lapse"}.`
          : `All used or booked by ${formatDate(expiryDate)}.`,
      );
    }
  }
  // A part that kept nothing is in the rule below, not said on its own.
  sentences.push(
    ...(carryOver.parts ?? [])
      .map((part, index) => ({ part, use: partUses[index] }))
      .filter(({ part }) => part.days > 0)
      .map(({ part, use }) => partText(part, carryOver, use)),
  );
  const when = history ? said` on ${onDay(history.madeAt)}` : "";
  // The stored rule's protecting Types are named by its parts.
  const partName = (typeId: string) =>
    carryOver.parts?.find(({ protectorTypeId }) => protectorTypeId === typeId)
      ?.protectorName ?? typeName(typeId);
  const storedProtectors =
    carryOver.rule.protectedBy.length > 0
      ? `; Protected days kept by ${protectedDaysText(carryOver.rule.protectedBy, partName)}`
      : "";
  sentences.push(
    said`Fixed${when} by: ${carryOverText(carryOver.rule, ", ", carryOver.unit ?? "days")}${storedProtectors}; an Allowance of ${daysText(allowance)}.`,
  );
  for (const fixing of history?.fixings ?? []) {
    const { leftOver, days: carriedBefore, unit = "days" } = fixing.before;
    const was = [
      ...(leftOver !== undefined
        ? [`${amountText(leftOver, unit)} ${were(leftOver)} left`]
        : []),
      ...(carriedBefore !== undefined
        ? [`${amountText(carriedBefore, unit)} carried over`]
        : []),
    ];
    const moved = fixing.leaveYear
      ? ` The Leave year went from ${leaveYearDatesText(fixing.leaveYear.before)} to ${leaveYearDatesText(fixing.leaveYear.after)}.`
      : "";
    const changed = fixing.allowance
      ? ` The Allowance went from ${daysText(fixing.allowance.before)} to ${daysText(fixing.allowance.after)}.`
      : "";
    sentences.push(
      said`Fixed again on ${onDay(fixing.at)}: ${causeText(fixing.cause)}.${moved}${changed}${was.length > 0 ? ` Before, ${was.join(" and ")}.` : ""}`,
    );
  }
  if (carryOver.cutFrom) {
    if (employedOnAnchor(carryOver, employment)) {
      sentences.push(
        "That Leave year was cut down, so all that was left carried over, whatever the Policy says.",
      );
    }
  } else if (!sameRule(carryOver.rule, rule)) {
    const protectors = sameProtectors(carryOver.rule, rule)
      ? ""
      : rule.protectedBy.length === 0
        ? "; no Protected days"
        : `; Protected days kept by ${protectedDaysText(rule.protectedBy, (typeId) => typeName(typeId) ?? partName(typeId))}`;
    sentences.push(
      `The Policy now says: ${carryOverText(rule, ", ", carryOver.unit ?? "days")}${protectors}. That applies from the next Carry-over.`,
    );
  }
  return sentences;
}

/**
 * A part of a Carry-over beyond its Tiers in a sentence: Protected days,
 * or days carried passing through, from the Leave year `carryOver` closed
 * where it doesn't say.
 */
function partText(
  part: CarryOverPart,
  carryOver: Pick<CarryOver, "yearFirstDay" | "yearLastDay" | "unit">,
  use: CarriedUse | undefined,
) {
  // Its amounts in its Carry-over's unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  const useBy =
    part.useBy === null
      ? "kept for good"
      : use?.keptOnLeaving
        ? `which ${wontLapseText(use.keptOnLeaving)}`
        : use?.protectedAfter
          ? `to use by ${formatDate(part.useBy)}: ${unusedEndsText(use, daysText, " unless taken by then")}`
          : `to use by ${formatDate(part.useBy)}`;
  if (isTierPart(part)) {
    return `Second Tier: ${daysText(part.days)}, ${useBy}.`;
  }
  if (part.passing) {
    return `${partLabelOf(carryOver, part)}, passed through: ${daysText(part.days)}, ${useBy}.`;
  }
  const covered = daysText(part.covered ?? 0);
  // Of these units, only days are Working days.
  const coveredText =
    (carryOver.unit ?? "days") === "days"
      ? covered.replace(/days?$/, (unit) => `Working ${unit}`)
      : covered;
  return `Protected by ${part.protectorName}: ${daysText(part.days)} of the ${coveredText} it covered, ${useBy}.`;
}

/**
 * Whether two rules are the same: cap, expiry, deficit and protecting
 * Types alike (ADR 0085), so a Carry-over made before Protected days,
 * which stores none, differs from a Policy that now names some.
 */
export const sameRule = (a: CarryOverRule, b: CarryOverRule) =>
  sameTiers(a, b) &&
  a.deficitCarries === b.deficitCarries &&
  sameProtectors(a, b);

/** Whether two rules have the same Tiers (ADR 0088): as many, each's cap and expiry alike. */
const sameTiers = (a: CarryOverRule, b: CarryOverRule) => {
  const [aTiers, bTiers] = [a.tiers, b.tiers];
  return (
    aTiers.length === bTiers.length &&
    aTiers.every(
      (tier, index) =>
        tier.cap === bTiers[index]!.cap &&
        tier.expiryMonths === bTiers[index]!.expiryMonths,
    )
  );
};

/**
 * What the Carry-overs view says where today's `rule` differs from the
 * `stored` one a Carry-over was fixed by: that the Policy has changed,
 * or, where only its protecting Types have (ADR 0085), how. Nothing
 * where they're the same.
 */
export function policyChangedText(
  stored: CarryOverRule,
  rule: CarryOverRule,
): string | undefined {
  if (sameRule(stored, rule)) return undefined;
  if (!sameRule({ ...stored, protectedBy: rule.protectedBy }, rule)) {
    // Where either has two Tiers and only they differ, it says so.
    return !sameTiers(stored, rule) &&
      (secondTierOf(stored) || secondTierOf(rule)) &&
      stored.deficitCarries === rule.deficitCarries
      ? "The Policy’s Tiers have changed since"
      : "The Policy has changed since";
  }
  if (stored.protectedBy.length === 0) {
    return "The Policy now keeps Protected days";
  }
  return rule.protectedBy.length === 0
    ? "The Policy now keeps no Protected days"
    : "The Policy’s Protected days have changed since";
}

/** Whether two rules name the same protecting Types, with the same expiries. */
const sameProtectors = (a: CarryOverRule, b: CarryOverRule) => {
  const key = ({ protectedBy }: CarryOverRule) =>
    protectedBy
      .map(({ typeId, expiryMonths }) => `${typeId}:${expiryMonths ?? ""}`)
      .sort()
      .join(",");
  return key(a) === key(b);
};

/**
 * Why a Worker employed from `startDate` to `leavingDate` has no
 * Carry-over into the Leave year `bounds`, carry-over having gone live on
 * `goLive`: they started after the year before ended, or left before it
 * did, or it ended before go-live; else the System hasn't made it yet.
 */
export function noCarryOverText(
  bounds: LeaveYearBounds,
  {
    startDate,
    leavingDate,
  }: { startDate: string; leavingDate?: string | null },
  goLive: string,
): string {
  if (startDate > bounds.start) {
    return `None: started on ${formatDate(startDate)}, after the Leave year before had ended.`;
  }
  if (leavingDate != null && leavingDate < bounds.start) {
    return `None: left on ${formatDate(leavingDate)}, before the Leave year before had ended.`;
  }
  const lastDay = addDays(bounds.start, -1);
  if (lastDay < goLive) {
    return `None: the Leave year before ended on ${formatDate(lastDay)}, before Carry-over began on ${formatDate(goLive)}.`;
  }
  return "None yet: the System makes one the day after the Leave year before ends.";
}
