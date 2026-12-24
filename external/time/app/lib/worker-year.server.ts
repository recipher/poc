import { data, redirect, type RouterContextProvider } from "react-router";

import { settingsToFix } from "../data/occasions.server";
import { policiesDataContext } from "../data/policies.server";
import type { PoliciesData } from "../data/policies-data";
import type { TimeOffWorker } from "../data/time-off-core.server";
import { timeOffDataContext } from "../data/time-off.server";
import type { TimeOffReads } from "../data/time-off-reads.server";
import { type TimeData, timeDataContext } from "../data/workers.server";
import { pausingTimeOff } from "./accrual";
import { allowanceStripOf } from "./allowance-strip";
import { arrivalHistoryLines } from "./arrival-history";
import {
  arrivalCardsIn,
  arrivalText,
  outsideArrivalWindowNotes,
} from "./arrivals";
import { balancesOf, type StandingDay } from "./balances";
import {
  countsRolling,
  rollingCardsOf,
  rollingTypesOf,
} from "./rolling-periods";
import { rollingOfferedOf } from "./rolling-asking";
import { proRateByOf } from "./effective-policy";
import { floatingOf } from "./floating-holidays";
import { addDays, partsOf } from "./days";
import {
  goByStartDate,
  leaveYearAfter,
  leaveYearBefore,
  leaveYearHolding,
  leaveYearsNamed,
  type WorkerLeaveYears,
  yearOf,
} from "./leave-year";
import { type Unit, unitOf, waitingPeriodIn, workingUnitOf } from "./policies";
import type { EffectivePolicy } from "./effective-policy";
import type { OfferedType } from "./time-off-forms";
import { occasionCardsIn, whatForOf } from "./occasion-figures";
import { occasionHistoryLines } from "./occasion-history";
import { takingMoreBy } from "./occasions";
import {
  countsAsItsType,
  type NamedDay,
  outsideNotes,
  standingStates,
  type TimeOffState,
} from "./time-off";
import { historyLines } from "./time-off-history";
import { brokenLimitsIn } from "./limits";
import { piecesOfType } from "./scheduling";
import {
  cardRequirementsOf,
  leaveYearsReaching,
  type TypeRequirement,
} from "./requirements";
import { todayContext } from "./today.server";
import { colourIndexes } from "./type-colours";
import { uncountedOf, uncountedSince } from "./uncounted";
import { dayInUnit, workingDaysOf } from "./units";
import { workingCalendarOf } from "./working-days";

/** What a Worker's Leave year is read from: Time's data, as a User reads it. */
interface WorkerYearReads {
  time: TimeData;
  timeOff: TimeOffReads;
  policies: PoliciesData;
}

/**
 * A Worker's Leave year as My time off and their page in Team show it: in the
 * Leave year `year`, a page's `:year`, starts in, or without it the one
 * today falls in; what `readWorkerYear` reads of it, with the Time off
 * `?timeoff=<id>` opens, with its History, and the Arrival `?arrival=<id>`
 * opens, with its History, while it's shown, and, as `?for=<id>`, the
 * Occasion with its History. `path` is the page's address
 * without its year.
 *
 * Not found for a Worker Time doesn't hold or a `:year` that isn't a year.
 * An opened id the Worker has no Time off with drops the parameter
 * quietly; one in another Leave year, or with no `:year`, goes to that
 * Leave year's address, keeping the query. An Arrival's id that isn't
 * shown, or an Occasion's that isn't the Worker's, drops the parameter
 * quietly too.
 */
export async function workerYearOf(
  context: Readonly<RouterContextProvider>,
  request: Request,
  {
    workerId,
    year: param,
    path,
  }: {
    workerId: string;
    year: string | undefined;
    path: string;
  },
) {
  const today = context.get(todayContext);
  const timeOffData = context.get(timeOffDataContext);
  const found = await timeOffData.workerPolicy(workerId);
  if (!found) throw data(null, { status: 404 });
  const { policy, leaveYears } = found;
  const year = yearOf(param, leaveYears, today);
  if (year === undefined) throw data(null, { status: 404 });
  const url = new URL(request.url);
  const openedId = url.searchParams.get("timeoff");
  const opened =
    openedId === null
      ? undefined
      : await timeOffData.ownTimeOff(workerId, openedId, today);
  if (openedId !== null) {
    if (!opened) {
      url.searchParams.delete("timeoff");
      throw redirect(`${url.pathname}${url.search}`);
    }
    const { year: itsYear } = leaveYearHolding(
      leaveYears,
      opened.timeOff.firstDay,
    );
    if (itsYear !== year || param === undefined) {
      throw redirect(`${path}/${itsYear}${url.search}`);
    }
  }
  const arrivalId = url.searchParams.get("arrival");
  const openedArrival =
    arrivalId === null
      ? undefined
      : await timeOffData.openedArrival(workerId, arrivalId, today);
  if (arrivalId !== null && !openedArrival) {
    url.searchParams.delete("arrival");
    throw redirect(`${url.pathname}${url.search}`);
  }
  const itsForId = url.searchParams.get("for");
  const itsForHistory =
    itsForId === null
      ? undefined
      : await timeOffData.occasionHistory(workerId, itsForId);
  if (itsForId !== null && !itsForHistory) {
    url.searchParams.delete("for");
    throw redirect(`${url.pathname}${url.search}`);
  }
  const read = await readWorkerYear(
    {
      time: context.get(timeDataContext),
      timeOff: timeOffData,
      policies: context.get(policiesDataContext),
    },
    found,
    year,
    today,
  );
  if (!read) throw data(null, { status: 404 });
  const { view, colours } = read;
  const occasionId = opened?.timeOff.occasionId ?? null;
  const occasion = view.occasions.find(({ id }) => id === occasionId);
  const arrivalOf = (arrivalId: string | null) => {
    const arrival = view.arrivals.find(({ id }) => id === arrivalId);
    return arrival ? { arrival: arrivalText(arrival) } : {};
  };
  return {
    policy,
    leaveYears,
    worker: read.worker,
    colours,
    adjustments: read.adjustments,
    carryOvers: read.carryOvers,
    floatingInto: read.floatingInto,
    view: {
      ...view,
      openedArrival: openedArrival && {
        id: openedArrival.arrival.id,
        history: arrivalHistoryLines(openedArrival.history),
      },
      openedOccasion:
        itsForId !== null && itsForHistory
          ? { id: itsForId, history: occasionHistoryLines(itsForHistory) }
          : undefined,
      opened: opened && {
        ...opened.timeOff,
        // Time off for neither an Arrival nor an Occasion counts in its
        // Type's unit today.
        unit: countsAsItsType(opened.timeOff)
          ? typeUnitOf(policy, opened.timeOff.typeId)
          : opened.timeOff.unit,
        counted: opened.counted,
        ...(countsAgainstNothing(policy, opened.timeOff) && {
          countsAgainstNothing: true,
        }),
        ...arrivalOf(opened.timeOff.arrivalId),
        ...(occasion && {
          occasion: {
            id: occasion.id,
            version: occasion.version,
            ...whatForOf(occasion),
            history: occasionHistoryLines(
              (await timeOffData.occasionHistory(workerId, occasion.id)) ?? [],
            ),
          },
        }),
        ...(opened.open ? { open: opened.open } : {}),
        colour: colours[opened.timeOff.typeId] ?? 0,
        history: historyLines(opened.history),
        // The Limits the Block it's part of breaks.
        brokenLimits: view.brokenLimits.filter(({ timeOffIds }) =>
          timeOffIds.includes(opened.timeOff.id),
        ),
        // What cancelling it or changing its dates is judged with, while
        // it's Standing.
        ...scheduledIn(view.offered, opened.timeOff),
      },
    },
  };
}

/**
 * The Scheduling rules of `timeOff`'s Type, with the Standing Time off
 * of it they judge a change of its dates with, when it has any and is
 * among them, and the Worker's employment, which its Requirements are cut
 * down by. Opened Time off always starts in the Leave year shown, as
 * `workerYearOf` redirects to the Leave year it starts in, so it's among
 * them while it's Standing.
 */
function scheduledIn(
  offered: readonly OfferedType[],
  timeOff: { id: string; typeId: string },
) {
  const scheduling = offered.find(
    ({ id }) => id === timeOff.typeId,
  )?.scheduling;
  return scheduling?.pieces.some(({ id }) => id === timeOff.id)
    ? { scheduling }
    : {};
}

/**
 * `timeOff`, each piece with the day each of its days was given (ADR
 * 0100), notice's measure, as the Scheduling rules judge it.
 */
export async function withDaysGiven<T extends { id: string }>(
  timeOffData: Pick<TimeOffReads, "daysGiven">,
  timeOff: readonly T[],
) {
  const given = await timeOffData.daysGiven(timeOff.map(({ id }) => id));
  return timeOff.map((piece) => ({
    ...piece,
    given: given
      .filter(({ timeOffId }) => timeOffId === piece.id)
      .map(({ firstDay, lastDay, givenOn }) => ({
        firstDay,
        lastDay,
        givenOn,
      })),
  }));
}

/**
 * What `year`, a page's `:year`, names of the `leaveYears` of a `worker`
 * with their Effective `policy`, on `today`, whoever asks, a page or a
 * Tool: its first and last days, their Working days in it, their
 * Standing Time off in it, the Types they may ask for, their Balances in
 * it and the Leave years either side, Adjustments and Carry-overs
 * included, its Declined and Cancelled Time off, their Start date and
 * Leaving date (`employed`), and what of their Standing Time off falls
 * outside the two, in words (`outside`), in any Leave year. Their
 * Arrivals, each with the setting it fixed for a Type and what it counts,
 * for the form's "Which arrival?", the cards of each Type and Arrival the
 * Leave year shows beside the Balances (`arrivalCards`), and what of their
 * Standing Time off falls outside its Arrival's Window, in words
 * (`arrivalOutside`). Their Occasions, for the form's "Is it for something
 * already here?", and a card for each Type of theirs with those dated in the
 * Leave year (`occasionCards`). A card for each Type counted per Rolling period, read for
 * today whatever Leave year is asked for (`rollingCards`). The years that
 * name the Leave years before and after it (`yearBefore`, `yearAfter`).
 * None when the Copy doesn't hold the Worker, or `year` names none.
 */
export async function readWorkerYear(
  { time, timeOff: timeOffData, policies }: WorkerYearReads,
  {
    worker,
    policy,
    leaveYears,
  }: {
    worker: TimeOffWorker;
    policy: EffectivePolicy;
    leaveYears: WorkerLeaveYears;
  },
  year: number,
  today: string,
) {
  const workerId = worker.id;
  const shown = leaveYearsNamed(leaveYears, year);
  const [first, last] = [shown[0], shown.at(-1)];
  if (!first || !last) return undefined;
  const bounds = { start: first.bounds.start, end: last.bounds.end };
  const yearBefore = leaveYearBefore(leaveYears, first.bounds);
  const yearAfter = leaveYearAfter(leaveYears, last.bounds);
  // The Types with Scheduling rules (ADR 0099): their Blocks run across a
  // Leave year's ends, so the years either side are read too (and before a
  // cut-down one, the one before that).
  const ruled = policy.types.flatMap(({ type, settings: { counting } }) =>
    counting.per === "leaveYear" && (counting.schedulingRules ?? []).length > 0
      ? [
          {
            typeId: type.id,
            rules: counting.schedulingRules!,
            // What the Type's Requirements are cut down by.
            employed: {
              startDate: worker.startDate,
              leavingDate: worker.leavingDate,
              waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
            },
          },
        ]
      : [],
  );
  const around = {
    start: leaveYearsReaching(leaveYears, first.bounds).at(-1)!.bounds.start,
    end: yearAfter.bounds.end,
  };
  const [arrivals, everyOccasion] = await Promise.all([
    timeOffData.arrivals(workerId, today),
    timeOffData.occasions(workerId, today),
  ]);
  const occasions = takingMoreBy(everyOccasion, policy.types);
  // The year after too, so the form counts days picked past the Leave year,
  // and every year an Arrival's Standing Time off spans, to join its Blocks,
  // or an Occasion's, for the Working days inside its weeks.
  const spanned = [...arrivals.flatMap(({ types }) => types), ...occasions]
    .flatMap(({ standing }) => standing)
    .flatMap(({ firstDay, lastDay }) => [
      partsOf(firstDay).year,
      partsOf(lastDay).year,
    ]);
  const years = [];
  for (
    let calendarYear = Math.min(
      partsOf(ruled.length > 0 ? around.start : bounds.start).year,
      ...spanned,
    );
    calendarYear <= Math.max(partsOf(bounds.end).year + 1, ...spanned);
    calendarYear++
  ) {
    years.push(calendarYear);
  }
  const { startDate, leavingDate } = worker;
  // Days before the Start date or after the Leaving date, in any year.
  const [
    input,
    types,
    standing,
    settled,
    days,
    arrivalDays,
    adjustments,
    carryOvers,
    before,
    after,
    arrivalBefore,
    arrivalAfter,
    occasionDays,
    held,
    ruledTimeOff,
    everyDay,
    rollingAdjustments,
    recentDays,
  ] = await Promise.all([
    time.workingCalendarInput(workerId, years),
    policies.listTypes(),
    timeOffData.standingTimeOff(workerId, bounds.start, bounds.end),
    timeOffData.declinedAndCancelled(workerId, bounds.start, bounds.end),
    timeOffData.standingDays(workerId, around.start, around.end, today),
    // Leave for an Arrival, which may protect them (ADR 0085).
    timeOffData.arrivalDays(workerId, around.start, around.end),
    timeOffData.adjustments(workerId),
    timeOffData.carryOvers(workerId),
    timeOffData.standingDays(
      workerId,
      "0001-01-01",
      addDays(startDate, -1),
      today,
    ),
    leavingDate === null
      ? []
      : timeOffData.standingDays(
          workerId,
          addDays(leavingDate, 1),
          "9999-12-31",
          today,
        ),
    // Leave for an Arrival outside them too, in its own unit.
    timeOffData.arrivalDays(workerId, "0001-01-01", addDays(startDate, -1)),
    leavingDate === null
      ? []
      : timeOffData.arrivalDays(
          workerId,
          addDays(leavingDate, 1),
          "9999-12-31",
        ),
    // As an Arrival's, for an Occasion, over every year at once.
    timeOffData.occasionDays(workerId, "0001-01-01", "9999-12-31", today),
    timeOffData.heldHolidays(workerId),
    ruled.length === 0
      ? []
      : timeOffData.standingTimeOff(workerId, around.start, around.end),
    // A Rolling period runs across Leave years, so is read from them all.
    countsRolling(policy)
      ? timeOffData.standingDays(workerId, "0001-01-01", "9999-12-31", today)
      : [],
    countsRolling(policy) ? timeOffData.rollingAdjustments(workerId) : [],
    // What the form points out as counting against nothing.
    policy.types.some(({ settings }) => settings.counting.per === "occasion")
      ? timeOffData.standingDays(
          workerId,
          uncountedSince(today),
          "9999-12-31",
          today,
        )
      : [],
  ]);
  const ruledPieces = await withDaysGiven(timeOffData, ruledTimeOff);
  // What pauses a Type's Accrual in any of those years (ADR 0097),
  // a closed one's by the list its Carry-over stored.
  const pausing = await pausingTimeOff(
    policy,
    around,
    (from, to) => timeOffData.standingTimeOff(workerId, from, to),
    carryOvers,
  );

  if (!input) return undefined;
  const floatingInto = held && floatingOf(policy, held);
  const colours = colourIndexes(types.map(({ id }) => id));
  const typeNames = new Map(types.map(({ id, name }) => [id, name]));
  const named = (
    pieces: readonly (StandingDay & Pick<NamedDay, "unit">)[],
  ): NamedDay[] =>
    pieces.map(({ typeId, ...day }) => ({
      // In hours, its minutes.
      ...dayInUnit(day.unit ?? "days")(day),
      typeName: typeNames.get(typeId) ?? "Time off",
    }));
  const employed = { startDate, leavingDate };
  const calendar = workingCalendarOf(input);
  const rolling = rollingOfferedOf(
    policy,
    everyDay,
    rollingAdjustments,
    calendar,
  );
  const offered = policy.types.flatMap(
    ({ type, settings: { counting, ...settings } }): OfferedType[] => {
      const rulesFor = ruled.find(({ typeId }) => typeId === type.id);
      const uncounted =
        counting.per === "occasion"
          ? uncountedOf(recentDays, type.id, workingUnitOf({ counting }), today)
          : undefined;
      return [
        {
          id: type.id,
          name: type.name,
          family: type.family,
          approval: settings.approval,
          backdating: settings.backdating,
          unit: unitOf({ counting }),
          colour: colours[type.id] ?? 0,
          ...(counting.per === "arrival"
            ? {
                arrival: {
                  unit: counting.unit,
                  allowance: counting.allowance,
                  allowanceForSeveral: counting.allowanceForSeveral,
                  window: counting.window,
                  mostBlocks: counting.mostBlocks,
                },
              }
            : {}),
          ...(counting.per === "occasion"
            ? {
                // As a new one would fix it, so the form says what it gives.
                occasion: settingsToFix(counting, policy, calendar.workingWeek),
              }
            : {}),
          ...(uncounted ? { uncounted } : {}),
          // What new Time off of it is judged with (ADR 0103).
          ...(rolling.has(type.id) ? { rolling: rolling.get(type.id)! } : {}),
          // And under Scheduling rules (ADR 0099).
          ...(rulesFor
            ? {
                scheduling: {
                  rules: rulesFor.rules,
                  pieces: piecesOfType(ruledPieces, type.id, today),
                  leaveYears,
                  employed: rulesFor.employed,
                },
              }
            : {}),
        },
      ];
    },
  );
  const shownTypes = new Set([
    ...offered.map(({ id }) => id),
    ...standing.map(({ typeId }) => typeId),
  ]);
  const protectingDays = workingDaysOf(
    [
      ...arrivalDays,
      ...occasionDays.filter(
        ({ date }) => date >= around.start && date <= around.end,
      ),
    ],
    calendar,
  );
  const balances = [yearBefore, ...shown, yearAfter].flatMap((leaveYear) =>
    balancesOf({
      leaveYear,
      leaveYears,
      types: policy.types,
      startDate: worker.startDate,
      serviceDate: worker.serviceDate,
      leavingDate: worker.leavingDate,
      days,
      protectingDays,
      pausing,
      today,
      adjustments,
      carryOvers,
      floatingInto,
      standardDay: policy.standardDay.minutes,
      ...proRateByOf(policy, calendar),
    }).map((balance) => ({
      ...balance,
      colour: colours[balance.type.id] ?? 0,
      strip: allowanceStripOf(balance, {
        patterns: calendar.patterns ?? [],
        workingWeek: calendar.workingWeek,
        standardDay: policy.standardDay.minutes,
      }),
    })),
  );
  const view = {
    year,
    yearBefore: yearBefore.year,
    yearAfter: yearAfter.year,
    bounds,
    // Each it names, in date order: one, or where their start moved, more
    // (ADR 0106), `bounds` spanning them.
    shown: shown.map((leaveYear) => leaveYear.bounds),
    // Whether the page says they go by the Start date.
    byStartDate: goByStartDate(leaveYears, shown),
    balances,
    // The Limits their Standing Time off breaks, by Type, in the Leave year.
    brokenLimits: brokenLimitsIn({
      types: ruled,
      pieces: ruledPieces,
      calendar,
      from: bounds.start,
      to: bounds.end,
      leaveYears,
      today,
    }),
    // The Requirements that apply to them, by Type, on the Leave year's
    // card: the year before's too while its Season runs on.
    requirements: ruled.flatMap(
      ({ typeId, rules, employed }): TypeRequirement[] =>
        shown.flatMap((leaveYear) =>
          cardRequirementsOf({
            rules,
            pieces: piecesOfType(ruledPieces, typeId, today),
            calendar,
            leaveYears,
            leaveYear,
            employed,
            today,
          }).map((requirement) => ({
            ...requirement,
            typeId,
            onCardFrom: leaveYear.bounds.start,
          })),
        ),
    ),
    // Beside the Balances: a card for each Type counted per Rolling
    // period, read for today whichever Leave year this is.
    rollingCards: rollingCardsOf(
      rollingTypesOf(policy, {
        days: everyDay,
        adjustments: rollingAdjustments,
        calendar,
        today,
      }),
      today,
    ).map((card) => ({ ...card, colour: colours[card.typeId] ?? 0 })),
    // One for each Type with something of theirs dated in the Leave year.
    occasionCards: occasionCardsIn(occasions, bounds, {
      startDate,
      patterns: calendar.patterns ?? [],
      calendar,
      today,
    }).map((card) => ({
      ...card,
      typeName: typeNames.get(card.typeId) ?? "Time off",
      colour: colours[card.typeId] ?? 0,
    })),
    // And one for each Type and Arrival of theirs.
    arrivalCards: arrivalCardsIn(arrivals, bounds, calendar, today).map(
      (card) => ({
        ...card,
        typeName: typeNames.get(card.typeId) ?? "Time off",
        colour: colours[card.typeId] ?? 0,
      }),
    ),
    today,
    employed,
    outside: outsideNotes(
      employed,
      {
        before: [
          ...named(before),
          ...named(arrivalBefore),
          ...named(occasionDays.filter(({ date }) => date < startDate)),
        ],
        after: [
          ...named(after),
          ...named(arrivalAfter),
          ...named(
            occasionDays.filter(
              ({ date }) => leavingDate !== null && date > leavingDate,
            ),
          ),
        ],
      },
      today,
    ),
    // Their Standing Time off a moved Window left outside, in words.
    arrivalOutside: arrivals
      .filter(({ shown }) => shown)
      .flatMap((arrival) =>
        outsideArrivalWindowNotes(
          arrival,
          (id) => typeNames.get(id) ?? "Time off",
          calendar,
          { named: true },
        ),
      ),
    // Whether they're Archived, when nobody edits their Arrivals.
    archived: worker.archived,
    typeNames: Object.fromEntries(typeNames),
    calendar,
    offered,
    // Theirs, so for the Worker and their Approvers alone: the pages that
    // read this ask `owner` or `can_manage_time` first.
    arrivals: arrivals.map(
      ({ id, kind, children, expectedDate, actualDate, shown, types }) => ({
        id,
        kind,
        children,
        expectedDate,
        actualDate,
        shown,
        types,
      }),
    ),
    // As the Arrivals: for the Worker and their Approvers alone.
    occasions,
    timeOff: standing.map((piece) => ({
      ...piece,
      colour: colours[piece.typeId] ?? 0,
    })),
    declinedAndCancelled: settled,
    keyTypes: types
      .filter(({ id }) => shownTypes.has(id))
      .map(({ id, name }) => ({ id, name, colour: colours[id] ?? 0 })),
  };
  // The Effective Policy stays on the server, for what the page works out
  // of it, with the Worker, each Type's colour, their Adjustments and
  // Carry-overs, and their Floating Holidays; and every Type, for what
  // a Tool says of one.
  return {
    policy,
    worker,
    types,
    colours,
    adjustments,
    carryOvers,
    floatingInto,
    view,
  };
}

/**
 * The unit `policy` counts Time off for no Arrival or Occasion of the Type
 * with `typeId` in: days where it doesn't offer it.
 */
const typeUnitOf = (policy: EffectivePolicy, typeId: string): Unit => {
  const offered = policy.types.find(({ type }) => type.id === typeId);
  return offered ? workingUnitOf(offered.settings) : "days";
};

/**
 * Whether `timeOff`, Standing, counts against nothing by `policy`: it's for
 * neither an Arrival nor an Occasion, and its Type counts per Occasion.
 */
export const countsAgainstNothing = (
  policy: EffectivePolicy,
  timeOff: {
    typeId: string;
    state: TimeOffState;
    arrivalId: string | null;
    occasionId: string | null;
  },
) =>
  countsAsItsType(timeOff) &&
  (standingStates as readonly TimeOffState[]).includes(timeOff.state) &&
  policy.types.some(
    ({ type, settings }) =>
      type.id === timeOff.typeId && settings.counting.per === "occasion",
  );
