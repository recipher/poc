import type { RouterContextProvider } from "react-router";

import {
  type TimeOff,
  type TimeOffWorker,
  yearsTouching,
} from "../data/time-off-core.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timeDataContext } from "../data/workers.server";
import {
  type ApproverRoles,
  type Deciding,
  decidingOf,
} from "./approval-steps";
import { leavesOf } from "./leaves";
import { carriedUsedText } from "./leaves-text";
import {
  approvingForArrival,
  approvingForOccasion,
  approvingInRolling,
  approvingOf,
} from "./approving";
import {
  askingInRolling,
  otherDaysOf,
  overRollingText,
} from "./rolling-asking";
import { clashOf, type Clash } from "./clash";
import { addDays } from "./days";
import {
  dateCountedIn,
  type CountedInByDate,
  runsCountedIn,
} from "./day-counts";
import { daysOffBesideText } from "./days-off-beside";
import type { EffectivePolicy } from "./effective-policy";
import {
  leaveYearHolding,
  leaveYearsHolding,
  type WorkerLeaveYears,
} from "./leave-year";
import {
  type ArrivalShown,
  arrivalText,
  fixedAllowanceOf,
  fixedWindowOf,
  outsideArrivalWindowNotes,
} from "./arrivals";
import { blocksOf } from "./blocks";
import { brokenLimitsOf } from "./limits";
import { spanJudgedOver } from "./requirements";
import { piecesOfType } from "./scheduling";
import { outsideNotes, type TimeOffSpan } from "./time-off";
import type { OfferedType } from "./time-off-forms";
import {
  occasionLeavesOf,
  occasionsBeside,
  whatForOf,
} from "./occasion-figures";
import type { OccasionShown } from "./occasions";
import { uncountedText } from "./uncounted";
import { countsEveryDay, heldInMinutes, type Unit } from "./unit-facts";
import { countedText, dayInUnit } from "./units";
import { columnDaysOf, daysSentence, spanDaysOf } from "./day-lengths";
import { familyNames, workingUnitOf } from "./policies";
import { todayContext } from "./today.server";
import { withDaysGiven } from "./worker-year.server";
import { type WorkingCalendar, workingCalendarOf } from "./working-days";

/**
 * What a request is flagged for where there's no room for its card: it's
 * part of a Block that breaks a Limit, or is asked for too late (`limit`),
 * or it's more than what's left of what it counts against (`deficit`).
 */
export type RequestWarning = "limit" | "deficit";

/** The warnings that hold, in one order. */
const warningsOf = (holds: Partial<Record<RequestWarning, boolean>>) =>
  (["limit", "deficit"] as const).filter((warning) => holds[warning]);

/**
 * A Worker's Requested requests as Team's cards show them, each with what
 * `approving` it agrees to, with what's left before and after, and the
 * clash it makes with the rest of the Worker's Account: none for an
 * Unallocated Worker. A request for an Arrival counts in its own unit,
 * against the Arrival's Allowance, never a Balance, as one for an Occasion
 * does against that alone, with its date and the Worker's others of its Type
 * (`itsFor`). A Limit the Block it's
 * part of breaks is among what approving agrees to, however far from the
 * Leave year shown it is. `colours` are each Type's place in the palette.
 * With `only`, the requests with those ids alone, the others still counted
 * in what's left.
 */
export async function requestsToDecideOf(
  context: Readonly<RouterContextProvider>,
  {
    worker,
    policy,
    leaveYears,
    colours,
    only,
    view: { arrivals, occasions, calendar, offered: offeredTypes },
  }: {
    worker: TimeOffWorker;
    policy: EffectivePolicy;
    leaveYears: WorkerLeaveYears;
    colours: Record<string, number>;
    only?: readonly string[];
    /**
     * Their Arrivals and Occasions, their Working days, which join Blocks,
     * and the Types they may ask for, with their Scheduling rules and
     * what a Rolling period is judged with.
     */
    view: {
      arrivals: readonly ArrivalShown[];
      occasions: readonly OccasionShown[];
      calendar: WorkingCalendar;
      offered: readonly OfferedType[];
    };
  },
) {
  const today = context.get(todayContext);
  const timeOffData = context.get(timeOffDataContext);
  const requests = (await timeOffData.requestsToDecide(worker.id)).filter(
    ({ id }) => !only || only.includes(id),
  );
  if (requests.length === 0) return [];
  // Every Leave year the requests fall in, as it stands.
  const requestedDates = requests.flatMap(({ counted }) =>
    counted.map(({ date }) => date),
  );
  const [figures, countedRuns] = await Promise.all([
    timeOffData.leaveYearFigures([worker.id], {
      today,
      years: (theirs) => leaveYearsHolding(theirs.leaveYears, requestedDates),
      policies: { policyOf: () => policy },
    }),
    timeOffData.countedRuns(worker.id),
  ]);
  const years = figures.get(worker.id)?.years ?? [];
  const balances = years.flatMap((figured) => figured.balances);
  const days = years.flatMap((figured) => figured.days);
  /**
   * `scheduling` as a request of it is judged with: the Standing Time off
   * the Leave year shown read, or, for one outside it, the Type's around
   * its own Leave years, so a far-off request's Block is judged too.
   */
  const schedulingAround = async (
    scheduling: OfferedType["scheduling"],
    request: { id: string; typeId: string; firstDay: string },
  ) => {
    if (!scheduling || scheduling.pieces.some(({ id }) => id === request.id)) {
      return scheduling;
    }
    const { bounds } = leaveYearHolding(leaveYears, request.firstDay);
    const { start, end } = spanJudgedOver(leaveYears, bounds);
    const around = await timeOffData.standingTimeOff(worker.id, start, end);
    return {
      ...scheduling,
      pieces: piecesOfType(
        await withDaysGiven(timeOffData, around),
        request.typeId,
        today,
      ),
    };
  };
  /**
   * The days off a request counted by `counts` stops just short of, by the
   * Holidays of its own years, whichever Leave year is shown.
   */
  const daysOffBesideOf = async (counts: CountedInByDate, request: TimeOff) => {
    const { firstDay, lastDay } = request;
    // Neither end would say any, so nothing's read.
    if (
      [firstDay, lastDay ?? firstDay].every(
        (end) => dateCountedIn(counts, end).unit !== "calendarDays",
      )
    ) {
      return undefined;
    }
    const from = addDays(firstDay, -31);
    const to = addDays(lastDay ?? firstDay, 31);
    const [input, standing] = await Promise.all([
      context
        .get(timeDataContext)
        .workingCalendarInput(worker.id, yearsTouching(from, to)),
      timeOffData.standingTimeOff(worker.id, from, to),
    ]);
    return daysOffBesideText({
      counts,
      calendar: input ? workingCalendarOf(input) : calendar,
      span: request,
      employed: worker,
      standing,
      own: request.id,
      today,
      forApprover: true,
    });
  };
  return Promise.all(
    requests.map(async ({ counted, ...request }) => {
      const dates = counted.map(({ date }) => date);
      const clashes = await timeOffData.accountClashes(worker.id, dates, today);
      const clash: Clash | null = clashes
        ? clashOf({ ...clashes, dates, calendar })
        : null;
      const arrival = arrivals.find(({ id }) => id === request.arrivalId);
      const fixed = arrival?.types.find(
        ({ typeId }) => typeId === request.typeId,
      );
      const asked = offeredTypes.find(({ id }) => id === request.typeId);
      const occasion = occasions.find(({ id }) => id === request.occasionId);
      const fixedUnit = fixed?.setting.unit ?? occasion?.setting.unit;
      const amount = countedText(request.days ?? 0, request.unit);
      const inWords = (unit: Unit) =>
        heldInMinutes(unit)
          ? countedText(
              counted.reduce((sum, { minutes }) => sum + minutes, 0),
              unit,
            )
          : amount;
      const { startDate, leavingDate } = worker;
      const named = counted.map((day) => ({
        typeName: request.typeName,
        state: "requested" as const,
        date: day.date,
        amount: dayInUnit(fixedUnit ?? "days")(day).amount,
        ...(fixedUnit ? { unit: fixedUnit } : {}),
      }));
      const outside = outsideNotes(
        worker,
        {
          before: named.filter(({ date }) => date < startDate),
          after: named.filter(
            ({ date }) => leavingDate !== null && date > leavingDate,
          ),
        },
        today,
      );
      const spanDays =
        request.lastDay === null
          ? []
          : spanDaysOf(
              calendar,
              { ...request, lastDay: request.lastDay },
              counted,
            );
      // Its days as columns, for any but leave in weeks or calendar days,
      // which says those it doesn't count.
      const columnsOf = (unit: Unit) =>
        countsEveryDay(unit) ? [] : columnDaysOf(calendar, spanDays);
      const notCountedOf = (unit: Unit) =>
        unit === "calendarDays"
          ? daysSentence(request.typeName, unit, calendar, spanDays)
          : undefined;
      if (arrival && fixed) {
        const asking = request.days ?? 0;
        const allowance = fixedAllowanceOf(fixed, arrival.children);
        return {
          ...request,
          colour: colours[request.typeId] ?? 0,
          daysText: amount,
          columns: columnsOf(fixed.setting.unit),
          notCounted: notCountedOf(fixed.setting.unit),
          daysOffBeside: await daysOffBesideOf(fixed.setting, request),
          // Its own days are among the Arrival's Standing Time off already.
          approving: approvingForArrival({
            typeName: request.typeName,
            unit: fixed.setting.unit,
            allowance,
            mostBlocks: fixed.setting.mostBlocks,
            counted: fixed.counted - asking,
            asking,
            blocks: blocksOf(fixed.standing, calendar).length,
            window: fixedWindowOf(arrival, fixed),
            outside: [
              // Its own days a moved Window left outside.
              ...outsideArrivalWindowNotes(
                {
                  ...arrival,
                  types: [
                    {
                      ...fixed,
                      standing: fixed.standing.filter((span) =>
                        isSpanOf(span, request),
                      ),
                    },
                  ],
                },
                () => request.typeName,
                calendar,
              ),
              ...outside,
            ],
          }),
          warnings: warningsOf({
            deficit: allowance !== null && fixed.counted > allowance,
          }),
          clash,
          itsFor: undefined,
        };
      }
      if (occasion) {
        const asking = counted
          .map(dayInUnit(occasion.setting.unit))
          .reduce((sum, { amount }) => sum + amount, 0);
        const by = {
          startDate,
          patterns: calendar.patterns ?? [],
          calendar,
          today,
        };
        const beside = occasionsBeside(occasion, occasions, by);
        const without = {
          // Its own days are among those awaiting a decision already.
          occasion: {
            ...occasion,
            awaiting: occasion.awaiting - asking,
            standing: occasion.standing.filter(
              (span) => !isSpanOf(span, request),
            ),
          },
          asked: {
            // Only Open Absence has no last day, and it's never Requested.
            span: { ...request, lastDay: request.lastDay ?? request.firstDay },
            days: counted,
          },
        };
        const { after } = occasionLeavesOf(without.occasion, without.asked, by);
        return {
          ...request,
          colour: colours[request.typeId] ?? 0,
          daysText: inWords(request.unit),
          columns: columnsOf(request.unit),
          notCounted: notCountedOf(request.unit),
          daysOffBeside: await daysOffBesideOf(request, request),
          approving: approvingForOccasion({
            ...without,
            worker: by,
            sameAgain: beside.again,
            uncounted: asked?.uncounted
              ? [uncountedText(request.typeName, asked.uncounted)]
              : [],
            outside,
          }),
          warnings: warningsOf({ deficit: (after.left ?? 0) < 0 }),
          itsFor: {
            ...whatForOf(occasion),
            version: occasion.version,
            same: beside.same,
            others: beside.others,
          },
          clash,
        };
      }
      const counts = balances.some(({ type }) => type.id === request.typeId);
      // Time off for neither an Arrival nor an Occasion counts in its Type's
      // unit today.
      const offered = policy.types.find(
        ({ type }) => type.id === request.typeId,
      );
      const unit = offered ? workingUnitOf(offered.settings) : request.unit;
      const scheduling = await schedulingAround(asked?.scheduling, request);
      const asking =
        asked?.rolling &&
        askingInRolling({
          // Its own days are among the Worker's Standing days already.
          rolling: {
            ...asked.rolling,
            days: otherDaysOf(asked.rolling.days, counted),
          },
          asked: counted,
          from: request.firstDay,
          patterns: calendar.patterns ?? [],
          today,
        });
      const leaves = counts
        ? leavesOf(balances, request.typeId, counted, { awaiting: true })
        : undefined;
      // The Limits the Block it's part of breaks, never agreed while it's
      // Requested (ADR 0099).
      const brokenLimits = scheduling
        ? brokenLimitsOf({
            ...scheduling,
            calendar,
            requirements: { ...scheduling, today },
          }).filter(({ timeOffIds }) => timeOffIds.includes(request.id))
        : [];
      return {
        ...request,
        unit,
        colour: colours[request.typeId] ?? 0,
        daysText: inWords(unit),
        columns: columnsOf(unit),
        notCounted: notCountedOf(unit),
        daysOffBeside: await daysOffBesideOf(
          runsCountedIn(countedRuns.get(request.typeId), {
            unit,
            dayCount: request.dayCount,
          }),
          request,
        ),
        approving: asking
          ? approvingInRolling({ asking, family: request.family, outside })
          : approvingOf({
              typeName: request.typeName,
              leaves,
              brokenLimits: brokenLimits.map(({ line }) => line),
              outside,
              uncounted: asked?.occasion !== undefined,
              carriedUsed: carriedUsedText(
                balances,
                request.typeId,
                counted,
                days,
                today,
              ),
            }),
        warnings: warningsOf({
          limit: brokenLimits.length > 0,
          deficit: asking
            ? overRollingText(asking, familyNames[request.family]).length > 0
            : leaves?.some(({ more }) => more > 0),
        }),
        clash,
        itsFor: undefined,
      };
    }),
  );
}

/**
 * Whether `span`, of an Arrival's or an Occasion's Standing Time off, is
 * `request`'s: no two of a Worker's overlap, so its ends tell.
 */
const isSpanOf = (span: TimeOffSpan, request: TimeOff) =>
  span.firstDay === request.firstDay &&
  span.lastDay === request.lastDay &&
  span.startsAfternoon === request.startsAfternoon &&
  span.endsMorning === request.endsMorning;

/**
 * What of the Worker's Standing Time off falls outside its Arrival's
 * Window, in words, but for `requests`, whose cards each say their own.
 */
export function arrivalOutsideBeside(
  requests: readonly RequestToDecideView[],
  {
    arrivals,
    typeNames,
    calendar,
  }: {
    arrivals: readonly ArrivalShown[];
    typeNames: Record<string, string>;
    calendar: WorkingCalendar;
  },
) {
  return arrivals
    .filter(({ shown }) => shown)
    .flatMap((arrival) =>
      outsideArrivalWindowNotes(
        {
          ...arrival,
          types: arrival.types.map((fixed) => ({
            ...fixed,
            standing: fixed.standing.filter(
              (span) => !requests.some((request) => isSpanOf(span, request)),
            ),
          })),
        },
        (id) => typeNames[id] ?? "Time off",
        calendar,
        { named: true },
      ),
    );
}

/** A request as its card shows it. */
export type RequestToDecideView = Omit<
  Awaited<ReturnType<typeof requestsToDecideOf>>[number],
  "approval"
>;

/** A request's card with what the User may do with its current step. */
export type RequestToDecideCard = RequestToDecideView & { deciding: Deciding };

/**
 * `requests` each with what the User with `userId`, who is `roles` to their
 * Worker, may do with its current step, and no more of its steps.
 */
export const withDeciding = (
  requests: Awaited<ReturnType<typeof requestsToDecideOf>>,
  roles: ApproverRoles,
  userId: string,
): RequestToDecideCard[] =>
  requests.map(({ approval, ...request }) => ({
    ...request,
    deciding: decidingOf(approval, roles, userId),
  }));

/**
 * A card in "To decide": a request of its own, or everything Requested
 * for one Arrival, of any Type, earliest first, decided together or one
 * by one. `accepts` while none of the Arrival's leave is Approved, when
 * approving which of it accepts the Arrival too: `all` or `some`, as the
 * User may, each at its last Approval step.
 */
export type DecisionCard =
  | { kind: "request"; request: RequestToDecideCard }
  | {
      kind: "arrival";
      arrivalId: string;
      arrival: string;
      accepts?: "all" | "some";
      requests: RequestToDecideCard[];
    };

/**
 * `requests` as cards, in their order: one for each Arrival, where its
 * first request was, holding all of that Arrival's, and one for each
 * other request. `arrivals` are the Worker's.
 */
export function decisionCardsOf(
  requests: readonly RequestToDecideCard[],
  arrivals: readonly ArrivalShown[],
): DecisionCard[] {
  const cards: DecisionCard[] = [];
  const byArrival = new Map<
    string,
    Extract<DecisionCard, { kind: "arrival" }>
  >();
  for (const request of requests) {
    const arrival = arrivals.find(({ id }) => id === request.arrivalId);
    if (!arrival) {
      cards.push({ kind: "request", request });
      continue;
    }
    const card = byArrival.get(arrival.id);
    if (card) {
      card.requests.push(request);
      continue;
    }
    const added = {
      kind: "arrival" as const,
      arrivalId: arrival.id,
      arrival: arrivalText(arrival),
      requests: [request],
    };
    byArrival.set(arrival.id, added);
    cards.push(added);
  }
  return cards.map((card) => {
    if (card.kind === "request") return card;
    // Approved (or Recorded) leave is all that's taken or booked.
    const accepted = arrivals
      .find(({ id }) => id === card.arrivalId)!
      .types.some(({ taken, booked }) => taken + booked > 0);
    const approves = card.requests.filter(
      ({ deciding: { last, passing } }) => last && passing.may !== "nothing",
    ).length;
    if (accepted || approves === 0) return card;
    const accepts = approves === card.requests.length ? "all" : "some";
    return { ...card, accepts };
  });
}
