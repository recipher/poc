/**
 * What the US states' templates share: the settings most of their laws come
 * to, and what's told of each. A state's own file in `regions/` gives the
 * figures, from its law.
 */
import {
  noCarryOver,
  type TypeSettings,
  type WaitingPeriodSetting,
} from "../policies.ts";
import { wholeEachYear } from "./region-settings.ts";

/** Hours a year, all given at its start, and what's left when it ends lost. */
export const hoursEachYear = (
  hours: number,
  {
    wait = "none",
    approval = false,
    carryOver = { cap: null, expiryMonths: null },
  }: {
    /** The days a joiner waits to take any, or the setting where not in days. */
    wait?: number | WaitingPeriodSetting;
    approval?: boolean;
    carryOver?: { cap: number | null; expiryMonths: number | null };
  } = {},
): TypeSettings =>
  wholeEachYear({
    unit: "hours",
    allowance: hours * 60,
    approval,
    waitingPeriod:
      typeof wait === "number"
        ? { length: wait, unit: "days", variant: "creditedAtEnd" }
        : wait,
    carryOver: {
      ...noCarryOver,
      tiers: [
        {
          cap: carryOver.cap === null ? null : carryOver.cap * 60,
          expiryMonths: carryOver.expiryMonths,
        },
      ],
    },
  });

/** Leave the law gives for as long as it's needed, without a figure. */
export const uncountedLeave: TypeSettings = {
  approval: true,
  backdating: "unlimited",
  counting: { per: "none" },
};

/** What a state's hours of Sickness cost: the federal leave they replace. */
export const replacesMedicalLeave =
  "These hours replace what the Country Policy says of Sickness, so the federal 12 weeks of medical leave aren’t added to them. They’re for each Worker, below.";

/** For a law where hours are earned: why some have more here than it gives. */
export const givenAtOnce =
  "The law has a Worker earn the hours as they work, which Time can’t count. Here everyone has the year’s hours at its start, part-timers too, which is never less.";

export const otherLeaveNotChecked =
  "Other leave the state’s law gives, such as for jurors or victims of crime, wasn’t checked, so it isn’t here.";

/** Puts back the medical leave a state's hours of Sickness replaced. */
export const needsMedicalLeave = (weeks = 12, law = "federal medical leave") =>
  `Is seriously ill: add up to ${weeks} of their weeks to their Sickness with an Adjustment, ${weeks * 40} hours for someone on 40 a week, less any ${law} they’ve had in the last 12 months. For a seriously ill family member, add up to 12 in the same way.`;

/** What a leaver loses of a year's hours, all there to use as they're earned. */
export const cutForLeavers = (type = "Sickness") =>
  `Someone who leaves may use all the ${type} they’ve earned. Time cuts the year’s hours to a share for whoever leaves part-way through a Leave year.`;

/** Puts back what `cutForLeavers` says Time cuts. */
export const leaving = (hours: number, type = "Sickness") =>
  `Leaves part-way through a Leave year: give them all ${hours} hours of that year’s ${type}, not a share, with an Adjustment.`;

/** For leave a law gives each 12 months, and Time each Arrival. */
export const secondYear =
  "Starts another of the law’s 12-month periods before their child has been there a year: the law may give more weeks then. Add them to the Arrival with an Adjustment.";
