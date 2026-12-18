import { createHash } from "node:crypto";

import { defineTool, note, refuse, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import type { NewTimeOff } from "../data/own-time-off.server.ts";
import { refusalText } from "../data/time-off-actions.server.ts";
import type { TimeOffWorker } from "../data/time-off-core.server.ts";
import { leavesOf, leavesText } from "../lib/balances.ts";
import { isIsoDate, partsOf, weekdayShortText } from "../lib/days.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import { leaveYearOn } from "../lib/leave-year.ts";
import { unitOf } from "../lib/policies.ts";
import {
  countTimeOffIn,
  passedOverText,
  startingState,
  type TimeOffSpan,
} from "../lib/time-off.ts";
import { enteredText, notCountedText } from "../lib/time-off-forms.ts";
import { countedText } from "../lib/units.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import type { TimeToolContext } from "./context.server.ts";
import { myTimeOffLink } from "./my-time-off-link.ts";
import { noWorkerOfTheirOwn, ownWorkerOf } from "./own-worker.ts";
import { recordId } from "./record-id.ts";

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

/** What is said of Leave once it's asked for. */
const nowInMyTimeOff =
  "The Leave is in My time off now, at this link, where the User can change or withdraw it.";

/**
 * Why Time off for an Arrival, or Absence, isn't asked for here: where the
 * User does it instead.
 */
const inMyTimeOff = (what: string) =>
  refuse(
    `${what} can’t be asked for through the Assistant. Tell the User so, and that they do it in My time off: give them the link to it.`,
  );

/**
 * A day as a summary says it: "Tue 22 Dec", without its month where
 * `month` is false, and with its year where `year` is true.
 */
function dayText(iso: string, { month = true, year = false } = {}) {
  const [weekday, date, monthName] = weekdayShortText(iso).split(" ");
  return [
    weekday,
    date,
    ...(month ? [monthName] : []),
    ...(year ? [partsOf(iso).year] : []),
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
  const lastText = dayText(span.lastDay, { year: last.year !== thisYear });
  if (span.firstDay === span.lastDay) {
    const half = span.endsMorning
      ? " (morning)"
      : span.startsAfternoon
        ? " (afternoon)"
        : "";
    return `${lastText}${half}`;
  }
  const firstText = dayText(span.firstDay, {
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
 * their Effective Policy offers it; or the refusal. The form's own rule
 * (`ownTimeOffAction`): FGA is asked afresh, with `HIGHER_CONSISTENCY`,
 * whether they own the Worker. Absence and leave for an Arrival are
 * refused: only Leave of the Leave year is asked for here.
 */
async function ownLeaveOf(asked: Input, context: TimeToolContext) {
  const own = await ownWorkerOf(context);
  if (own instanceof ToolRefusal) return own;
  const owns = await context.asker.check(`worker:${own.worker.id}`, "owner", {
    mutation: true,
  });
  if (!owns) return noWorkerOfTheirOwn();
  const offered = own.policy.types.find(({ type }) => type.id === asked.typeId);
  if (offered?.type.family === "absence") return inMyTimeOff("Absence");
  if (offered?.settings.counting.per === "arrival") {
    return inMyTimeOff(`${offered.type.name} is for an Arrival, which`);
  }
  return { ...own, offered };
}

/** Why Time refused to add the Leave, as its form would say it. */
function refused(
  result: Parameters<typeof refusalText>[0],
  typeName: string | undefined,
) {
  if (result.failure === "workerNotFound") return noWorkerOfTheirOwn();
  return refuse(`${Object.values(refusalText(result, typeName)).join(". ")}.`);
}

/**
 * What asking for it would do, in Time's words, as its form says before
 * it's sent: the Type, the days and what they count, what they pass over,
 * who decides, what it leaves of the Balance, and a warning where that's
 * more than is left. With everything it was worked out from.
 */
async function summaryOf(
  context: TimeToolContext,
  { worker, policy }: { worker: TimeOffWorker; policy: EffectivePolicy },
  offered: EffectivePolicy["types"][number],
  timeOff: NewTimeOff,
) {
  const { today } = context;
  const years: number[] = [];
  for (
    let year = partsOf(timeOff.firstDay).year;
    year <= partsOf(timeOff.lastDay).year;
    year++
  ) {
    years.push(year);
  }
  const leaveYear = leaveYearOn(policy.leaveYear, timeOff.firstDay);
  const [calendarInput, read] = await Promise.all([
    context.time.workingCalendarInput(worker.id, years),
    readWorkerYear(context, { worker, policy }, leaveYear, today),
  ]);
  if (!calendarInput || !read) return noWorkerOfTheirOwn();
  const unit = unitOf(offered.settings);
  const counted = countTimeOffIn(
    unit,
    workingCalendarOf(calendarInput),
    timeOff,
  );
  const total =
    unit === "hours"
      ? counted.days.reduce((sum, { minutes }) => sum + minutes, 0)
      : counted.total;
  const passedOver = passedOverText(counted.passedOver);
  const { name: typeName } = offered.type;
  const { leaves, warnings } = leavesText(
    typeName,
    leavesOf(read.view.balances, offered.type.id, counted.days),
  );
  const { approval } = offered.settings;
  const summary = [
    `${typeName}, ${datesText(timeOff, today)}, ${countedText(total, unit)}.`,
    ...(passedOver ? [`${notCountedText(passedOver)}.`] : []),
    enteredText(approval),
    ...leaves,
    ...warnings,
  ].join(" ");
  return {
    summary,
    worked: {
      timeOff,
      state: startingState(approval),
      unit,
      counted: counted.days,
      summary,
    },
    leaveYear,
  };
}

/**
 * Asks for Leave for the User's own Worker, as My time off's form does:
 * through the function the form adds Time off by (`addTimeOff`), for the
 * Worker the page would show them (`ownWorkerOf`), asked of FGA afresh as
 * the form's action asks. It only ever adds: it never approves, declines,
 * changes or cancels.
 *
 * `propose` adds it in a transaction that's rolled back, so everything the
 * form would refuse is refused, and nothing is written. Its fingerprint is
 * of everything the summary was worked out from, the days it counts among
 * them, so a Holiday, a Closure or other Time off that has since changed
 * what it would do puts the Proposal out of date. `do` adds it with the
 * call's key in the same transaction, and `done` finds what a key added.
 *
 * It writes on Time's own today, UTC's, as the form does (ADR 0066), and
 * takes no `today` of the User's.
 */
export const requestLeave = defineTool({
  name,
  description: [
    "Asks for Leave for the User themself: one piece of Leave of one Type, from a first day to a last day. It is only ever for the User's own Leave.",
    "Calling it requests nothing. It puts a card under your reply that says exactly what would be asked for, and the Leave is asked for only if the User confirms it there. After calling it, say that the card is waiting for them to confirm and that nothing has been requested yet, and that once it is, they can change or withdraw it in My time off. Don't restate the dates or the days: the card shows them.",
    "Before calling it, look up the User's own Time off, for the Type's id and what is left, and their Working days over the dates, for which days are free. If more than one set of days or more than one Type fits what they asked, ask them which they mean first.",
    "`typeId` is a Leave Type they are offered. Absence, such as sickness, and parental leave, which is for an Arrival (its Balance has a `window`), can't be asked for here: say so, and give the link to My time off.",
    "It warns, on the card, when the Leave is more than they have left, and still asks for it. It refuses Leave that overlaps their other Time off, that has no Working day in it, or that falls outside their employment: explain the refusal in its own words, and propose nothing.",
    "It never approves, declines, changes or cancels anything.",
    "It refuses a User who has no Worker of their own.",
  ].join(" "),
  kind: "acts",
  action: "Request Leave",
  input,
  output: z.object({
    note,
    link: z.string().describe("The Leave asked for, opened in My time off."),
  }),
  async propose(asked, context: TimeToolContext) {
    const own = await ownLeaveOf(asked, context);
    if (own instanceof ToolRefusal) return own;
    const timeOff = newTimeOff(own.worker.id, asked);
    const would = await context.timeOff.addTimeOff(timeOff, context.today, {
      dryRun: true,
    });
    if (!would.ok) return refused(would, own.offered?.type.name);
    // Offered, since adding it wasn't refused.
    const said = await summaryOf(context, own, own.offered!, timeOff);
    if (said instanceof ToolRefusal) return said;
    return {
      summary: said.summary,
      fingerprint: createHash("sha256")
        .update(JSON.stringify(said.worked))
        .digest("hex"),
      link: myTimeOffLink(said.leaveYear),
    };
  },
  async done(key, context: TimeToolContext) {
    const added = await context.timeOff.timeOffOfToolKey({ key, tool: name });
    if (!added) return undefined;
    const found = await context.timeOff.workerPolicy(added.workerId);
    return {
      note: nowInMyTimeOff,
      link: myTimeOffLink(
        // My time off sends a link in another Leave year on to the right one.
        found
          ? leaveYearOn(found.policy.leaveYear, added.firstDay)
          : partsOf(added.firstDay).year,
        added.id,
      ),
    };
  },
  async do(asked, context: TimeToolContext, key) {
    const own = await ownLeaveOf(asked, context);
    if (own instanceof ToolRefusal) return own;
    const added = await context.timeOff.addTimeOff(
      newTimeOff(own.worker.id, asked),
      context.today,
      { toolKey: { key, tool: name } },
    );
    if (!added.ok) return refused(added, own.offered?.type.name);
    return {
      note: nowInMyTimeOff,
      link: myTimeOffLink(
        leaveYearOn(own.policy.leaveYear, added.value.firstDay),
        added.value.id,
      ),
    };
  },
});
