import type { RouterContextProvider } from "react-router";

import type { TimeOffWorker } from "../data/time-off-core.server";
import { timeOffDataContext } from "../data/time-off.server";
import {
  type Adjustment,
  balancesOf,
  carriedUsedText,
  leavesOf,
  leavesText,
} from "./balances";
import { pausingTimeOff } from "./accrual";
import type { CarryOver } from "./carry-overs";
import { clashOf, type Clash } from "./clash";
import { type EffectivePolicy, proRateByOf } from "./effective-policy";
import type { FloatingInto } from "./floating-holidays";
import { leaveYearBounds, leaveYearOn } from "./leave-year";
import {
  arrivalLeavesOf,
  type ArrivalShown,
  arrivalText,
  fixedAllowanceOf,
  fixedWindowOf,
} from "./arrivals";
import { blocksOf } from "./blocks";
import { brokenLimitsOf } from "./limits";
import { piecesOfType } from "./scheduling";
import type { OfferedType } from "./time-off-forms";
import { countedText } from "./units";
import { columnDaysOf, spanDaysOf } from "./day-lengths";
import { type Unit, workingUnitOf } from "./policies";
import { todayContext } from "./today.server";
import { withDaysGiven } from "./worker-year.server";
import type { WorkingCalendar } from "./working-days";

/**
 * A Worker's Requested requests as Team's cards show them, each with what
 * it leaves of its Type's Balances, a shortfall warned of, the carried
 * days it uses that would otherwise lapse, and the clash it makes with
 * the rest of the Worker's Account: none for an Unallocated Worker. A
 * request for an Arrival says which, what it counts in its own unit and
 * what it leaves of the Arrival's Allowance, never of a Balance, warning of a deficit or Blocks past the most. `colours` are each Type's place in the palette, `adjustments`
 * and `carryOvers` the Worker's Adjustments and Carry-overs, and
 * `floatingInto` the Type their Holidays float into, which their Entitlements include.
 * After its warnings, each Limit of its Type's Scheduling rules the Block
 * it's part of breaks (`brokenLimits`), which approving it agrees to,
 * however far from the Leave year shown it is.
 */
export async function requestsToDecideOf(
  context: Readonly<RouterContextProvider>,
  {
    worker,
    policy,
    colours,
    adjustments,
    carryOvers,
    floatingInto,
    view: { arrivals, calendar, offered: offeredTypes },
  }: {
    worker: TimeOffWorker;
    policy: EffectivePolicy;
    colours: Record<string, number>;
    adjustments: readonly Adjustment[];
    carryOvers: readonly CarryOver[];
    floatingInto?: FloatingInto | undefined;
    /**
     * Their Arrivals, their Working days, which join Blocks, and the Types
     * they may ask for, with their Scheduling rules.
     */
    view: {
      arrivals: readonly ArrivalShown[];
      calendar: WorkingCalendar;
      offered: readonly OfferedType[];
    };
  },
) {
  const today = context.get(todayContext);
  const timeOffData = context.get(timeOffDataContext);
  const requests = await timeOffData.requestsToDecide(worker.id);
  if (requests.length === 0) return [];
  // Every Leave year the requests fall in, and its Balances as they stand.
  const years = new Set<number>();
  for (const request of requests) {
    for (const { date } of request.counted) {
      years.add(leaveYearOn(policy.leaveYear, date));
    }
  }
  const sorted = [...years].sort((a, b) => a - b);
  const days =
    sorted.length === 0
      ? []
      : await timeOffData.standingDays(
          worker.id,
          leaveYearBounds(policy.leaveYear, sorted[0]!).start,
          leaveYearBounds(policy.leaveYear, sorted.at(-1)!).end,
          today,
        );
  // What pauses a Type's Accrual in those years (ADR 0097).
  const pausing =
    sorted.length === 0
      ? []
      : await pausingTimeOff(policy, sorted[0]!, sorted.at(-1)!, (from, to) =>
          timeOffData.standingTimeOff(worker.id, from, to),
        );
  const balances = sorted.flatMap((year) =>
    balancesOf({
      leaveYear: policy.leaveYear,
      types: policy.types,
      year,
      startDate: worker.startDate,
      leavingDate: worker.leavingDate,
      days,
      pausing,
      today,
      adjustments,
      carryOvers,
      floatingInto,
      standardDay: policy.standardDay.minutes,
      ...proRateByOf(policy, calendar),
    }),
  );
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
    const year = leaveYearOn(policy.leaveYear, request.firstDay);
    const around = await timeOffData.standingTimeOff(
      worker.id,
      leaveYearBounds(policy.leaveYear, year - 1).start,
      leaveYearBounds(policy.leaveYear, year + 1).end,
    );
    return {
      ...scheduling,
      pieces: piecesOfType(
        await withDaysGiven(timeOffData, around),
        request.typeId,
        today,
      ),
    };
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
      const amount = countedText(request.days ?? 0, request.unit);
      // Its days as columns, for any but leave in weeks.
      const columnsOf = (unit: Unit) =>
        unit === "weeks" || request.lastDay === null
          ? []
          : columnDaysOf(
              calendar,
              spanDaysOf(
                calendar,
                { ...request, lastDay: request.lastDay },
                counted,
              ),
            );
      if (arrival && fixed) {
        const asking = request.days ?? 0;
        return {
          ...request,
          colour: colours[request.typeId] ?? 0,
          daysText: amount,
          columns: columnsOf(fixed.setting.unit),
          arrival: arrivalText(arrival),
          counts: true,
          // Its own days are among the Arrival's Standing Time off already.
          ...arrivalLeavesOf({
            typeName: request.typeName,
            unit: fixed.setting.unit,
            allowance: fixedAllowanceOf(fixed, arrival.children),
            mostBlocks: fixed.setting.mostBlocks,
            counted: fixed.counted - asking,
            asking,
            blocks: blocksOf(fixed.standing, calendar).length,
            window: fixedWindowOf(arrival, fixed),
          }),
          carriedUsed: [] as string[],
          brokenLimits: [] as string[],
          clash,
        };
      }
      const counts = balances.some(({ type }) => type.id === request.typeId);
      // Leave not for an Arrival counts in its Type's unit today.
      const offered = policy.types.find(
        ({ type }) => type.id === request.typeId,
      );
      const unit = offered ? workingUnitOf(offered.settings) : request.unit;
      const scheduling = await schedulingAround(
        offeredTypes.find(({ id }) => id === request.typeId)?.scheduling,
        request,
      );
      return {
        ...request,
        unit,
        colour: colours[request.typeId] ?? 0,
        daysText:
          unit === "hours"
            ? countedText(
                counted.reduce((sum, { minutes }) => sum + minutes, 0),
                unit,
              )
            : amount,
        columns: columnsOf(unit),
        arrival: undefined as string | undefined,
        counts,
        ...leavesText(
          request.typeName,
          leavesOf(balances, request.typeId, counted, { awaiting: true }),
        ),
        carriedUsed: carriedUsedText(
          balances,
          request.typeId,
          counted,
          days,
          today,
        ),
        // The Limits the Block it's part of breaks, never agreed while
        // it's Requested (ADR 0099).
        brokenLimits: scheduling
          ? brokenLimitsOf({
              ...scheduling,
              calendar,
              requirements: { ...scheduling, today },
            })
              .filter(({ timeOffIds }) => timeOffIds.includes(request.id))
              .map(({ line }) => line)
          : [],
        clash,
      };
    }),
  );
}

/** A request as its card shows it. */
export type RequestToDecideView = Awaited<
  ReturnType<typeof requestsToDecideOf>
>[number];

/**
 * A card in "To decide": a request of its own, or everything Requested
 * for one Arrival, of any Type, earliest first, decided together or one
 * by one. `accepts` while none of the Arrival's leave is Approved, as
 * approving any of it accepts the Arrival too.
 */
export type DecisionCard =
  | { kind: "request"; request: RequestToDecideView }
  | {
      kind: "arrival";
      arrivalId: string;
      arrival: string;
      accepts: boolean;
      requests: RequestToDecideView[];
    };

/**
 * `requests` as cards, in their order: one for each Arrival, where its
 * first request was, holding all of that Arrival's, and one for each
 * other request. `arrivals` are the Worker's.
 */
export function decisionCardsOf(
  requests: readonly RequestToDecideView[],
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
      // Approved (or Recorded) leave is all that's taken or booked.
      accepts: !arrival.types.some(({ taken, booked }) => taken + booked > 0),
      requests: [request],
    };
    byArrival.set(arrival.id, added);
    cards.push(added);
  }
  return cards;
}
