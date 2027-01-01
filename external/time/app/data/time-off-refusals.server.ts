/**
 * What a write of Time off that was refused says to the User, in words: in
 * a form, or, of one of several decided at once, by itself.
 */
import { approversText } from "@poc/fga/approvers";
import { formatDate } from "@poc/ui/lib/date";
import { data } from "react-router";

import { windowRefusalText } from "../lib/arrivals";
import { extendingRefusedText, whyNotText } from "../lib/approval-steps";
import {
  emptyDayText,
  spanText,
  stateNames,
  type TimeOffState,
} from "../lib/time-off";
import { timeOffMessages, type TimeOffField } from "../lib/time-off-forms";
import type {
  CorrectTimeOffResult,
  DecideTimeOffResult,
} from "./approver-time-off.server";
import type {
  AddOpenAbsenceResult,
  CorrectOpenAbsenceResult,
  EndOpenAbsenceResult,
} from "./open-absence.server";
import type {
  AddTimeOffResult,
  ChangeTimeOffResult,
} from "./own-time-off.server";
import type {
  OutsideEmploymentFailure,
  OverlappingTimeOff,
} from "./time-off-core.server";

type Errors = Partial<Record<TimeOffField, string>>;

const otherText = (other: OverlappingTimeOff, whose: Whose) => {
  const dates =
    other.lastDay === null
      ? `from ${formatDate(other.firstDay)}, with no last day yet`
      : spanText({ ...other, lastDay: other.lastDay });
  return `${whose} ${other.typeName}, ${dates} (${stateNames[other.state]})`;
};

/** Days refused for falling outside the Worker's employment, in words. */
const outsideText = (result: OutsideEmploymentFailure) =>
  result.failure === "beforeStartDate"
    ? `The Start date is ${formatDate(result.startDate)}: no Time off can fall before it`
    : `The Leaving date is ${formatDate(result.leavingDate)}: no Time off can fall after it`;
/** An actual date refused for being in the future. */
export const futureText = "It can’t be in the future";

/** Whom a refusal speaks of: the Worker to themself, or to an Approver. */
type Whose = "your" | "their";

/**
 * Why adding or changing Time off was refused, in words, for the form: to
 * the Worker (`whose` "your"), or to an Approver recording or correcting
 * it for them ("their").
 */
export function refusalText(
  result:
    | Exclude<AddTimeOffResult, { ok: true }>
    | Exclude<AddOpenAbsenceResult, { ok: true }>
    | Exclude<ChangeTimeOffResult, { ok: true }>
    | Exclude<CorrectTimeOffResult, { ok: true }>
    | Exclude<CorrectOpenAbsenceResult, { ok: true }>,
  typeName: string | undefined,
  whose: Whose = "your",
): Errors {
  const own = whose === "your";
  switch (result.failure) {
    case "overlaps":
      return {
        form: `It overlaps ${otherText(result.other, whose)}: change or cancel that first`,
      };
    case "notOpenable":
      return {
        form: "Only Absence that needs no approval, starting today or earlier, can be left without a last day",
      };
    case "onlyCutting":
      return {
        form: "They’re Archived, so a correction can only take days off",
      };
    case "reasonNeeded":
      return { reason: timeOffMessages.reasonNeeded };
    case "needsSteps":
      return { form: extendingRefusedText };
    case "alreadyOpen":
      return {
        form: `${own ? "You have" : "They have"} Absence with no last day already: end it first`,
      };
    case "noWorkingDays":
      return {
        form: "It has no Working days: every day of it is a weekend day, a Holiday or a Closure",
      };
    case "noDaysCounted":
      return {
        form: "It counts no days: every day of it is a Holiday or a rest day",
      };
    case "tooFarBack":
      return {
        firstDay: `${typeName ?? "That Type"} can’t start before ${formatDate(result.earliest)}`,
      };
    case "typeNotOffered":
      return {
        typeId: `That Type isn’t offered to ${own ? "you" : "them"} any more`,
      };
    case "workerArchived":
      return {
        form: `${own ? "You’re" : "They’re"} Archived, so no new Time off can be added`,
      };
    case "notASpan":
      return { lastDay: "The last day can’t be before the first" };
    case "beforeStartDate":
    case "afterLeavingDate":
      return { form: outsideText(result) };
    case "notAllowed":
      return {
        form: own
          ? "You can’t change this now: an Approver can"
          : "Only Requested, Approved or Recorded Time off can be corrected",
      };
    case "changed":
      return {
        form: "The request changed while you were editing it. Check what saving does now, then save again",
      };
    case "unchanged":
      return { form: "Those are the dates it has already" };
    case "notGivingBack":
      return {
        form: "Only days still to come can be given back: adding or moving days is a new request",
      };
    case "arrivalNeeded":
      return { arrival: timeOffMessages.arrival };
    case "arrivalNotFound":
      return {
        arrival: `That Arrival isn’t ${own ? "yours" : "theirs"}: choose another`,
      };
    case "notPerArrival":
      return { arrival: `${typeName ?? "That Type"} isn’t for an Arrival` };
    case "noHalfDays":
      return {
        form: `${typeName ?? "It"} is counted in whole days, so it has no Half days`,
      };
    case "occasionNeeded":
      return { occasion: timeOffMessages.occasion };
    case "occasionNotFound":
      return {
        occasion: `That isn’t one of ${own ? "yours" : "theirs"}: choose another`,
      };
    case "caseNeeded":
      return { occasionCase: timeOffMessages.occasionCase };
    case "caseNotFound":
      return {
        occasionCase: "That isn’t one of the choices any more: choose another",
      };
    case "notPerOccasion":
      return {
        typeId: `No more ${typeName ?? "of that Type"} can be taken for something already here`,
      };
    case "arrivalNotEditable":
      return {
        arrival:
          "Its date is in, so only an Approver can change this Arrival now",
      };
    case "actualInFuture":
      return { actualDate: futureText };
    case "outsideWindow":
      return {
        form: windowRefusalText(typeName ?? "Leave", result.window, result),
      };
    case "workerNotFound":
    case "notFound":
      throw data(null, { status: 404 });
  }
}

/**
 * Why ending Open Absence was refused, in words, for its form, to the
 * Worker (`whose` "your") or an Approver ("their").
 */
export function endRefusalText(
  result: Exclude<EndOpenAbsenceResult, { ok: true }>,
  whose: Whose = "your",
): Errors {
  switch (result.failure) {
    case "overlaps":
      return {
        form:
          whose === "your"
            ? `It can’t end inside or after ${otherText(result.other, whose)}: end it before then, or ask an Approver to cancel or cut that.`
            : `It can’t end inside or after ${otherText(result.other, whose)}: end it before then, or cancel or cut that first.`,
      };
    case "notASpan":
      return { lastDay: "The last day can’t be before the first" };
    case "emptyDay":
      return { to: emptyDayText };
    case "noWorkingDays":
      return {
        form: "It would have no Working days: every day of it is a weekend day, a Holiday or a Closure",
      };
    case "noDaysCounted":
      return {
        form: "It would count no days: every day of it is a Holiday or a rest day",
      };
    case "noHalfDays":
      return { form: "It’s counted in whole days, so it has no Half days" };
    case "notAllowed":
      return { form: "This has a last day already" };
    case "afterLeavingDate":
      return {
        lastDay: `It can end no later than today or the Leaving date, ${formatDate(result.leavingDate)}`,
      };
    case "beforeStartDate":
      return { form: outsideText(result) };
    case "notFound":
      throw data(null, { status: 404 });
  }
}

/**
 * Who acted on a request since its Approver was shown it, and whose step
 * it's at: "Priya Shah approved it meanwhile. It now waits for an HR
 * manager."
 */
export const stepLeftText = ({
  by,
  waitsFor,
}: Extract<DecideTimeOffResult, { failure: "stepLeft" }>) =>
  `${by === undefined ? "Its approvals have changed" : `${by} approved it`} meanwhile. It now waits for ${approversText(waitsFor)}.`;

/**
 * Why a request among several decided at once wasn't: "Paternity leave,
 * 12 Oct 2026 – 13 Oct 2026 wasn’t decided: it was Cancelled meanwhile.",
 * or decided by someone else; or, `changed`, with the dates it has now; or
 * at a step that isn't theirs now; or gone, when the Worker has no such Time
 * off now.
 */
export function undecidedText(
  timeOff:
    | {
        typeName: string;
        state: string;
        firstDay: string;
        lastDay: string | null;
        startsAfternoon: boolean;
        endsMorning: boolean;
      }
    | undefined,
  refused: Exclude<DecideTimeOffResult, { ok: true }>,
) {
  if (!timeOff) return "One request wasn’t decided: it’s gone.";
  const dates = spanText({
    ...timeOff,
    lastDay: timeOff.lastDay ?? timeOff.firstDay,
  });
  const which = `${timeOff.typeName}, ${dates} wasn’t decided`;
  switch (refused.failure) {
    case "changed":
      return `${timeOff.typeName}, now ${dates}, wasn’t decided: its dates or days changed since you opened it. Check it and decide again.`;
    case "stepLeft":
      return `${which}. ${stepLeftText(refused)}`;
    case "notYours":
      return `${which}. ${whyNotText(refused.why, refused.waitsFor)}`;
    case "occasionChanged":
      return `${which}: what it’s for changed since you opened it. Check it and decide again.`;
    default:
      return `${which}: it was ${stateNames[timeOff.state as TimeOffState]} meanwhile.`;
  }
}
