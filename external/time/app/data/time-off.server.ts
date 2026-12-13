import { newId, type Author, type Result } from "@poc/db";
import {
  type TimeEvent,
  type TimeOffEvent,
  type TimeOffRecord,
  timeOffDetailTypes,
  timeSource,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import type { Viewable } from "@poc/fga";
import { addChange, readHistory } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type { Adjustment, StandingDay } from "../lib/balances.ts";
import { addDays, dayNumber, isoOf, partsOf } from "../lib/days.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import { ownChangeProblem, workerMay } from "../lib/own-time-off.ts";
import type { ClashingTimeOff } from "../lib/clash.ts";
import type { Family } from "../lib/policies.ts";
import type { TimeOffChange } from "../lib/time-off-history.ts";
import {
  correctedDays,
  countOpenAbsence,
  countTimeOff,
  type CountedDay,
  earliestFirstDay,
  halvesOn,
  mayBeOpen,
  type OpenStart,
  outsideEmployment,
  type OutsideEmployment,
  slotsOf,
  spanProblem,
  type StandingState,
  standingStates,
  startingState,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import { ulid } from "../lib/ulid.ts";
import {
  workingCalendarOf,
  type WorkingCalendar,
} from "../lib/working-days.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeData } from "./workers.server.ts";

/** Time off a Worker asks for: theirs, of a Type, over a span. */
export interface NewTimeOff extends TimeOffSpan {
  workerId: string;
  typeId: string;
}

/** Time off as the pages show it, with its Type's name and Family. */
export interface TimeOff {
  id: string;
  workerId: string;
  typeId: string;
  typeName: string;
  family: Family;
  state: TimeOffState;
  firstDay: string;
  /** Its last day, or `null` while it has no end date. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  /** The Working days it counts, or `null` while it has no end date. */
  days: number | null;
}

/** The other Time off new Time off would share a half day with. */
export interface OverlappingTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/**
 * What adding Time off did: gave it, or refused it, because Time holds no
 * such Worker (`workerNotFound`) or they're Archived (`workerArchived`);
 * their Effective Policy doesn't offer the Type (`typeNotOffered`); the
 * dates aren't a span (`notASpan`); it starts before the `earliest` day
 * its Type may be backdated to (`tooFarBack`); it counts no Working day
 * (`noWorkingDays`); it shares a half day with `other` Standing Time off
 * (`overlaps`); or a day of it falls before the Worker's Start date
 * (`beforeStartDate`) or after their Leaving date (`afterLeavingDate`).
 */
export type AddTimeOffResult =
  | Result<
      TimeOff,
      | "workerNotFound"
      | "workerArchived"
      | "typeNotOffered"
      | "notASpan"
      | "noWorkingDays"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/**
 * Days refused, for everyone, as they fall before the Worker's Start date
 * or after their Leaving date (`outsideEmployment`).
 */
export type OutsideEmploymentFailure =
  | { ok: false; failure: "beforeStartDate"; startDate: string }
  | { ok: false; failure: "afterLeavingDate"; leavingDate: string };

/**
 * Open Absence a Worker reports: theirs, of a Type, from a first day,
 * perhaps its afternoon, with no last day yet.
 */
export interface NewOpenAbsence {
  workerId: string;
  typeId: string;
  firstDay: string;
  startsAfternoon: boolean;
}

/**
 * What reporting Open Absence did: recorded it, with the Standing Time
 * off it has run into so far (`runsInto`), whose days it doesn't count; or
 * refused it as `AddTimeOffResult` does, or because its Type needs
 * approval or it starts after today (`notOpenable`), or the Worker has
 * Open Absence already (`alreadyOpen`). Only its first half day must be
 * free (ADR 0067), and only its first day must fall between the Start
 * date and the Leaving date: it counts nothing after the Leaving date.
 */
export type AddOpenAbsenceResult =
  | Result<
      TimeOff & { runsInto: OverlappingTimeOff[] },
      | "workerNotFound"
      | "workerArchived"
      | "typeNotOffered"
      | "notOpenable"
      | "alreadyOpen"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/** The last day given to a Worker's Open Absence, perhaps at midday. */
export interface OpenAbsenceEnd {
  id: string;
  workerId: string;
  lastDay: string;
  endsMorning: boolean;
}

/**
 * What ending Open Absence did: gave it its last day, or refused, as the
 * Worker has no such Time off (`notFound`); it isn't Open Absence
 * (`notAllowed`); the last day isn't one for its first (`notASpan`); it
 * would count no Working day (`noWorkingDays`); it would end inside or
 * past `other` Standing Time off (`overlaps`); or it would end after
 * today and the Worker's Leaving date both (`afterLeavingDate`).
 */
export type EndOpenAbsenceResult =
  | Result<TimeOff, "notFound" | "notAllowed" | "notASpan" | "noWorkingDays">
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/** Open Absence as it stands today: its days so far, and what it runs into. */
export interface OpenSoFar {
  /** The Working days it counts so far, through today. */
  soFar: number;
  /** The Standing Time off it runs into so far, whose days it doesn't count. */
  runsInto: OverlappingTimeOff[];
}

/** A change a Worker makes to their own Time off's dates. */
export interface OwnTimeOffChange extends TimeOffSpan {
  id: string;
  workerId: string;
}

/**
 * What a Worker's change to their own Time off did: changed it, or
 * refused it, because the Worker has no such Time off (`notFound`); they
 * may not change it (`notAllowed`); the dates aren't a span
 * (`notASpan`); they change nothing (`unchanged`); they add or move days
 * of Approved Leave, or give back days gone (`notGivingBack`); it would
 * start before the `earliest` day they could have entered it
 * (`tooFarBack`); it would count no Working day (`noWorkingDays`); it
 * would share a half day with `other` Standing Time off (`overlaps`); or
 * it would newly cover a day before the Start date or after the Leaving
 * date (`beforeStartDate`, `afterLeavingDate`).
 */
export type ChangeTimeOffResult =
  | Result<
      TimeOff,
      | "notFound"
      | "notAllowed"
      | "notASpan"
      | "unchanged"
      | "notGivingBack"
      | "noWorkingDays"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/**
 * What an Approver's correction of a Worker's Time off did: changed its
 * dates, its state staying, or refused it, because the Worker has no such
 * Time off (`notFound`); they're Archived and it would newly cover a day
 * (`onlyCutting`); it isn't Standing Time off with a last day
 * (`notAllowed`: Open Absence is ended, or its first day corrected,
 * instead); the dates aren't a span (`notASpan`); they change nothing
 * (`unchanged`); it would count no Working day (`noWorkingDays`); it
 * would share a half day with `other` Standing Time off (`overlaps`); or
 * it would newly cover a day before the Start date or after the Leaving
 * date (`beforeStartDate`, `afterLeavingDate`).
 */
export type CorrectTimeOffResult =
  | Result<
      TimeOff,
      | "notFound"
      | "onlyCutting"
      | "notAllowed"
      | "notASpan"
      | "unchanged"
      | "noWorkingDays"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/** A new first day an Approver gives a Worker's Open Absence. */
export interface OpenAbsenceStart {
  id: string;
  workerId: string;
  firstDay: string;
  startsAfternoon: boolean;
}

/**
 * What an Approver's correction of Open Absence's first day did: moved
 * it, still with no last day, or refused it, because the Worker has no
 * such Time off (`notFound`); it isn't Open Absence (`notAllowed`); it
 * would start after today (`notOpenable`); it starts there already
 * (`unchanged`); the Worker is Archived and it would newly cover a day
 * (`onlyCutting`); its new first half day is `other` Standing Time off's
 * (`overlaps`); or it would newly cover a day before the Start date
 * (`beforeStartDate`).
 */
export type CorrectOpenAbsenceResult =
  | Result<
      TimeOff,
      "notFound" | "notAllowed" | "notOpenable" | "unchanged" | "onlyCutting"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/** What rewriting Time off's dates did, as both kinds of change share it. */
type DatesResult =
  | Result<TimeOff, "notFound" | "notAllowed" | "unchanged" | "noWorkingDays">
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff };

/**
 * Why an Approver can't correct `timeOff` to `span`: it isn't Standing
 * with a last day (`notAllowed`), or the dates are its own (`unchanged`).
 */
function correctionProblem(
  timeOff: {
    state: TimeOffState;
    firstDay: string;
    lastDay: string | null;
    startsAfternoon: boolean;
    endsMorning: boolean;
  },
  span: TimeOffSpan,
) {
  if (
    timeOff.lastDay === null ||
    !(standingStates as readonly string[]).includes(timeOff.state)
  ) {
    return "notAllowed" as const;
  }
  const before = slotsOf({ ...timeOff, lastDay: timeOff.lastDay });
  const after = slotsOf(span);
  return before.from === after.from && before.to === after.to
    ? ("unchanged" as const)
    : undefined;
}

/**
 * What a Worker cancelling their own Time off did: cancelled it, or
 * refused, as they have no such Time off (`notFound`) or may not cancel
 * it (`notAllowed`).
 */
export type CancelTimeOffResult = Result<TimeOff, "notFound" | "notAllowed">;

/**
 * An Approver's decision on a Worker's request: approved, carrying no
 * reason, or declined, with an optional one.
 */
export type Decision =
  | { id: string; workerId: string; decision: "approved" }
  | { id: string; workerId: string; decision: "declined"; reason?: string };

/**
 * What deciding a request did: decided it, or refused, as the Worker has
 * no such Time off (`notFound`) or it isn't Requested (`notRequested`),
 * decided already or never needing it.
 */
export type DecideTimeOffResult = Result<TimeOff, "notFound" | "notRequested">;

/** A Requested request, with the days it counts, for its card. */
export interface RequestToDecide extends TimeOff {
  counted: { date: string; amount: number }[];
}

/**
 * The Account a Worker is on, for the clash their request makes: its name
 * ("Unknown account" when the Copy doesn't hold it), how many Workers in
 * use it has, them included, and its other Workers' Standing Time off.
 */
export interface AccountClashes {
  account: string;
  size: number;
  others: ClashingTimeOff[];
}

/** A Change in a Time off's History, `at` an ISO timestamp. */
export type TimeOffHistoryChange = TimeOffChange & { id: string };

/** A Worker as Time off's writes and pages need them. */
export interface TimeOffWorker {
  id: string;
  country: string;
  accountId: string | null;
  archived: boolean;
  /** Their first day employed, from which their Entitlements run. */
  startDate: string;
  /** Their last day employed, if one is set: their Entitlements run to it. */
  leavingDate: string | null;
}

/**
 * How new Time off is entered: by its Worker, or, `recording`, by an
 * Approver for them, unbound by the Type's backdating limit, and Leave
 * needing approval Approved as recorded.
 */
export interface RecordingOptions {
  recording?: boolean;
}

/**
 * A Worker off on a day: a day their Standing Time off counts, and which
 * half, `null` for all day.
 */
export interface DayOff {
  date: string;
  workerId: string;
  workerName: string;
  timeOffId: string;
  typeId: string;
  typeName: string;
  state: StandingState;
  half: "morning" | "afternoon" | null;
}

/** What Time's pages read and write of Time off. */
export interface TimeOffData {
  /**
   * The Worker with `workerId` and their Effective Policy, resolved now
   * from the Policies in use, or none when Time doesn't hold them.
   */
  workerPolicy(
    workerId: string,
  ): Promise<{ worker: TimeOffWorker; policy: EffectivePolicy } | undefined>;
  /**
   * The Worker with `workerId`'s Standing Time off touching `from` to `to`,
   * by first day, with its Type: Open Absence too.
   */
  standingTimeOff(
    workerId: string,
    from: string,
    to: string,
  ): Promise<TimeOff[]>;
  /**
   * Each counted day, from `from` to `to`, of the Worker with `workerId`'s
   * Standing Time off, by date, with its Type and state: what their
   * Balances are worked out from (ADR 0069). Open Absence's days since its
   * last write, through `today`, are worked out now (ADR 0066).
   */
  standingDays(
    workerId: string,
    from: string,
    to: string,
    today: string,
  ): Promise<StandingDay[]>;
  /**
   * Each day from `from` to `to` that Standing Time off of a Worker in use
   * among `managed` (`"all"` for every Worker) counts, by date then the
   * Worker's name: the days it has counted, and an Open Absence's Working
   * days after those up to `today`, except a day the Worker's other Time
   * off holds.
   */
  offAmong(
    managed: Viewable,
    from: string,
    to: string,
    today: string,
  ): Promise<DayOff[]>;
  /**
   * Every Adjustment to the Worker with `workerId`'s Entitlements, of every
   * Type and Leave year, oldest first: what their Balances add up.
   */
  adjustments(workerId: string): Promise<Adjustment[]>;
  /**
   * Adds Time off the Worker enters themself, on `today`, by the User, as
   * Requested when its Type needs approval and Recorded when it doesn't,
   * with a row per Working day it counts, its Added Change and `Time off
   * added` in the outbox, drained once it commits. Refused as
   * `AddTimeOffResult` says. Takes the Worker's advisory lock.
   */
  addTimeOff(
    input: NewTimeOff,
    today: string,
    options?: RecordingOptions,
  ): Promise<AddTimeOffResult>;
  /**
   * Records Open Absence the Worker reports themself, on `today`, by the
   * User: Recorded at once, with a row per Working day it counts through
   * today, less those of the Standing Time off it runs into, its Added
   * Change and `Time off added` in the outbox, `days` null in both.
   * Refused as `AddOpenAbsenceResult` says. Takes the Worker's advisory
   * lock, under which it checks there's no other Open Absence and its
   * first half day is free.
   */
  addOpenAbsence(
    input: NewOpenAbsence,
    today: string,
    options?: RecordingOptions,
  ): Promise<AddOpenAbsenceResult>;
  /**
   * Gives the Worker's Open Absence its last day, on `today`, by the User:
   * its rows written through today are kept, the rest of its days counted
   * now, and those past its last day deleted; with its Edited Change and
   * `Time off changed` in the outbox. Refused as `EndOpenAbsenceResult`
   * says. Takes the Worker's advisory lock.
   */
  endOpenAbsence(
    input: OpenAbsenceEnd,
    today: string,
  ): Promise<EndOpenAbsenceResult>;
  /**
   * The Worker with `workerId`'s Time off with `id`, in any state, with
   * its History newest first, or none when they have no such Time off.
   */
  ownTimeOff(
    workerId: string,
    id: string,
    today: string,
  ): Promise<
    | {
        timeOff: TimeOff;
        history: TimeOffHistoryChange[];
        /** For Standing Open Absence, how it stands today. */
        open?: OpenSoFar;
      }
    | undefined
  >;
  /**
   * The Worker with `workerId`'s Declined and Cancelled Time off touching
   * `from` to `to`, by first day.
   */
  declinedAndCancelled(
    workerId: string,
    from: string,
    to: string,
  ): Promise<TimeOff[]>;
  /**
   * Changes the dates of Time off the Worker changes themself, on `today`,
   * by the User, as `workerMay` lets them: its state stays, its counted
   * days are rewritten (`correctedDays`), with its Edited Change and `Time
   * off changed` in the outbox, whose `before` holds what it was. Refused
   * as `ChangeTimeOffResult` says. Takes the Worker's advisory lock.
   */
  changeOwnTimeOff(
    input: OwnTimeOffChange,
    today: string,
  ): Promise<ChangeTimeOffResult>;
  /**
   * Corrects the dates of the Worker's Standing Time off, as an Approver,
   * on `today`, by the User, days gone included: its state stays, rows of
   * days still covered are kept, days newly covered counted by the
   * calendar now and the rest deleted (`correctedDays`), with its Edited
   * Change and `Time off changed` in the outbox, whose `before` holds what
   * it was. Refused as `CorrectTimeOffResult` says. Takes the Worker's
   * advisory lock.
   */
  correctTimeOff(
    input: OwnTimeOffChange,
    today: string,
  ): Promise<CorrectTimeOffResult>;
  /**
   * Moves the first day of the Worker's Open Absence, as an Approver, on
   * `today`, by the User, days gone included: it stays Recorded with no
   * last day; rows of days still covered are kept, days newly covered
   * through its last write counted by the calendar now, less those of the
   * Time off it runs into, and the rest deleted; with its Edited Change and
   * `Time off changed` in the outbox. Only its new first half day must be
   * free (ADR 0067). Refused as `CorrectOpenAbsenceResult` says. Takes the
   * Worker's advisory lock.
   */
  correctOpenAbsence(
    input: OpenAbsenceStart,
    today: string,
  ): Promise<CorrectOpenAbsenceResult>;
  /**
   * Cancels the Worker's Approved or Recorded Time off, as an Approver, at
   * any time, on `today`, by the User, with an optional `reason`, kept in
   * its History and its Event: as `cancelOwnTimeOff` does, whatever the
   * Type's backdating. A Requested request is declined, not cancelled
   * (`notAllowed`). An Archived Worker's may be cancelled. Takes the
   * Worker's advisory lock.
   */
  cancelTimeOff(
    input: { id: string; workerId: string; reason?: string },
    today: string,
  ): Promise<CancelTimeOffResult>;
  /**
   * Cancels, or withdraws, Time off the Worker cancels themself, on
   * `today`, by the User, as `workerMay` lets them: its counted days stay,
   * frozen, and its days are free again (Open Absence ends today, its
   * days written through today first); with its Edited Change and `Time
   * off changed` in the outbox, whose `before` holds its old state.
   * Refused as `CancelTimeOffResult` says. Takes the Worker's advisory
   * lock.
   */
  cancelOwnTimeOff(
    input: { id: string; workerId: string },
    today: string,
  ): Promise<CancelTimeOffResult>;
  /**
   * Decides the Worker's Requested request, as an Approver, on `today`,
   * by the User:
   * once, to Approved or Declined, whether or not its dates have passed.
   * Its counted days stay, with its Edited Change, a decline's reason in
   * it, and `Time off changed` in the outbox, whose `before` holds
   * `requested`. Who may decide is the caller's to ask (`can_decide_time`).
   * Refused as `DecideTimeOffResult` says. Takes the Worker's advisory
   * lock.
   */
  decideTimeOff(input: Decision, today: string): Promise<DecideTimeOffResult>;
  /**
   * The Worker with `workerId`'s Requested requests, by first day, each
   * with the days it counts: the requests an Approver decides.
   */
  requestsToDecide(workerId: string): Promise<RequestToDecide[]>;
  /**
   * The Account of the Worker with `workerId`, and its other Workers in
   * use's Standing Time off counting any of `dates`, Requested included,
   * by the days it counts among them: an Open Absence counts those from
   * its first day to `today`. None for an Unallocated Worker, or one Time
   * doesn't hold.
   */
  accountClashes(
    workerId: string,
    dates: readonly string[],
    today: string,
  ): Promise<AccountClashes | undefined>;
}

/** Each route's `TimeOffData`, which the root middleware sets for the request. */
export const timeOffDataContext = createContext<TimeOffData>();

/** A `time_off` row's columns, as a write gives them back. */
export const writtenColumns = [
  "id",
  "workerId",
  "typeId",
  "state",
  "firstDay",
  "lastDay",
  "startsAfternoon",
  "endsMorning",
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** A `time_off` row as a write gives it back. */
export interface WrittenTimeOff {
  id: string;
  workerId: string;
  typeId: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  version: number;
  updatedAt: Date;
  updatedBy: Author;
}

/** Time off as its Events carry it, whole, with the days it counts. */
function timeOffRecordOf(
  row: WrittenTimeOff,
  days: number | null,
): TimeOffRecord {
  return {
    id: row.id,
    workerId: row.workerId,
    typeId: row.typeId,
    state: row.state,
    firstDay: row.firstDay,
    lastDay: row.lastDay,
    startsAfternoon: row.startsAfternoon,
    endsMorning: row.endsMorning,
    days,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
  };
}

/** The fields Time off's Changes hold: Type, state, dates, Half days and days. */
const changeFields = (row: WrittenTimeOff, days: number | null) => ({
  id: row.id,
  version: row.version,
  typeId: row.typeId,
  state: row.state,
  firstDay: row.firstDay,
  lastDay: row.lastDay,
  startsAfternoon: row.startsAfternoon,
  endsMorning: row.endsMorning,
  days,
});

/** A written row's span, its dates and Half days. */
const spanOf = ({
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
}: WrittenTimeOff) => ({ firstDay, lastDay, startsAfternoon, endsMorning });

/** The total of counted days. */
const totalOf = (days: readonly { amount: number }[]) =>
  days.reduce((total, { amount }) => total + amount, 0);

/**
 * How the Worker's Effective Policy backdates the Type with `typeId`, or
 * `undefined` when it doesn't offer it any more.
 */
const backdatingOf = (policy: EffectivePolicy, typeId: string) =>
  policy.types.find(({ type }) => type.id === typeId)?.settings.backdating;

/** `outsideEmployment`'s problem as a write's failure. */
const outsideFailure = (
  outside: OutsideEmployment,
): OutsideEmploymentFailure =>
  outside.problem === "beforeStartDate"
    ? { ok: false, failure: "beforeStartDate", startDate: outside.startDate }
    : {
        ok: false,
        failure: "afterLeavingDate",
        leavingDate: outside.leavingDate,
      };

/** Whether `error` is the exclusion constraint refusing an overlap. */
const isOverlap = (error: unknown) =>
  error instanceof Error &&
  "constraint" in error &&
  error.constraint === "time_off_no_overlap";

/** Whether `error` is the partial unique index refusing a second Open Absence. */
const isOpenTaken = (error: unknown) =>
  error instanceof Error &&
  "constraint" in error &&
  error.constraint === "time_off_open_key";

/** The half-day slot `firstDay` starts at, in its afternoon or not. */
const firstSlotOf = (firstDay: string, startsAfternoon: boolean) =>
  dayNumber(firstDay) * 2 + (startsAfternoon ? 1 : 0);

/**
 * The Worker's Working days over the calendar years `from` to `to` touch,
 * read on `on`, or none when Time doesn't hold them.
 */
export async function calendarFor(
  on: Kysely<DB>,
  workerId: string,
  from: string,
  to: string,
): Promise<WorkingCalendar | undefined> {
  const years = [];
  for (let year = partsOf(from).year; year <= partsOf(to).year; year++) {
    years.push(year);
  }
  const input = await createTimeData(on).workingCalendarInput(workerId, years);
  return input && workingCalendarOf(input);
}

/** The counted days of the Time off with `id`, as numbers. */
export async function countedOf(
  on: Kysely<DB>,
  id: string,
): Promise<CountedDay[]> {
  return (
    await on
      .selectFrom("timeOffDays")
      .select(["date", "amount"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date, amount }) => ({ date, amount: Number(amount) }));
}

/**
 * The Worker's Standing Time off with an end date touching `from` to
 * `to`, other than `except`, by first day: what Open Absence over those
 * days runs into, and doesn't count.
 */
async function standingWithin(
  on: Kysely<DB>,
  workerId: string,
  from: string,
  to: string,
  except?: string,
): Promise<OverlappingTimeOff[]> {
  return on
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select([
      "timeOff.id",
      "types.name as typeName",
      "timeOff.state",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "timeOff.startsAfternoon",
      "timeOff.endsMorning",
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", standingStates)
    .where("timeOff.lastDay", "is not", null)
    .where("timeOff.firstDay", "<=", to)
    .where("timeOff.lastDay", ">=", from)
    .$if(except !== undefined, (query) =>
      query.where("timeOff.id", "!=", except!),
    )
    .orderBy("timeOff.firstDay")
    .execute();
}

/** Spans of Time off that has an end date. */
const spansOf = (pieces: readonly OverlappingTimeOff[]): TimeOffSpan[] =>
  pieces.flatMap((piece) =>
    piece.lastDay === null ? [] : [{ ...piece, lastDay: piece.lastDay }],
  );

/**
 * The Worker's Standing Open Absence, if any, with the days it counts
 * since its last write through `today`, or through their Leaving date when
 * that's earlier, as their Copy holds it: Open Absence counts nothing after
 * it. By the calendar now, less the days of the Time off it runs into (ADR
 * 0066), and what it runs into so far.
 */
const openSince = async (on: Kysely<DB>, workerId: string, today: string) => {
  const open = await on
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .select([
      "timeOff.id",
      "timeOff.typeId",
      "timeOff.firstDay",
      "timeOff.startsAfternoon",
      "timeOff.countedTo",
      "workerCopies.leavingDate",
      (eb) =>
        eb
          .selectFrom("timeOffDays")
          .select((days) => days.fn.max("date").as("lastCounted"))
          .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
          .as("lastCounted"),
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "=", "recorded")
    .where("timeOff.lastDay", "is", null)
    .executeTakeFirst();
  if (!open) return undefined;
  const runsInto = await standingWithin(
    on,
    workerId,
    open.firstDay,
    today,
    open.id,
  );
  const through = countedThrough(today, open.leavingDate);
  const since = open.countedTo ?? open.lastCounted;
  const from = since === null ? open.firstDay : addDays(since, 1);
  let days: CountedDay[] = [];
  if (from <= through) {
    const calendar = await calendarFor(on, workerId, open.firstDay, through);
    days = calendar
      ? countOpenAbsence(
          calendar,
          open,
          through,
          spansOf(runsInto),
        ).days.filter(({ date }) => date >= from)
      : [];
  }
  return { open, runsInto, days };
};

/**
 * The last day Open Absence counts through on `today`: today, or the
 * Leaving date `leavingDate` when that's earlier.
 */
const countedThrough = (today: string, leavingDate: string | null) =>
  leavingDate !== null && leavingDate < today ? leavingDate : today;

/**
 * Writes the Worker's Standing Open Absence, if any, up to `today` in
 * `trx`, by the calendar as it stands: its days since its last write get
 * their rows, and it's counted to today (ADR 0066). No Change and no
 * Event: it's what a read would have worked out. Call it under the
 * Worker's lock (`lockWorker`), before a calendar change is applied.
 */
export async function writeOpenAbsence(
  trx: Transaction<DB>,
  workerId: string,
  today: string,
): Promise<void> {
  const since = await openSince(trx, workerId, today);
  if (!since) return;
  if (since.days.length > 0) {
    await trx
      .insertInto("timeOffDays")
      .values(
        since.days.map(({ date, amount }) => ({
          timeOffId: since.open.id,
          date,
          amount: String(amount),
        })),
      )
      .execute();
  }
  if (since.open.countedTo === null || since.open.countedTo < today) {
    await trx
      .updateTable("timeOff")
      .set({ countedTo: today })
      .where("id", "=", since.open.id)
      .execute();
  }
}

/**
 * Adds the Edited Change `by` made to Time off, from `before` to `after`,
 * with its `reason`, if any, and `Time off changed` in the outbox, whose
 * `before` holds what the Change's does (ADR 0019).
 */
export async function announceChanged(
  trx: Transaction<DB>,
  by: Author,
  {
    before,
    beforeDays,
    after,
    afterDays,
    typeName,
    reason,
  }: {
    before: WrittenTimeOff;
    beforeDays: number | null;
    after: WrittenTimeOff;
    afterDays: number | null;
    typeName: string;
    reason?: string;
  },
): Promise<void> {
  const changedBefore = await addChange(trx, {
    record: "time-off",
    kind: "edited",
    by,
    ...(reason ? { reason } : {}),
    before: changeFields(before, beforeDays),
    after: changeFields(after, afterDays),
  });
  await addToOutbox(trx, {
    source: timeSource,
    detailType: timeOffDetailTypes.changed,
    detail: {
      id: newId(),
      by,
      timeOff: timeOffRecordOf(after, afterDays),
      ...(changedBefore ? { before: changedBefore } : {}),
      ...(reason ? { reason } : {}),
      typeName,
    },
  } satisfies TimeOffEvent);
}

/**
 * Time's Time off, read and written as `author`, whom writes record as
 * their Author. Each write adds its Change and its Event in its own
 * transaction, and drains the outbox to `publisher` once it commits
 * (ADR 0044).
 */
export function createTimeOffData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): TimeOffData {
  const policies = createPoliciesData(db, author, publisher);

  /**
   * The Standing Time off of `workerId` sharing a half day with the slots
   * `from` to `to` (`slotsOf`), in `trx`: with an end date, by its slots;
   * an Open Absence, by its days to `today`, the days it holds so far.
   */
  const overlapping = (
    trx: Kysely<DB>,
    workerId: string,
    { from, to }: { from: number; to: number },
    today: string,
    except?: string,
    held?: { from: number; to: number },
  ) => {
    const wanted = sql`int4range(${from}::int, ${to}::int, '[]')`;
    // Open Absence may have run into the slots `except` held already: only
    // those newly covered must be free of it.
    const fresh = (
      held
        ? [
            { from, to: Math.min(to, held.from - 1) },
            { from: Math.max(from, held.to + 1), to },
          ]
        : [{ from, to }]
    ).filter((piece) => piece.from <= piece.to);
    return trx
      .selectFrom("timeOff")
      .innerJoin("types", "types.id", "timeOff.typeId")
      .select([
        "timeOff.id",
        "types.name as typeName",
        "timeOff.state",
        "timeOff.firstDay",
        "timeOff.lastDay",
        "timeOff.startsAfternoon",
        "timeOff.endsMorning",
      ])
      .where("timeOff.workerId", "=", workerId)
      .where("timeOff.state", "in", standingStates)
      .$if(except !== undefined, (query) =>
        query.where("timeOff.id", "!=", except!),
      )
      .where((eb) =>
        eb.or([
          eb.and([
            eb("timeOff.lastDay", "is not", null),
            eb(sql`time_off.slots`, "&&", wanted),
          ]),
          eb.and([
            eb("timeOff.lastDay", "is", null),
            eb.or(
              fresh.map((piece) =>
                eb(
                  sql`int4range(
                    (time_off.first_day - date '1970-01-01') * 2 + time_off.starts_afternoon::int,
                    (${today}::date - date '1970-01-01') * 2 + 1,
                    '[]'
                  )`,
                  "&&",
                  sql`int4range(${piece.from}::int, ${piece.to}::int, '[]')`,
                ),
              ),
            ),
          ]),
        ]),
      )
      .orderBy("timeOff.firstDay")
      .executeTakeFirst();
  };

  /** Time off as the pages show it, with its Type and counted days. */
  const timeOffQuery = (on: Kysely<DB>) =>
    on
      .selectFrom("timeOff")
      .innerJoin("types", "types.id", "timeOff.typeId")
      .select((eb) => [
        "timeOff.id",
        "timeOff.workerId",
        "timeOff.typeId",
        "types.name as typeName",
        "types.family",
        "timeOff.state",
        "timeOff.firstDay",
        "timeOff.lastDay",
        "timeOff.startsAfternoon",
        "timeOff.endsMorning",
        eb
          .selectFrom("timeOffDays")
          .select((days) => days.fn.sum<string>("amount").as("days"))
          .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
          .as("days"),
      ]);

  /** A row of `timeOffQuery` as a `TimeOff`. */
  const timeOffOf = ({
    days,
    ...row
  }: {
    days: string | null;
  } & Omit<TimeOff, "days">): TimeOff => ({
    ...row,
    days: row.lastDay === null ? null : Number(days ?? 0),
  });

  /** The Worker's Time off in `states` touching `from` to `to`. */
  const timeOffTouching = async (
    workerId: string,
    from: string,
    to: string,
    states: readonly TimeOffState[],
  ) => {
    const rows = await timeOffQuery(db)
      .where("timeOff.workerId", "=", workerId)
      .where("timeOff.state", "in", states)
      .where("timeOff.firstDay", "<=", to)
      .where((eb) =>
        eb.or([
          eb("timeOff.lastDay", "is", null),
          eb("timeOff.lastDay", ">=", from),
        ]),
      )
      .orderBy("timeOff.firstDay")
      .orderBy("timeOff.id")
      .execute();
    return rows.map(timeOffOf);
  };

  /**
   * The row of the Worker's Time off with `id`, locked until `trx` ends,
   * or none when they have no such Time off.
   */
  const lockedRow = (
    trx: Transaction<DB>,
    { id, workerId }: { id: string; workerId: string },
  ) =>
    trx
      .selectFrom("timeOff")
      .select(writtenColumns)
      .where("id", "=", id)
      .where("workerId", "=", workerId)
      .forUpdate()
      .executeTakeFirst();

  /**
   * Counts into the Worker's Open Absence, if any, the days of `freed`
   * through its last write that other Time off no longer holds, by the
   * calendar now, once that Time off is cut or cancelled in `trx`: days it
   * ran into and didn't count, which are its own again (ADR 0067), up to
   * the Worker's Leaving date. Days since its last write are worked out on
   * read already.
   */
  const giveBackToOpen = async (
    trx: Transaction<DB>,
    workerId: string,
    freed: TimeOffSpan,
  ) => {
    const open = await trx
      .selectFrom("timeOff")
      .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
      .select([
        "timeOff.id",
        "timeOff.firstDay",
        "timeOff.startsAfternoon",
        "timeOff.countedTo",
        "workerCopies.leavingDate",
        (eb) =>
          eb
            .selectFrom("timeOffDays")
            .select((days) => days.fn.max("date").as("lastCounted"))
            .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
            .as("lastCounted"),
      ])
      .where("timeOff.workerId", "=", workerId)
      .where("timeOff.state", "=", "recorded")
      .where("timeOff.lastDay", "is", null)
      .executeTakeFirst();
    const writtenTo = open && (open.countedTo ?? open.lastCounted);
    if (!open || !writtenTo) return;
    const from =
      freed.firstDay > open.firstDay ? freed.firstDay : open.firstDay;
    // Open Absence counts nothing after the Leaving date.
    const through = countedThrough(writtenTo, open.leavingDate);
    const to = freed.lastDay < through ? freed.lastDay : through;
    if (from > to) return;
    const calendar = await calendarFor(trx, workerId, open.firstDay, writtenTo);
    if (!calendar) return;
    const others = await standingWithin(
      trx,
      workerId,
      open.firstDay,
      writtenTo,
      open.id,
    );
    const counted = new Map(
      (await countedOf(trx, open.id)).map(({ date, amount }) => [date, amount]),
    );
    const owed = countOpenAbsence(
      calendar,
      open,
      writtenTo,
      spansOf(others),
    ).days.filter(
      ({ date, amount }) =>
        date >= from && date <= to && (counted.get(date) ?? 0) < amount,
    );
    for (const { date, amount } of owed) {
      await trx
        .insertInto("timeOffDays")
        .values({ timeOffId: open.id, date, amount: String(amount) })
        .onConflict((oc) =>
          oc
            .columns(["timeOffId", "date"])
            .doUpdateSet({ amount: String(amount) }),
        )
        .execute();
    }
  };

  /**
   * Gives the Worker's Time off `was` the dates of `input`, on `today`,
   * when `refusal`, asked of its row once locked, has none: its state
   * stays, its counted days are rewritten (`correctedDays`), with its
   * Edited Change and `Time off changed` in the outbox. Takes the Worker's
   * advisory lock.
   */
  const rewriteDates = async (
    input: OwnTimeOffChange,
    today: string,
    was: TimeOff,
    calendar: WorkingCalendar,
    refusal: (before: WrittenTimeOff) => "notAllowed" | "unchanged" | undefined,
  ): Promise<DatesResult> => {
    const refusedOverlap = async (trx: Kysely<DB>) => {
      const other = await overlapping(
        trx,
        input.workerId,
        slotsOf(input),
        today,
        input.id,
        was.lastDay === null
          ? undefined
          : slotsOf({ ...was, lastDay: was.lastDay }),
      );
      return other
        ? ({ ok: false, failure: "overlaps", other } as const)
        : undefined;
    };

    let announced = false;
    let result: DatesResult;
    try {
      result = await db
        .transaction()
        .execute(async (trx): Promise<DatesResult> => {
          await lockWorker(trx, input.workerId);
          const before = await lockedRow(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // What it was may have changed since it was read: ask again.
          const refused = refusal(before);
          if (refused) return { ok: false, failure: refused };
          if (before.lastDay === null) {
            return { ok: false, failure: "notAllowed" };
          }
          const overlap = await refusedOverlap(trx);
          if (overlap) return overlap;
          const counted = await countedOf(trx, before.id);
          const corrected = correctedDays(
            { ...before, lastDay: before.lastDay },
            counted,
            input,
            calendar,
          );
          if (corrected.total === 0) {
            return { ok: false, failure: "noWorkingDays" };
          }
          const after = await trx
            .updateTable("timeOff")
            .set({
              firstDay: input.firstDay,
              lastDay: input.lastDay,
              startsAfternoon: input.startsAfternoon,
              endsMorning: input.endsMorning,
              version: sql<number>`version + 1`,
              updatedAt: sql<Date>`now()`,
              updatedBy: author,
            })
            .where("id", "=", before.id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          await trx
            .deleteFrom("timeOffDays")
            .where("timeOffId", "=", before.id)
            .execute();
          await trx
            .insertInto("timeOffDays")
            .values(
              corrected.days.map(({ date, amount }) => ({
                timeOffId: before.id,
                date,
                amount: String(amount),
              })),
            )
            .execute();
          await giveBackToOpen(trx, input.workerId, {
            ...before,
            lastDay: before.lastDay,
          });
          await announceChanged(trx, author, {
            before,
            beforeDays: totalOf(counted),
            after,
            afterDays: corrected.total,
            typeName: was.typeName,
          });
          announced = true;
          return {
            ok: true,
            value: { ...was, ...spanOf(after), days: corrected.total },
          };
        });
    } catch (error) {
      // The constraint backs up the check above: name what it clashed with.
      if (!isOverlap(error)) throw error;
      const overlap = await refusedOverlap(db);
      if (!overlap) throw error;
      return overlap;
    }
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  };

  /**
   * Cancels the Worker's Time off `was`, on `today`, by the User, with
   * `reason` if given, when `allowed`, asked of its row once locked: its
   * counted days stay, frozen, and its days are free again. Open Absence
   * is given today as its last day, its days written through today first.
   * With its Edited Change and `Time off changed` in the outbox, whose
   * `before` holds its old state. Takes the Worker's advisory lock.
   */
  const writeCancel = async (
    input: { id: string; workerId: string },
    today: string,
    was: TimeOff,
    allowed: (before: WrittenTimeOff) => boolean,
    reason?: string,
  ): Promise<CancelTimeOffResult> => {
    let announced = false;
    const result = await db
      .transaction()
      .execute(async (trx): Promise<CancelTimeOffResult> => {
        await lockWorker(trx, input.workerId);
        const before = await lockedRow(trx, input);
        if (!before) return { ok: false, failure: "notFound" };
        if (!allowed(before)) return { ok: false, failure: "notAllowed" };
        let days = was.days;
        let lastDay = before.lastDay;
        if (before.lastDay === null) {
          // Open Absence can't stand Cancelled with no last day: it ends
          // today, its days written through today, then frozen.
          const since = await openSince(trx, input.workerId, today);
          const fresh = since?.open.id === before.id ? since.days : [];
          if (fresh.length > 0) {
            await trx
              .insertInto("timeOffDays")
              .values(
                fresh.map(({ date, amount }) => ({
                  timeOffId: before.id,
                  date,
                  amount: String(amount),
                })),
              )
              .execute();
          }
          days = totalOf(await countedOf(trx, before.id));
          lastDay = today < before.firstDay ? before.firstDay : today;
        }
        const after = await trx
          .updateTable("timeOff")
          .set({
            state: "cancelled",
            lastDay,
            countedTo: null,
            version: sql<number>`version + 1`,
            updatedAt: sql<Date>`now()`,
            updatedBy: author,
          })
          .where("id", "=", before.id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        if (before.lastDay !== null) {
          await giveBackToOpen(trx, input.workerId, {
            ...before,
            lastDay: before.lastDay,
          });
        }
        await announceChanged(trx, author, {
          before,
          beforeDays: before.lastDay === null ? null : days,
          after,
          afterDays: days,
          typeName: was.typeName,
          ...(reason ? { reason } : {}),
        });
        announced = true;
        return {
          ok: true,
          value: { ...was, ...spanOf(after), state: after.state, days },
        };
      });
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  };

  const data: TimeOffData = {
    async workerPolicy(workerId) {
      if (!ulid.test(workerId)) return undefined;
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select([
          "workerCopies.id",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.archived",
          "workerCopies.startDate",
          "workerCopies.leavingDate",
          "accountCopies.archived as accountArchived",
        ])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker) return undefined;
      const [inUse, types] = await Promise.all([
        policies.policiesInUse(),
        policies.listTypes(),
      ]);
      const { accountArchived, ...rest } = worker;
      return {
        worker: rest,
        policy: effectivePolicy({
          policies: inUse,
          types,
          worker: rest,
          accountArchived: accountArchived ?? false,
        }),
      };
    },

    standingTimeOff(workerId, from, to) {
      return timeOffTouching(workerId, from, to, standingStates);
    },

    declinedAndCancelled(workerId, from, to) {
      return timeOffTouching(workerId, from, to, ["declined", "cancelled"]);
    },

    async ownTimeOff(workerId, id, today) {
      if (!ulid.test(id)) return undefined;
      const row = await timeOffQuery(db)
        .where("timeOff.id", "=", id)
        .where("timeOff.workerId", "=", workerId)
        .executeTakeFirst();
      if (!row) return undefined;
      const { changes } = await readHistory(db, {
        record: "time-off",
        id,
        size: 100,
      });
      const timeOff = timeOffOf(row);
      const since =
        timeOff.lastDay === null && timeOff.state === "recorded"
          ? await openSince(db, workerId, today)
          : undefined;
      return {
        timeOff,
        ...(since && since.open.id === id
          ? {
              open: {
                soFar: Number(row.days ?? 0) + totalOf(since.days),
                runsInto: since.runsInto,
              },
            }
          : {}),
        history: changes.map((change) => ({
          id: change.id,
          kind: change.kind,
          by: change.by,
          at: change.at.toISOString(),
          before: change.before,
          after: change.after,
          ...(change.reason ? { reason: change.reason } : {}),
        })),
      };
    },

    async changeOwnTimeOff(input, today) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const backdating = backdatingOf(found.policy, was.typeId);
      const problem = ownChangeProblem(was, input, backdating, today);
      if (problem?.problem === "tooFarBack") {
        return { ok: false, failure: "tooFarBack", earliest: problem.earliest };
      }
      if (problem) return { ok: false, failure: problem.problem };
      if (was.lastDay === null) return { ok: false, failure: "notAllowed" };
      const outside = outsideEmployment(input, found.worker, {
        firstDay: was.firstDay,
        lastDay: was.lastDay,
      });
      if (outside) return outsideFailure(outside);
      const calendar = await calendarFor(
        db,
        input.workerId,
        was.firstDay < input.firstDay ? was.firstDay : input.firstDay,
        was.lastDay > input.lastDay ? was.lastDay : input.lastDay,
      );
      if (!calendar) return { ok: false, failure: "notFound" };

      return rewriteDates(input, today, was, calendar, (before) =>
        ownChangeProblem(before, input, backdating, today) ||
        before.lastDay === null
          ? "notAllowed"
          : undefined,
      );
    },

    async correctTimeOff(input, today) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const problem = correctionProblem(was, input);
      if (problem) return { ok: false, failure: problem };
      // An Archived Worker's Time off may be cut, never newly cover a day.
      if (found.worker.archived && was.lastDay !== null) {
        const before = slotsOf({ ...was, lastDay: was.lastDay });
        const after = slotsOf(input);
        if (after.from < before.from || after.to > before.to) {
          return { ok: false, failure: "onlyCutting" };
        }
      }
      // Days it already covers outside the Worker's dates stay; it can't
      // newly cover any.
      const outside = outsideEmployment(input, found.worker, {
        firstDay: was.firstDay,
        lastDay: was.lastDay ?? was.firstDay,
      });
      if (outside) return outsideFailure(outside);
      const calendar = await calendarFor(
        db,
        input.workerId,
        was.firstDay < input.firstDay ? was.firstDay : input.firstDay,
        was.lastDay! > input.lastDay ? was.lastDay! : input.lastDay,
      );
      if (!calendar) return { ok: false, failure: "notFound" };
      return rewriteDates(input, today, was, calendar, (before) =>
        correctionProblem(before, input),
      );
    },

    async correctOpenAbsence(input, today) {
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const { worker } = found;
      const was = current.timeOff;
      const isOpen = (row: { state: TimeOffState; lastDay: string | null }) =>
        row.state === "recorded" && row.lastDay === null;
      if (!isOpen(was)) return { ok: false, failure: "notAllowed" };
      if (input.firstDay > today) return { ok: false, failure: "notOpenable" };
      const firstSlot = firstSlotOf(input.firstDay, input.startsAfternoon);
      const wasSlot = firstSlotOf(was.firstDay, was.startsAfternoon);
      if (firstSlot === wasSlot) return { ok: false, failure: "unchanged" };
      // An Archived Worker's may be cut, never newly cover a day.
      if (worker.archived && firstSlot < wasSlot) {
        return { ok: false, failure: "onlyCutting" };
      }
      // It has covered its days to today so far: only days before its old
      // first day are newly covered.
      const outside = outsideEmployment(
        { firstDay: input.firstDay, lastDay: input.firstDay },
        worker,
        { firstDay: was.firstDay, lastDay: today },
      );
      if (outside) return outsideFailure(outside);
      const from =
        input.firstDay < was.firstDay ? input.firstDay : was.firstDay;
      const calendar = await calendarFor(db, worker.id, from, today);
      if (!calendar) return { ok: false, failure: "notFound" };

      let announced = false;
      const result = await db
        .transaction()
        .execute(async (trx): Promise<CorrectOpenAbsenceResult> => {
          await lockWorker(trx, worker.id);
          const before = await lockedRow(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // What it was may have changed since it was read: ask again.
          if (!isOpen(before)) return { ok: false, failure: "notAllowed" };
          const other = await overlapping(
            trx,
            worker.id,
            { from: firstSlot, to: firstSlot },
            today,
            before.id,
          );
          if (other) return { ok: false, failure: "overlaps", other };
          const { countedTo } = await trx
            .selectFrom("timeOff")
            .select("countedTo")
            .where("id", "=", before.id)
            .executeTakeFirstOrThrow();
          const counted = await countedOf(trx, before.id);
          // Rows are written through its last write; days since are
          // worked out on read, so only days up to it are rewritten: those
          // still covered with the same halves kept, those newly covered
          // counted now, less the Time off it runs into, the rest gone
          // (ADR 0066). It counts nothing after the Leaving date.
          const writtenTo = countedTo ?? counted.at(-1)?.date;
          const days: CountedDay[] = [];
          if (writtenTo !== undefined && writtenTo >= input.firstDay) {
            const through = countedThrough(writtenTo, worker.leavingDate);
            const runsInto = await standingWithin(
              trx,
              worker.id,
              input.firstDay,
              writtenTo,
              before.id,
            );
            const fresh = new Map(
              countOpenAbsence(
                calendar,
                input,
                through,
                spansOf(runsInto),
              ).days.map(({ date, amount }) => [date, amount]),
            );
            const kept = new Map(
              counted.map(({ date, amount }) => [date, amount]),
            );
            const span = (start: OpenStart): TimeOffSpan => ({
              ...start,
              lastDay: writtenTo,
              endsMorning: false,
            });
            for (
              let day = dayNumber(input.firstDay);
              day <= dayNumber(writtenTo);
              day++
            ) {
              const date = isoOf(day);
              const wasHalves =
                date >= before.firstDay
                  ? halvesOn(span(before), date)
                  : { morning: false, afternoon: false };
              const isHalves = halvesOn(span(input), date);
              const stillCovered =
                (wasHalves.morning || wasHalves.afternoon) &&
                wasHalves.morning === isHalves.morning &&
                wasHalves.afternoon === isHalves.afternoon;
              const amount = stillCovered ? kept.get(date) : fresh.get(date);
              if (amount !== undefined) days.push({ date, amount });
            }
          }
          const after = await trx
            .updateTable("timeOff")
            .set({
              firstDay: input.firstDay,
              startsAfternoon: input.startsAfternoon,
              version: sql<number>`version + 1`,
              updatedAt: sql<Date>`now()`,
              updatedBy: author,
            })
            .where("id", "=", before.id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          await trx
            .deleteFrom("timeOffDays")
            .where("timeOffId", "=", before.id)
            .execute();
          if (days.length > 0) {
            await trx
              .insertInto("timeOffDays")
              .values(
                days.map(({ date, amount }) => ({
                  timeOffId: before.id,
                  date,
                  amount: String(amount),
                })),
              )
              .execute();
          }
          await announceChanged(trx, author, {
            before,
            beforeDays: null,
            after,
            afterDays: null,
            typeName: was.typeName,
          });
          announced = true;
          return { ok: true, value: { ...was, ...spanOf(after), days: null } };
        });
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async cancelOwnTimeOff(input, today) {
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const backdating = backdatingOf(found.policy, current.timeOff.typeId);
      return writeCancel(
        input,
        today,
        current.timeOff,
        (before) => workerMay(before, backdating, today).cancel !== undefined,
      );
    },

    async cancelTimeOff({ reason, ...input }, today) {
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      return writeCancel(
        input,
        today,
        current.timeOff,
        ({ state }) => state === "approved" || state === "recorded",
        reason?.trim() || undefined,
      );
    },

    async decideTimeOff(input, today) {
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const reason =
        input.decision === "declined" ? input.reason?.trim() : undefined;
      let announced = false;
      const result = await db
        .transaction()
        .execute(async (trx): Promise<DecideTimeOffResult> => {
          await lockWorker(trx, input.workerId);
          const before = await lockedRow(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // Decided since it was read, perhaps: ask of the locked row.
          if (before.state !== "requested") {
            return { ok: false, failure: "notRequested" };
          }
          const after = await trx
            .updateTable("timeOff")
            .set({
              state: input.decision,
              version: sql<number>`version + 1`,
              updatedAt: sql<Date>`now()`,
              updatedBy: author,
            })
            .where("id", "=", before.id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          // Its counted days stay: a Declined request's frozen.
          await announceChanged(trx, author, {
            before,
            beforeDays: was.days,
            after,
            afterDays: was.days,
            typeName: was.typeName,
            ...(reason ? { reason } : {}),
          });
          announced = true;
          return { ok: true, value: { ...was, state: after.state } };
        });
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async requestsToDecide(workerId) {
      const rows = (
        await timeOffQuery(db)
          .where("timeOff.workerId", "=", workerId)
          .where("timeOff.state", "=", "requested")
          .orderBy("timeOff.firstDay")
          .orderBy("timeOff.id")
          .execute()
      ).map(timeOffOf);
      if (rows.length === 0) return [];
      const days = await db
        .selectFrom("timeOffDays")
        .select(["timeOffId", "date", "amount"])
        .where(
          "timeOffId",
          "in",
          rows.map(({ id }) => id),
        )
        .orderBy("date")
        .execute();
      return rows.map((row) => ({
        ...row,
        counted: days
          .filter(({ timeOffId }) => timeOffId === row.id)
          .map(({ date, amount }) => ({ date, amount: Number(amount) })),
      }));
    },

    async accountClashes(workerId, dates, today) {
      if (!ulid.test(workerId)) return undefined;
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select(["workerCopies.accountId", "accountCopies.name"])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker?.accountId) return undefined;
      const { accountId } = worker;
      const { size } = await db
        .selectFrom("workerCopies")
        .select((eb) => eb.fn.countAll<string>().as("size"))
        .where("accountId", "=", accountId)
        .where("archived", "=", false)
        .executeTakeFirstOrThrow();
      const account = worker.name ?? "Unknown account";
      const sorted = [...dates].sort();
      const [from, to] = [sorted[0], sorted.at(-1)];
      if (from === undefined || to === undefined) {
        return { account, size: Number(size), others: [] };
      }
      const rows = await db
        .selectFrom("timeOff")
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .innerJoin("types", "types.id", "timeOff.typeId")
        .select([
          "timeOff.id",
          "timeOff.workerId",
          "workerCopies.name as workerName",
          "types.name as typeName",
          "timeOff.state",
          "timeOff.firstDay",
          "timeOff.lastDay",
        ])
        .where("workerCopies.accountId", "=", accountId)
        .where("workerCopies.archived", "=", false)
        .where("workerCopies.id", "!=", workerId)
        .where("timeOff.state", "in", standingStates)
        .where("timeOff.firstDay", "<=", to)
        .where((eb) =>
          eb.or([
            eb("timeOff.lastDay", "is", null),
            eb("timeOff.lastDay", ">=", from),
          ]),
        )
        .orderBy("workerCopies.name")
        .orderBy("timeOff.firstDay")
        .orderBy("timeOff.id")
        .execute();
      const counted =
        rows.length === 0
          ? []
          : await db
              .selectFrom("timeOffDays")
              .select(["timeOffId", "date"])
              .where(
                "timeOffId",
                "in",
                rows.map(({ id }) => id),
              )
              .where("date", ">=", from)
              .where("date", "<=", to)
              .execute();
      const others = rows.map((row): ClashingTimeOff => {
        const theirs = new Set(
          counted
            .filter(({ timeOffId }) => timeOffId === row.id)
            .map(({ date }) => date),
        );
        // An Open Absence holds the days from its first to today.
        if (row.lastDay === null) {
          for (const date of sorted) {
            if (date >= row.firstDay && date <= today) theirs.add(date);
          }
        }
        return {
          workerId: row.workerId,
          workerName: row.workerName,
          typeName: row.typeName,
          state: row.state as ClashingTimeOff["state"],
          dates: sorted.filter((date) => theirs.has(date)),
        };
      });
      return { account, size: Number(size), others };
    },

    async standingDays(workerId, from, to, today) {
      const [rows, since] = await Promise.all([
        db
          .selectFrom("timeOffDays")
          .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
          .select([
            "timeOff.typeId",
            "timeOff.state",
            "timeOffDays.date",
            "timeOffDays.amount",
          ])
          .where("timeOff.workerId", "=", workerId)
          .where("timeOff.state", "in", standingStates)
          .where("timeOffDays.date", ">=", from)
          .where("timeOffDays.date", "<=", to)
          .orderBy("timeOffDays.date")
          .orderBy("timeOff.id")
          .execute(),
        openSince(db, workerId, today),
      ]);
      const stored = rows.map((row) => ({
        typeId: row.typeId,
        state: row.state as StandingDay["state"],
        date: row.date,
        amount: Number(row.amount),
      }));
      if (!since) return stored;
      const workedOut = since.days
        .filter(({ date }) => date >= from && date <= to)
        .map(({ date, amount }) => ({
          typeId: since.open.typeId,
          state: "recorded" as const,
          date,
          amount,
        }));
      return [...stored, ...workedOut].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
    },

    async offAmong(managed, from, to, today) {
      /** Standing Time off of a Worker in use among `managed`. */
      const standing = db
        .selectFrom("timeOff")
        .innerJoin("types", "types.id", "timeOff.typeId")
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .where("timeOff.state", "in", standingStates)
        .where("workerCopies.archived", "=", false)
        .$if(managed !== "all", (query) =>
          query.where(
            "timeOff.workerId",
            "=",
            sql<string>`any(${managed}::text[])`,
          ),
        )
        .select([
          "timeOff.id as timeOffId",
          "timeOff.workerId",
          "workerCopies.name as workerName",
          "timeOff.typeId",
          "types.name as typeName",
          "timeOff.state",
          "timeOff.firstDay",
          "timeOff.startsAfternoon",
        ]);
      const [counted, open] = await Promise.all([
        standing
          .innerJoin("timeOffDays", "timeOffDays.timeOffId", "timeOff.id")
          .select(["timeOffDays.date", "timeOffDays.amount"])
          .where("timeOffDays.date", ">=", from)
          .where("timeOffDays.date", "<=", to)
          .execute(),
        // Open Absence counts its days since its last write on read.
        standing
          .where("timeOff.lastDay", "is", null)
          .where("timeOff.firstDay", "<=", to < today ? to : today)
          .execute(),
      ]);
      const off: DayOff[] = counted.map((row) => ({
        date: row.date,
        workerId: row.workerId,
        workerName: row.workerName,
        timeOffId: row.timeOffId,
        typeId: row.typeId,
        typeName: row.typeName,
        state: row.state as StandingState,
        half:
          Number(row.amount) === 1
            ? null
            : row.date === row.firstDay && row.startsAfternoon
              ? "afternoon"
              : "morning",
      }));
      for (const absence of open) {
        const since = await openSince(db, absence.workerId, today);
        if (!since || since.open.id !== absence.timeOffId) continue;
        const others = spansOf(since.runsInto);
        for (const { date, amount } of since.days) {
          if (date < from || date > to) continue;
          off.push({
            date,
            workerId: absence.workerId,
            workerName: absence.workerName,
            timeOffId: absence.timeOffId,
            typeId: absence.typeId,
            typeName: absence.typeName,
            state: absence.state as StandingState,
            half:
              amount === 1
                ? null
                : (date === absence.firstDay && absence.startsAfternoon) ||
                    others.some((other) => halvesOn(other, date).morning)
                  ? "afternoon"
                  : "morning",
          });
        }
      }
      return off.sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.workerName.localeCompare(b.workerName) ||
          a.workerId.localeCompare(b.workerId) ||
          (a.half === "afternoon" ? 1 : 0) - (b.half === "afternoon" ? 1 : 0),
      );
    },

    async adjustments(workerId) {
      return readAdjustments(db, [workerId]);
    },

    async addTimeOff(input, today, { recording = false } = {}) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      const { worker, policy } = found;
      if (worker.archived) return { ok: false, failure: "workerArchived" };
      const offered = policy.types.find(({ type }) => type.id === input.typeId);
      if (!offered) return { ok: false, failure: "typeNotOffered" };
      const outside = outsideEmployment(input, worker);
      if (outside) return outsideFailure(outside);
      const earliest = earliestFirstDay(offered.settings.backdating, today);
      if (!recording && earliest !== undefined && input.firstDay < earliest) {
        return { ok: false, failure: "tooFarBack", earliest };
      }
      const years = [];
      for (
        let year = partsOf(input.firstDay).year;
        year <= partsOf(input.lastDay).year;
        year++
      ) {
        years.push(year);
      }
      const calendarInput = await createTimeData(db).workingCalendarInput(
        worker.id,
        years,
      );
      if (!calendarInput) return { ok: false, failure: "workerNotFound" };
      const counted = countTimeOff(workingCalendarOf(calendarInput), input);
      if (counted.total === 0) return { ok: false, failure: "noWorkingDays" };

      const refusedOverlap = async (trx: Kysely<DB>) => {
        const other = await overlapping(trx, worker.id, slotsOf(input), today);
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      let announced = false;
      let result: AddTimeOffResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<AddTimeOffResult> => {
            await lockWorker(trx, worker.id);
            const overlap = await refusedOverlap(trx);
            if (overlap) return overlap;
            const row = await trx
              .insertInto("timeOff")
              .values({
                id: newId(),
                workerId: worker.id,
                typeId: input.typeId,
                state: startingState(offered.settings.approval, recording),
                firstDay: input.firstDay,
                lastDay: input.lastDay,
                startsAfternoon: input.startsAfternoon,
                endsMorning: input.endsMorning,
                createdBy: author,
                updatedBy: author,
              })
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            await trx
              .insertInto("timeOffDays")
              .values(
                counted.days.map(({ date, amount }) => ({
                  timeOffId: row.id,
                  date,
                  amount: String(amount),
                })),
              )
              .execute();
            await addChange(trx, {
              record: "time-off",
              kind: "added",
              by: author,
              before: null,
              after: changeFields(row, counted.total),
            });
            await addToOutbox(trx, {
              source: timeSource,
              detailType: timeOffDetailTypes.added,
              detail: {
                id: newId(),
                by: author,
                timeOff: timeOffRecordOf(row, counted.total),
                typeName: offered.type.name,
              },
            } satisfies TimeOffEvent);
            announced = true;
            return {
              ok: true,
              value: {
                id: row.id,
                workerId: row.workerId,
                typeId: row.typeId,
                typeName: offered.type.name,
                family: offered.type.family,
                state: row.state,
                firstDay: row.firstDay,
                lastDay: row.lastDay,
                startsAfternoon: row.startsAfternoon,
                endsMorning: row.endsMorning,
                days: counted.total,
              },
            };
          });
      } catch (error) {
        // The constraint backs up the check above: name what it clashed with.
        if (!isOverlap(error)) throw error;
        const overlap = await refusedOverlap(db);
        if (!overlap) throw error;
        return overlap;
      }
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async addOpenAbsence(input, today, { recording = false } = {}) {
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      const { worker, policy } = found;
      if (worker.archived) return { ok: false, failure: "workerArchived" };
      const offered = policy.types.find(({ type }) => type.id === input.typeId);
      if (!offered) return { ok: false, failure: "typeNotOffered" };
      if (!mayBeOpen(offered.settings.approval, input.firstDay, today)) {
        return { ok: false, failure: "notOpenable" };
      }
      const outside = outsideEmployment(
        { firstDay: input.firstDay, lastDay: input.firstDay },
        worker,
      );
      if (outside) return outsideFailure(outside);
      // It counts nothing after the Leaving date.
      const through = countedThrough(today, worker.leavingDate);
      const earliest = earliestFirstDay(offered.settings.backdating, today);
      if (!recording && earliest !== undefined && input.firstDay < earliest) {
        return { ok: false, failure: "tooFarBack", earliest };
      }
      const calendar = await calendarFor(db, worker.id, input.firstDay, today);
      if (!calendar) return { ok: false, failure: "workerNotFound" };
      const firstSlot = firstSlotOf(input.firstDay, input.startsAfternoon);

      /** What refuses it now, in `trx`: another Open Absence, or its first half day held. */
      const refused = async (trx: Kysely<DB>) => {
        const already = await trx
          .selectFrom("timeOff")
          .select("id")
          .where("workerId", "=", worker.id)
          .where("state", "=", "recorded")
          .where("lastDay", "is", null)
          .executeTakeFirst();
        if (already) return { ok: false, failure: "alreadyOpen" } as const;
        const other = await overlapping(
          trx,
          worker.id,
          { from: firstSlot, to: firstSlot },
          today,
        );
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      let announced = false;
      let result: AddOpenAbsenceResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<AddOpenAbsenceResult> => {
            await lockWorker(trx, worker.id);
            const refusal = await refused(trx);
            if (refusal) return refusal;
            const runsInto = await standingWithin(
              trx,
              worker.id,
              input.firstDay,
              today,
            );
            const counted = countOpenAbsence(
              calendar,
              input,
              through,
              spansOf(runsInto),
            );
            const row = await trx
              .insertInto("timeOff")
              .values({
                id: newId(),
                workerId: worker.id,
                typeId: input.typeId,
                state: "recorded",
                firstDay: input.firstDay,
                lastDay: null,
                startsAfternoon: input.startsAfternoon,
                endsMorning: false,
                countedTo: today,
                createdBy: author,
                updatedBy: author,
              })
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            if (counted.days.length > 0) {
              await trx
                .insertInto("timeOffDays")
                .values(
                  counted.days.map(({ date, amount }) => ({
                    timeOffId: row.id,
                    date,
                    amount: String(amount),
                  })),
                )
                .execute();
            }
            await addChange(trx, {
              record: "time-off",
              kind: "added",
              by: author,
              before: null,
              after: changeFields(row, null),
            });
            await addToOutbox(trx, {
              source: timeSource,
              detailType: timeOffDetailTypes.added,
              detail: {
                id: newId(),
                by: author,
                timeOff: timeOffRecordOf(row, null),
                typeName: offered.type.name,
              },
            } satisfies TimeOffEvent);
            announced = true;
            return {
              ok: true,
              value: {
                id: row.id,
                workerId: row.workerId,
                typeId: row.typeId,
                typeName: offered.type.name,
                family: offered.type.family,
                state: row.state,
                firstDay: row.firstDay,
                lastDay: null,
                startsAfternoon: row.startsAfternoon,
                endsMorning: row.endsMorning,
                days: null,
                runsInto,
              },
            };
          });
      } catch (error) {
        // The index backs up the check above.
        if (!isOpenTaken(error)) throw error;
        return { ok: false, failure: "alreadyOpen" };
      }
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async endOpenAbsence(input, today) {
      const current = await data.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      if (was.lastDay !== null || was.state !== "recorded") {
        return { ok: false, failure: "notAllowed" };
      }
      const after: TimeOffSpan = {
        firstDay: was.firstDay,
        lastDay: input.lastDay,
        startsAfternoon: was.startsAfternoon,
        endsMorning: input.endsMorning,
      };
      if (spanProblem(after)) return { ok: false, failure: "notASpan" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const { leavingDate } = found.worker;
      // It has covered its days to today so far: only days after that are
      // newly covered.
      const outside = outsideEmployment(after, found.worker, {
        firstDay: was.firstDay,
        lastDay: today > was.firstDay ? today : was.firstDay,
      });
      if (outside) return outsideFailure(outside);
      const calendar = await calendarFor(
        db,
        input.workerId,
        was.firstDay,
        input.lastDay > today ? input.lastDay : today,
      );
      if (!calendar) return { ok: false, failure: "notFound" };

      const refusedOverlap = async (trx: Kysely<DB>) => {
        const other = await overlapping(
          trx,
          input.workerId,
          slotsOf(after),
          today,
          input.id,
        );
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      let announced = false;
      let result: EndOpenAbsenceResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<EndOpenAbsenceResult> => {
            await lockWorker(trx, input.workerId);
            const before = await lockedRow(trx, input);
            if (!before) return { ok: false, failure: "notFound" };
            if (before.lastDay !== null || before.state !== "recorded") {
              return { ok: false, failure: "notAllowed" };
            }
            const overlap = await refusedOverlap(trx);
            if (overlap) return overlap;
            const { countedTo } = await trx
              .selectFrom("timeOff")
              .select("countedTo")
              .where("id", "=", before.id)
              .executeTakeFirstOrThrow();
            const counted = await countedOf(trx, before.id);
            // Rows written through its last write stay as they are; the
            // days since are counted now, as a read would; those past its
            // last day go (ADR 0066).
            const writtenTo =
              countedTo ?? counted.at(-1)?.date ?? addDays(before.firstDay, -1);
            const recounted = correctedDays(
              { ...after, lastDay: writtenTo, endsMorning: false },
              counted,
              after,
              calendar,
            );
            // Open Absence counts nothing after the Leaving date: of the
            // days counted now, those past it go.
            const written = new Set(counted.map(({ date }) => date));
            const days = recounted.days.filter(
              ({ date }) =>
                leavingDate === null ||
                date <= leavingDate ||
                written.has(date),
            );
            const corrected = { days, total: totalOf(days) };
            if (corrected.total === 0) {
              return { ok: false, failure: "noWorkingDays" };
            }
            const ended = await trx
              .updateTable("timeOff")
              .set({
                lastDay: input.lastDay,
                endsMorning: input.endsMorning,
                countedTo: null,
                version: sql<number>`version + 1`,
                updatedAt: sql<Date>`now()`,
                updatedBy: author,
              })
              .where("id", "=", before.id)
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            await trx
              .deleteFrom("timeOffDays")
              .where("timeOffId", "=", before.id)
              .execute();
            await trx
              .insertInto("timeOffDays")
              .values(
                corrected.days.map(({ date, amount }) => ({
                  timeOffId: before.id,
                  date,
                  amount: String(amount),
                })),
              )
              .execute();
            await announceChanged(trx, author, {
              before,
              beforeDays: null,
              after: ended,
              afterDays: corrected.total,
              typeName: was.typeName,
            });
            announced = true;
            return {
              ok: true,
              value: { ...was, ...spanOf(ended), days: corrected.total },
            };
          });
      } catch (error) {
        // The constraint backs up the check above: name what it clashed with.
        if (!isOverlap(error)) throw error;
        const overlap = await refusedOverlap(db);
        if (!overlap) throw error;
        return overlap;
      }
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },
  };
  return data;
}

/**
 * Takes the advisory lock on the Worker with `workerId`'s Time off until
 * `trx` ends: every write to a Worker's Time off takes it (ADR 0067), so
 * Open Absence, which the constraint leaves out, is checked by one write
 * at a time.
 */
export async function lockWorker(trx: Transaction<DB>, workerId: string) {
  await sql`select pg_advisory_xact_lock(hashtext(${`time_off:${workerId}`}))`.execute(
    trx,
  );
}
