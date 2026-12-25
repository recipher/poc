import { createHash } from "node:crypto";

import {
  defineTool,
  note,
  outOfDate,
  recordId,
  refuse,
  ToolRefusal,
} from "@poc/tools";
import { z } from "zod";

import type { Adding, NewTimeOff } from "../data/own-time-off.server.ts";
import { refusalText } from "../data/time-off-actions.server.ts";
import { leavesOf } from "../lib/leaves.ts";
import { leavesText } from "../lib/leaves-text.ts";
import {
  isIsoDate,
  partsOf,
  shortMonthText,
  shortWeekdayText,
} from "../lib/days.ts";
import { ownsWorker } from "../lib/decider.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import { proposedLimitsOf } from "../lib/limits.ts";
import type { Family } from "../lib/policies.ts";
import { requirementChangesOf } from "../lib/requirements.ts";
import {
  askingInRolling,
  fallsInText,
  overRollingText,
  startsNewText,
} from "../lib/rolling-asking.ts";
import { isTotal } from "../lib/scheduling.ts";
import {
  type CountedDay,
  countedTotal,
  passedOverText,
  spanProblem,
  type TimeOffSpan,
} from "../lib/time-off.ts";
import { enteredText, notCountedText } from "../lib/time-off-forms.ts";
import { countedText } from "../lib/units.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import type { TimeToolContext } from "./context.server.ts";
import { myTimeOffLink } from "./my-time-off-link.ts";
import { noWorkerOfTheirOwn, ownWorkerOf } from "./own-worker.ts";

/** The Tool's name within Time, which its keys are stored under. */
const name = "request_leave";

/** A day of the request, described to the model as `what`. */
const day = (what: string) =>
  z.string().refine(isIsoDate, "Not a YYYY-MM-DD date.").describe(what);

const input = z.object({
  typeId: recordId.describe(
    "The Leave Type's id, from `types` in the User's own Time off: never its name.",
  ),
  firstDay: day("The first day of the Leave, as YYYY-MM-DD."),
  lastDay: day(
    "The last day of the Leave, as YYYY-MM-DD: the same as `firstDay` for one day.",
  ),
  startsAfternoon: z
    .boolean()
    .optional()
    .describe(
      "true when the first day is only its afternoon. Left out, all of it.",
    ),
  endsMorning: z
    .boolean()
    .optional()
    .describe(
      "true when the last day is only its morning. Left out, all of it.",
    ),
});

type Input = z.infer<typeof input>;

/** What the model is told once the Leave is asked for. */
const addedNote =
  "The Leave is in My time off now, at this link, where the User can change or withdraw it.";

/**
 * The refusal of Time off for an Arrival, or of a Type counted per
 * Occasion, or of Absence, which isn't asked for here: it says where the User does it instead, with the `link`, and,
 * where given, what the form there does for them (`why`).
 */
const refuseToMyTimeOff = (what: string, link: string, why = "") =>
  refuse(
    `${what} can’t be asked for through the Assistant. Tell the User so, and that they do it in My time off${why}: give them the link to it, ${link}`,
  );

/**
 * A day as a summary says it: "Tue 22 Dec", without its month where
 * `month` is false, and with its year where `year` is true.
 */
function summaryDay(iso: string, { month = true, year = false } = {}) {
  const parts = partsOf(iso);
  return [
    shortWeekdayText(iso),
    parts.day,
    ...(month ? [shortMonthText(iso)] : []),
    ...(year ? [parts.year] : []),
  ].join(" ");
}

/**
 * A request's days as its summary says them: "Tue 22 Dec", "Tue 22 Dec
 * (morning)", "Tue 22 to Wed 23 Dec", "Tue 22 Dec (afternoon) to Wed 23
 * Dec", with the year wherever a day isn't in `today`'s.
 */
function datesText(span: TimeOffSpan, today: string) {
  const thisYear = partsOf(today).year;
  const first = partsOf(span.firstDay);
  const last = partsOf(span.lastDay);
  const lastText = summaryDay(span.lastDay, { year: last.year !== thisYear });
  if (span.firstDay === span.lastDay) {
    const half = span.endsMorning
      ? " (morning)"
      : span.startsAfternoon
        ? " (afternoon)"
        : "";
    return `${lastText}${half}`;
  }
  const firstText = summaryDay(span.firstDay, {
    month:
      span.startsAfternoon ||
      first.month !== last.month ||
      first.year !== last.year,
    year: first.year !== last.year,
  });
  return `${firstText}${span.startsAfternoon ? " (afternoon)" : ""} to ${lastText}${span.endsMorning ? " (morning)" : ""}`;
}

/** What the model asked for, as Time adds Time off: for `workerId`. */
const newTimeOff = (workerId: string, asked: Input): NewTimeOff => ({
  workerId,
  typeId: asked.typeId,
  firstDay: asked.firstDay,
  lastDay: asked.lastDay,
  startsAfternoon: asked.startsAfternoon ?? false,
  endsMorning: asked.endsMorning ?? false,
});

/**
 * The User's own Worker, to ask for Leave for, with the Type asked for if
 * their Effective Policy offers it; or the refusal. FGA is asked afresh
 * whether they own the Worker, by the form's own rule (`ownsWorker`).
 * Absence, leave for an Arrival and leave counted per Occasion are refused.
 */
async function ownLeaveOf(asked: Input, context: TimeToolContext) {
  const own = await ownWorkerOf(context);
  if (own instanceof ToolRefusal) return own;
  if (!(await ownsWorker(context.asker, own.worker.id))) {
    return noWorkerOfTheirOwn();
  }
  const offered = own.policy.types.find(({ type }) => type.id === asked.typeId);
  const link = myTimeOffLink(
    leaveYearHolding(own.leaveYears, context.today).year,
  );
  if (offered?.type.family === "absence") {
    return refuseToMyTimeOff("Absence", link);
  }
  if (offered?.settings.counting.per === "occasion") {
    return refuseToMyTimeOff(
      offered.type.name,
      link,
      ", where the form tells them who will see what it’s for",
    );
  }
  if (offered?.settings.counting.per === "arrival") {
    return refuseToMyTimeOff(
      `${offered.type.name} is for an Arrival, which`,
      link,
    );
  }
  return { ...own, offered };
}

/** Why Time refused to add the Leave, as its form would say it. */
function formRefusal(
  result: Parameters<typeof refusalText>[0],
  typeName: string | undefined,
) {
  if (result.failure === "workerNotFound") return noWorkerOfTheirOwn();
  return refuse(`${Object.values(refusalText(result, typeName)).join(". ")}.`);
}

/**
 * What the form says of new Time off of `span` of the Type `typeId` by its
 * Scheduling rules (ADR 0099), in `view`, the Worker's Leave year: the
 * Requirements it meets and the Limits it breaks, each a sentence.
 * Nothing for a Type without rules.
 */
function scheduledOf(
  view: NonNullable<Awaited<ReturnType<typeof readWorkerYear>>>["view"],
  typeId: string,
  { span, today }: { span: TimeOffSpan; today: string },
) {
  const scheduling = view.offered.find(({ id }) => id === typeId)?.scheduling;
  if (!scheduling) return { meets: [], brokenLimits: [] };
  // No Tool says anything of a Requirement of a total, so neither does this.
  const rules = scheduling.rules.filter((rule) => !isTotal(rule));
  const judging = { ...scheduling, rules, calendar: view.calendar, today };
  return {
    meets: requirementChangesOf({ ...judging, adding: span }).meets,
    brokenLimits: proposedLimitsOf({ ...judging, proposed: span }).map(
      (line) => (line.endsWith(".") ? line : `${line}.`),
    ),
  };
}

/**
 * What the form says of new Time off's `counted` days, `from` its first, of
 * a Type counted per Rolling period (ADR 0103), in `view`: what could be
 * taken that day, or how much falls in each and where it starts a new one,
 * and a warning of what goes over. Nothing for a Type counted another way.
 */
function rollingOf(
  view: NonNullable<Awaited<ReturnType<typeof readWorkerYear>>>["view"],
  { id, family }: { id: string; family: Family },
  {
    counted,
    from,
    today,
  }: { counted: readonly CountedDay[]; from: string; today: string },
) {
  const rolling = view.offered.find((type) => type.id === id)?.rolling;
  if (!rolling) return { leaves: [], warnings: [] };
  const asking = askingInRolling({
    rolling,
    asked: counted,
    from,
    patterns: view.calendar.patterns ?? [],
    today,
  });
  return {
    leaves: [...fallsInText(asking), ...startsNewText(asking)],
    warnings: overRollingText(asking, family),
  };
}

/** What a card says a request would do, and what that was worked out from. */
interface Said {
  summary: string;
  /** A hash of everything the summary was worked out from, and of it. */
  fingerprint: string;
  /** The Leave year its first day falls in, by the year it starts in. */
  leaveYear: number;
}

/**
 * What adding `timeOff` does, in Time's words, as its form says before
 * it's sent: the Type, the days and what they count, what they pass over,
 * who decides, what it leaves of the Balance, or of a Rolling period what
 * could be taken that day or how much falls in each, and a warning where
 * that's more than is left. All from what the write is `adding`, in its own
 * transaction, so the card can't say one thing and the write do another.
 * Nothing where Time no longer holds the Worker.
 */
async function saidOf(
  today: string,
  adding: Adding,
  timeOff: NewTimeOff,
): Promise<Said | undefined> {
  const { leaveYears, offered, state, unit, counted } = adding;
  const { year: leaveYear } = leaveYearHolding(leaveYears, timeOff.firstDay);
  const read = await readWorkerYear(adding, adding, leaveYear, today);
  if (!read) return undefined;
  const passedOver = passedOverText(counted.passedOver);
  const { name: typeName } = offered.type;
  const { leaves, warnings } = leavesText(
    typeName,
    leavesOf(read.view.balances, offered.type.id, counted.days),
  );
  const { meets, brokenLimits } = scheduledOf(read.view, offered.type.id, {
    span: timeOff,
    today,
  });
  const inRolling = rollingOf(read.view, offered.type, {
    counted: counted.days,
    from: timeOff.firstDay,
    today,
  });
  const summary = [
    `${typeName}, ${datesText(timeOff, today)}, ${countedText(countedTotal(unit, counted), unit)}.`,
    ...(passedOver ? [`${notCountedText(passedOver)}.`] : []),
    enteredText(offered.settings.approval),
    ...inRolling.leaves,
    ...leaves,
    ...meets,
    ...warnings,
    ...inRolling.warnings,
    ...brokenLimits,
  ].join(" ");
  const fingerprinted = {
    timeOff,
    state,
    unit,
    counted: counted.days,
    summary,
  };
  return {
    summary,
    fingerprint: createHash("sha256")
      .update(JSON.stringify(fingerprinted))
      .digest("hex"),
    leaveYear,
  };
}

/**
 * The refusal of a call under a key another User has used: the Shell never
 * sends one, so it's a card that isn't theirs.
 */
const usedKey =
  "Nothing was requested: this card was already used for another request. Ask again for a new card.";

/**
 * Adds the Leave `asked` for through the form's own function, as a dry
 * run, or for good under `toolKey` if what it's about to add still has
 * the `fingerprint` the User confirmed: with what the card says of it,
 * worked out in the write's transaction. Or the refusal: the form's.
 */
async function add(
  asked: Input,
  context: TimeToolContext,
  how:
    "dry run" | { toolKey: { key: string; tool: string }; fingerprint: string },
) {
  const own = await ownLeaveOf(asked, context);
  if (own instanceof ToolRefusal) return own;
  const timeOff = newTimeOff(own.worker.id, asked);
  // The form never sends such dates, so it words them before its data does.
  const problem = spanProblem(timeOff);
  if (problem) return refuse(`${problem}.`);
  const shown: { said?: Said } = {};
  const result = await context.timeOff.addTimeOff(timeOff, context.today, {
    ...(how !== "dry run" && { toolKey: how.toolKey }),
    asShown: async (adding) => {
      shown.said = await saidOf(context.today, adding, timeOff);
      return how !== "dry run" && shown.said?.fingerprint === how.fingerprint;
    },
  });
  if (!result.ok) return formRefusal(result, own.offered?.type.name);
  if (!shown.said) return noWorkerOfTheirOwn();
  return { added: result.value, said: shown.said };
}

/**
 * Asks for Leave for the User's own Worker, as My time off's form does:
 * through the function the form adds Time off by (`addTimeOff`), for the
 * Worker the page would show them (`ownWorkerOf`), asked of FGA afresh as
 * the form's action asks. It only ever adds: it never approves, declines,
 * changes or cancels.
 *
 * `propose` adds it in a transaction that's rolled back, so everything the
 * form would refuse is refused, and nothing is written. Its summary and
 * fingerprint are worked out inside that transaction, from what it is
 * about to write. `do` works them out again inside its own, under the
 * Worker's lock, and rolls back where the fingerprint isn't the one the
 * User confirmed: a Holiday, a Closure, a Policy or other Time off that
 * changed since, even in the moment after `@poc/tools`' own fresh look,
 * puts the Proposal out of date with nothing added. It stores the call's
 * key in the same transaction, and `done` finds what a key added.
 *
 * It writes on Time's own today, UTC's, as the form does (ADR 0066), and
 * takes no `today` of the User's.
 */
export const requestLeave = defineTool({
  name,
  description: [
    "Asks for Leave for the User themself: one piece of Leave of one Type, from a first day to a last day. It is only ever for the User's own Leave.",
    "Calling it requests nothing. It shows the User exactly what would be asked for, under your reply, and the Leave is asked for only if they confirm it there. After calling it, say that it's waiting for them to confirm and that nothing has been requested yet, and that once it is, they can change or withdraw it in My time off. Don't restate the dates or the days: they're shown there.",
    "Before calling it, look up the User's own Time off, for the Type's id and what is left, and their Working days over the dates, for which days are free. If more than one set of days or more than one Type fits what they asked, ask them which they mean first. If only one does, call it without asking whether to: what it shows them is where they say yes.",
    "`typeId` is a Leave Type they are offered. Absence, such as sickness, and parental leave, which is for an Arrival (its Balance has a `window`), and a Type with `gives`, can't be asked for here: say so, and give the link to My time off. Never ask what a Type with `gives` is wanted for: the form there asks, and says who will see it.",
    "It warns them there when the Leave is more than they have left or breaks a Limit, and still asks for it. It refuses Leave that overlaps their other Time off, that has no Working day in it, or that falls outside their employment: explain the refusal in its own words, and propose nothing.",
    "It never approves, declines, changes or cancels anything.",
    "It refuses a User who has no Worker of their own.",
  ].join(" "),
  kind: "acts",
  action: "Request Leave",
  // Its summary names each Holiday the Leave passes over, and the Shell
  // keeps the summary with the Proposal.
  carriesHolidays: true,
  input,
  output: z.object({
    note,
    link: z.string().describe("The Leave asked for, opened in My time off."),
  }),
  async propose(asked, context: TimeToolContext) {
    const would = await add(asked, context, "dry run");
    if (would instanceof ToolRefusal) return would;
    const { summary, fingerprint, leaveYear } = would.said;
    return { summary, fingerprint, link: myTimeOffLink(leaveYear) };
  },
  async done(key, context: TimeToolContext) {
    const added = await context.timeOff.timeOffOfToolKey({ key, tool: name });
    if (!added) return undefined;
    const found = await context.timeOff.workerPolicy(added.workerId);
    return {
      note: addedNote,
      link: myTimeOffLink(
        // My time off sends a link in another Leave year on to the right one.
        found
          ? leaveYearHolding(found.leaveYears, added.firstDay).year
          : partsOf(added.firstDay).year,
        added.id,
      ),
    };
  },
  async do(asked, context: TimeToolContext, key, fingerprint) {
    // `done` found nothing of the User's under it, so it's another's.
    if (await context.timeOff.toolKeyTaken(key)) return refuse(usedKey);
    const did = await add(asked, context, {
      toolKey: { key, tool: name },
      fingerprint,
    });
    if (did instanceof ToolRefusal) return did;
    const { said, added } = did;
    if (said.fingerprint !== fingerprint) {
      // Rolled back: what it was about to add isn't what the card showed.
      return outOfDate({
        summary: said.summary,
        fingerprint: said.fingerprint,
        link: myTimeOffLink(said.leaveYear),
      });
    }
    return { note: addedNote, link: myTimeOffLink(said.leaveYear, added.id) };
  },
});
