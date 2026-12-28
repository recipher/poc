/**
 * Time off counted per Occasion (ADR 0103), as the pages and the data
 * share it: what a Worker's Occasion holds, where one per-Occasion setting
 * gives less than another, and what pro-rating it gives. Pure and
 * client-safe.
 */
import type { Author } from "@poc/db";

import { isSameCase, type OneAmountSetting } from "./cases.ts";
import {
  type CountedIn,
  countsAlike,
  dayCountOf,
  dayCountText,
} from "./day-counts.ts";
import { lastDayWithin, shortDayText } from "./days.ts";
import { blocksText, type Deadline, deadlineText } from "./deadlines.ts";
import {
  amountText,
  type FullTimeWeek,
  type OccasionAmount,
  type OccasionUnit,
  type TypeSettings,
} from "./policies.ts";
import { oneDayProRateExample } from "./pro-rating.ts";
import type { CountedDay, TimeOffSpan } from "./time-off.ts";
import { countedText } from "./units.ts";

/**
 * The setting an Occasion fixed when it was made: what the Case picked, or
 * its Type's one amount, gave it, with the Case's name as it was then, and
 * the Full-time week its Allowance is pro-rated against, even where no
 * Policy set one. A Case's name is for its Worker and their Approvers alone.
 */
export interface FixedOccasionSetting extends OneAmountSetting {
  /** Missing where its Type listed no Cases. */
  caseName?: string;
  fullTimeWeek: FullTimeWeek;
}

/** What an Occasion is told by: its date, and its Case where it has one. */
export interface WhatFor {
  date: string;
  caseName?: string | undefined;
}

/** What it's for, in words: "Death of a parent, 2 Nov 2026", or its date alone. */
export const whatForText = ({ caseName, date }: WhatFor) =>
  caseName === undefined
    ? shortDayText(date)
    : `${caseName}, ${shortDayText(date)}`;

/** As `whatForText`, where it stands alone: "Death of a parent · 2 Nov 2026". */
export const whatForHeading = (what: WhatFor) =>
  what.caseName === undefined
    ? `For what happens or began on ${shortDayText(what.date)}`
    : `${what.caseName} · ${shortDayText(what.date)}`;

/**
 * Whether two of a Type may be for one thing: they have the same Case,
 * whatever their dates, or, where either has none, the same date.
 */
export const mayBeSame = (a: WhatFor, b: WhatFor) =>
  a.caseName !== undefined && b.caseName !== undefined
    ? isSameCase(a.caseName, b.caseName)
    : a.date === b.date;

/** Whether two of a Type have the same date, and the same Case where both have one. */
export const isSameAgain = (a: WhatFor, b: WhatFor) =>
  a.date === b.date && mayBeSame(a, b);

/**
 * An Adjustment to an Occasion as the page gets it: signed counted days in
 * its unit, or in hours minutes, with a reason the Worker reads. An
 * Administrator's, never changed or removed.
 */
export interface OccasionAdjustment {
  id: string;
  amount: number;
  reason: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  madeBy: Author;
}

/**
 * A Worker's Occasion as they and their Approvers see it: its date, the
 * setting it fixed, the Adjustments made to it, oldest first, and what its
 * Standing Time off (`standing`, Open
 * Absence to today) counts, in its unit, or in hours in minutes: taken,
 * booked and awaiting a decision; and those days themselves (`counted`).
 */
export interface OccasionShown {
  id: string;
  /** Goes up with each change of its date or Case, which approving checks. */
  version: number;
  typeId: string;
  date: string;
  setting: FixedOccasionSetting;
  adjustments: OccasionAdjustment[];
  taken: number;
  booked: number;
  awaiting: number;
  standing: TimeOffSpan[];
  /** Whether any of its Time off is Approved, when only an Approver changes it. */
  approved: boolean;
  /** Each day `standing` counts, by date. */
  counted: CountedDay[];
  /** Whether it takes no more, its Type no longer counting per Occasion. */
  takesNoMore?: boolean;
}

/**
 * `occasions`, each saying whether it takes no more: one takes more only
 * while its Type counts per Occasion, by its Worker's Effective Policy's
 * `types`.
 */
export function takingMoreBy<T extends Pick<OccasionShown, "typeId">>(
  occasions: readonly T[],
  types: readonly {
    type: { id: string };
    settings: Pick<TypeSettings, "counting">;
  }[],
): (T & Pick<OccasionShown, "takesNoMore">)[] {
  const perOccasion = new Set(
    types
      .filter(({ settings }) => settings.counting.per === "occasion")
      .map(({ type }) => type.id),
  );
  return occasions.map((occasion) =>
    perOccasion.has(occasion.typeId)
      ? occasion
      : { ...occasion, takesNoMore: true },
  );
}

/**
 * Who changes an Occasion: its Worker, an Administrator who is the Worker
 * included, or an Approver. Asked afresh on every write.
 */
export type OccasionRole = "worker" | "approver";

/**
 * Whether `role` may change an Occasion's date or Case: an Approver at any
 * time; the Worker until any of its Time off is Approved, or always where
 * its Type needs no approval today; nobody while the Worker is `archived`,
 * nor anyone neither.
 */
export function mayEditOccasion(
  { approved }: Pick<OccasionShown, "approved">,
  {
    role,
    archived,
    needsApproval,
  }: {
    role: OccasionRole | undefined;
    archived: boolean;
    needsApproval: boolean;
  },
) {
  if (archived || role === undefined) return false;
  return role === "approver" || !approved || !needsApproval;
}

/**
 * Why `role`, or anyone who is neither, may not change an Occasion
 * (`mayEditOccasion`), in words, without a full stop.
 */
export const occasionKeptText = ({
  role,
  archived,
}: {
  role: OccasionRole | undefined;
  archived: boolean;
}) =>
  archived
    ? `${role === "worker" ? "You’re" : "They’re"} Archived, so nobody can change it`
    : role === "worker"
      ? "Some of its Time off is Approved, so only an Approver can change it"
      : "Only an Approver who can decide their Time off can change it";

/** That an Occasion's Case can't be changed, before why. */
export const caseKeptStart = "What it’s for can’t be changed now";

/**
 * Why an Occasion's Case can't be changed: its Type doesn't count per
 * Occasion today (`notPerOccasion`), or lists no Cases (`noCases`), or
 * counts in another unit than the one it fixed, or by another Day count
 * (`unitDiffers`).
 */
export type CaseKept = "notPerOccasion" | "noCases" | "unitDiffers";

/**
 * The settings an Occasion that fixed `setting` may change its Case to, of
 * `fresh`, what a new one of its Type would fix today (`settingsToFix`),
 * none where the Type doesn't count per Occasion: every other Case, in the
 * Policy's order, or why there are none.
 */
export function casesToChangeTo(
  setting: FixedOccasionSetting,
  fresh: readonly FixedOccasionSetting[] | undefined,
): { others: FixedOccasionSetting[] } | { kept: CaseKept } {
  if (fresh === undefined) return { kept: "notPerOccasion" };
  const listed = fresh.filter((one) => one.caseName !== undefined);
  if (listed.length === 0) return { kept: "noCases" };
  if (
    listed.some(
      (one) => one.unit !== setting.unit || !countsAlike(one, setting),
    )
  ) {
    return { kept: "unitDiffers" };
  }
  const { caseName } = setting;
  return {
    others: listed.filter(
      (one) => caseName === undefined || !isSameCase(one.caseName!, caseName),
    ),
  };
}

/**
 * Why an Occasion's Case can't be changed, in words, where someone may look
 * for how: `counts` is what it fixed, `fresh` what its Type, `typeName`,
 * would fix today.
 */
export function caseKeptText(
  kept: CaseKept,
  typeName: string,
  counts: CountedIn & { unit: OccasionUnit },
  fresh: readonly FixedOccasionSetting[] = [],
) {
  switch (kept) {
    case "notPerOccasion":
      return `${caseKeptStart}: ${typeName} no longer gives a fresh amount each time.`;
    case "noCases":
      return `${caseKeptStart}: ${typeName} no longer has a choice of what it’s for.`;
    case "unitDiffers": {
      const [today] = fresh;
      const [was, now] = [dayCountOf(counts), dayCountOf(today ?? {})];
      const why =
        was && now
          ? `it counts ${dayCountText(was)}, and ${typeName} now counts ${dayCountText(now)}`
          : `it counts in ${countedIn[counts.unit]}, and ${typeName} now counts in ${today ? countedIn[today.unit] : "something else"}`;
      return `${caseKeptStart}: ${why}. To correct it, cancel its Time off and enter it again for something new.`;
    }
  }
}

/** Each unit, as a sentence says what leave counts in. */
export const countedIn = {
  days: "Working days",
  hours: "hours",
  weeks: "weeks",
  calendarDays: "calendar days",
} as const satisfies Record<OccasionUnit, string>;

/** An Adjustment in words: "Added 2 days: “A long journey”." */
export const occasionAdjustmentText = (
  { amount, reason }: Pick<OccasionAdjustment, "amount" | "reason">,
  unit: OccasionUnit,
) =>
  `${amount < 0 ? "Took away" : "Added"} ${countedText(amount, unit)}: “${reason}”.`;

/**
 * What an Occasion's Standing Time off counts, in words: "2 days taken · 1
 * day awaiting a decision", or "None taken".
 */
export const occasionTotalsText = ({
  unit,
  taken,
  booked,
  awaiting,
}: Pick<OccasionShown, "taken" | "booked" | "awaiting"> & {
  unit: OccasionUnit;
}) =>
  (
    [
      [taken, "taken"],
      [booked, "booked"],
      [awaiting, "awaiting a decision"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, how]) => `${countedText(count, unit)} ${how}`)
    .join(" · ") || "None taken";

/** A date two Deadlines are compared from. */
const exampleDate = "2027-03-10";

/**
 * Whether `deadline` leaves less time than `above`: it ends sooner, or on
 * the same day but to finish by where `above` is to start by.
 */
function isSooner(deadline: Deadline, above: Deadline) {
  const last = lastDayWithin(exampleDate, deadline);
  const lastAbove = lastDayWithin(exampleDate, above);
  return (
    last < lastAbove ||
    (last === lastAbove && deadline.by === "finish" && above.by === "start")
  );
}

/**
 * Where `gives` gives less than `above`, what the layer above gives, both
 * in `unit`, a phrase for each: its Allowance, no fixed amount being the
 * most a Type gives; a Deadline where `above` has none, or one that leaves
 * less time; and fewer Blocks. Nothing when it gives as much or more. A
 * note, never a refusal.
 */
export const occasionLessThan = (
  gives: OccasionAmount,
  above: OccasionAmount,
  unit: OccasionUnit,
): string[] => [
  ...allowanceLessThan(gives, above, unit),
  ...(gives.deadline === null
    ? []
    : above.deadline === null
      ? [`${deadlineText(gives.deadline)}, where it has no Deadline`]
      : isSooner(gives.deadline, above.deadline)
        ? [
            `${deadlineText(gives.deadline)}, not ${deadlineText(above.deadline)}`,
          ]
        : []),
  ...(gives.mostBlocks !== null &&
  (above.mostBlocks === null || gives.mostBlocks < above.mostBlocks)
    ? [`${blocksText(gives)}, not ${blocksText(above)}`]
    : []),
];

/** As `occasionLessThan`, of the Allowance alone. */
function allowanceLessThan(
  { allowance }: OccasionAmount,
  above: OccasionAmount,
  unit: OccasionUnit,
): string[] {
  if (allowance === null) return [];
  if (above.allowance === null) {
    return [`${amountText(allowance, unit)}, where it sets no fixed amount`];
  }
  return allowance < above.allowance
    ? [
        `${amountText(allowance, unit)}, not ${amountText(above.allowance, unit)}`,
      ]
    : [];
}

/** What pro-rating an Occasion's Allowance gives, as `oneDayProRateExample`. */
export const occasionProRateExample = (
  setting: Omit<Parameters<typeof oneDayProRateExample>[0], "on">,
) => oneDayProRateExample({ on: "on the Occasion’s date", ...setting });
