/**
 * The Time off form as its component and its action share it: its fields,
 * what each says when it's wrong, and what the action answers. Client-safe.
 */
import {
  type ArrivalFacts,
  type ArrivalKind,
  mostChildren,
} from "./arrivals.ts";
import type { EditPreview } from "./approval-steps.ts";
import type { CountedInRun, DayCount } from "./day-counts.ts";
import { isIsoDate } from "./days.ts";
import type { WorkerLeaveYears } from "./leave-year.ts";
import type { FixedOccasionSetting } from "./occasions.ts";
import {
  type ArrivalSetting,
  type Backdating,
  type Family,
  unitNames,
} from "./policies.ts";
import type { RollingOffered } from "./rolling-asking.ts";
import type {
  RuleEmployment,
  SchedulingPiece,
  SchedulingRule,
} from "./scheduling.ts";
import type { Uncounted } from "./uncounted.ts";
import type { Unit } from "./unit-facts.ts";

/** The form's fields. */
export const timeOffFields = [
  "typeId",
  "firstDay",
  "lastDay",
  "half",
  "from",
  "to",
  "arrival",
  "kind",
  "expectedDate",
  "actualDate",
  "children",
  "occasion",
  "occasionCase",
  "occasionDate",
  "reason",
] as const;

/** A field of the form, or `form` for an error of the whole. */
export type TimeOffField = (typeof timeOffFields)[number] | "form";

/**
 * One day's Half days, as the form sends them in `half`: all day, the
 * morning or the afternoon.
 */
export const oneDayHalves = ["all", "morning", "afternoon"] as const;
/** Where a range starts, in `from`: the morning or the afternoon. */
export const rangeStarts = ["morning", "afternoon"] as const;
/** Where a range ends, in `to`: at the end of the day or at midday. */
export const rangeEnds = ["end", "midday"] as const;

/** What a field says when it's wrong. */
export const timeOffMessages = {
  typeId: "Choose a Type",
  firstDay: "Give a first day",
  lastDay: "Give a last day",
  arrival: "Choose which Arrival it’s for",
  expectedDate: "Give the expected date",
  actualDate: "Give the date it happened, or none",
  children: "Give how many children, from 1 to 9",
  occasion: "Say which of these it’s for, or that it’s something new",
  occasionCase: "Say what it’s for",
  occasionDate: "Give the day it happens or began",
  /** To an Approver, deciding a request that changed since they opened it. */
  requestChanged:
    "Its dates or days have changed since you opened it. Check it and decide again.",
  /** To an Administrator overriding a step that doesn't name them. */
  reasonNeeded: "Give a reason.",
  /** To an Approver, approving what changed since they opened it. */
  occasionChanged: "What this is for has changed. Check it and decide again.",
} as const;

/** A new Arrival as the form holds it while it's filled in. */
export interface ArrivalDraft {
  kind: ArrivalKind;
  expectedDate: string;
  /** Its actual date, "" for none yet. */
  actualDate: string;
  children: string;
}

/** A new Arrival, nothing given yet but that it's a Birth of one child. */
export const emptyArrival: ArrivalDraft = {
  kind: "birth",
  expectedDate: "",
  actualDate: "",
  children: "1",
};

/** An Arrival as a form putting it right starts. */
export const arrivalDraftOf = (arrival: ArrivalFacts): ArrivalDraft => ({
  kind: arrival.kind,
  expectedDate: arrival.expectedDate,
  actualDate: arrival.actualDate ?? "",
  children: String(arrival.children),
});

/**
 * What `draft` makes of an Arrival, once its dates and number of
 * children are given; none before.
 */
export function arrivalFactsOf(draft: ArrivalDraft): ArrivalFacts | undefined {
  const children = Number(draft.children);
  if (
    !isIsoDate(draft.expectedDate) ||
    (draft.actualDate !== "" && !isIsoDate(draft.actualDate)) ||
    !Number.isInteger(children) ||
    children < 1 ||
    children > mostChildren
  ) {
    return undefined;
  }
  return {
    kind: draft.kind,
    expectedDate: draft.expectedDate,
    actualDate: draft.actualDate === "" ? null : draft.actualDate,
    children,
  };
}

/** "Which Arrival?"'s choice of a new one, as the form sends it. */
export const newArrivalChoice = "new";

/** "Is it for something already here?"'s choice of something new, as sent. */
export const newOccasionChoice = "new";

/** The most an Approver's reason for a decision may say. */
export const mostReasonCharacters = 500;

/** Who reads an Administrator's reason for an Approval override. */
export const overrideReasonHint = (workerName: string) =>
  `${workerName} will read it, as will everyone who sees the Time off.`;

/** A Type the form offers, with what its Effective Policy says of it. */
export interface OfferedType {
  id: string;
  name: string;
  family: Family;
  approval: boolean;
  backdating: Backdating;
  /** The unit its Effective Policy counts it in. */
  unit: Unit;
  /** Which days it counts, in calendar days: every day where missing. */
  dayCount?: DayCount;
  /**
   * What its Time off counts in by date, for no Arrival or Occasion, where
   * a closed Leave year counted otherwise than it does now.
   */
  countedRuns?: readonly CountedInRun[];
  /** Its Type's Category colour (`categoryColour`), as its days are drawn. */
  colour?: number;
  /** How its Effective Policy counts it per Arrival, when it does. */
  arrival?: ArrivalSetting;
  /**
   * How its Effective Policy counts it per Occasion, when it does, as a new
   * one would fix it: for each Case, in the Policy's order, or its one
   * amount alone, with no `caseName`.
   */
  occasion?: readonly FixedOccasionSetting[];
  /**
   * What the Worker has of it from the last 12 months that counts against
   * nothing, when it counts per Occasion and they have any.
   */
  uncounted?: Uncounted;
  /**
   * What new Time off of it is judged with, when its Effective Policy
   * counts it per Rolling period.
   */
  rolling?: RollingOffered;
  /**
   * Its Scheduling rules, when it has any, with the Worker's Standing
   * Time off of it around the Leave year, that new Time off is judged with.
   */
  scheduling?: {
    rules: readonly SchedulingRule[];
    pieces: readonly SchedulingPiece[];
    /** The Worker's Leave years, which its Requirements are judged in. */
    leaveYears: WorkerLeaveYears;
    /** The Worker's employment, and its Waiting period, which its Requirements are judged by. */
    employed: RuleEmployment;
    /** Which days it counts, in calendar days, by which its Blocks are measured. */
    dayCount: DayCount | undefined;
  };
}

/** A Type as the form's picker names it, with its unit: "Annual leave (in hours)". */
export const offeredTypeText = ({
  name,
  unit,
}: Pick<OfferedType, "name" | "unit">) =>
  `${name} (in ${unitNames[unit].toLowerCase()})`;

/**
 * What the action answers the form: saved, or refused, with each wrong
 * field's error (`form` for one that belongs to no field) and what was
 * sent. Deciding several at once saves, saying which of them weren't
 * decided (`undecided`), each in words. Previewing a change of a request's
 * dates saves nothing, saying what it would do to its steps (`editing`), and
 * giving what it worked that out from, for saving to send back (`shown`).
 */
export type TimeOffFormResult =
  | {
      intent: string;
      ok: true;
      undecided?: string[];
      editing?: EditPreview;
      shown?: string;
    }
  | {
      intent: string;
      errors: Partial<Record<TimeOffField, string>>;
      values: Record<string, string>;
    };

/**
 * The Type a form starts with: an Absence Type for days already gone, as
 * reporting yesterday's sickness is the usual case, otherwise a Leave
 * Type; the first offered when there's none of that Family.
 */
export function defaultTypeOf(
  types: readonly OfferedType[],
  firstDay: string,
  today: string,
): OfferedType | undefined {
  const family = firstDay !== "" && firstDay < today ? "absence" : "leave";
  return types.find((type) => type.family === family) ?? types[0];
}

/**
 * What becomes of Time off a Worker enters themself, by whether its Type
 * needs approval, as the form says it before it's sent.
 */
export const enteredText = (approval: boolean) =>
  approval
    ? "Goes to an Approver to approve or decline."
    : "Recorded straight away: nobody needs to approve it.";

/** The days Time off passes over (`passedOverText`), as the form says them. */
export const notCountedText = (passedOver: string) =>
  `Not counted: ${passedOver}`;
