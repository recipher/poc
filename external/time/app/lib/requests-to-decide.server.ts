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
import type { CarryOver } from "./carry-overs";
import { clashOf, type Clash } from "./clash";
import type { EffectivePolicy } from "./effective-policy";
import type { FloatingInto } from "./floating-holidays";
import { leaveYearBounds, leaveYearOn } from "./leave-year";
import {
  allowanceOf,
  arrivalLeavesText,
  arrivalText,
  arrivalWindowOf,
  countedText,
} from "./arrivals";
import { todayContext } from "./today.server";

/**
 * A Worker's Requested requests as Team's cards show them, each with what
 * it leaves of its Type's Balances, a shortfall warned of, the carried
 * days it uses that would otherwise lapse, and the clash it makes with
 * the rest of the Worker's Account: none for an Unallocated Worker. A
 * request for an Arrival says which, what it counts in its own unit and
 * what it leaves of the Arrival's Allowance, never of a Balance. `colours` are each Type's place in the palette, `adjustments`
 * and `carryOvers` the Worker's Adjustments and Carry-overs, and
 * `floatingInto` the Type their Holidays float into, which their Entitlements include.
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
  }: {
    worker: TimeOffWorker;
    policy: EffectivePolicy;
    colours: Record<string, number>;
    adjustments: readonly Adjustment[];
    carryOvers: readonly CarryOver[];
    floatingInto?: FloatingInto | undefined;
  },
) {
  const today = context.get(todayContext);
  const timeOffData = context.get(timeOffDataContext);
  const requests = await timeOffData.requestsToDecide(worker.id);
  if (requests.length === 0) return [];
  const arrivals = requests.some(({ arrivalId }) => arrivalId !== null)
    ? await timeOffData.arrivals(worker.id)
    : [];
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
  const balances = sorted.flatMap((year) =>
    balancesOf({
      leaveYear: policy.leaveYear,
      types: policy.types,
      year,
      startDate: worker.startDate,
      leavingDate: worker.leavingDate,
      days,
      today,
      adjustments,
      carryOvers,
      floatingInto,
    }),
  );
  return Promise.all(
    requests.map(async ({ counted, ...request }) => {
      const dates = counted.map(({ date }) => date);
      const clashes = await timeOffData.accountClashes(worker.id, dates, today);
      const clash: Clash | null = clashes
        ? clashOf({ ...clashes, dates })
        : null;
      const arrival = arrivals.find(({ id }) => id === request.arrivalId);
      const fixed = arrival?.types.find(
        ({ typeId }) => typeId === request.typeId,
      );
      const amount = countedText(request.days ?? 0, request.unit);
      if (arrival && fixed) {
        const asking = request.days ?? 0;
        return {
          ...request,
          colour: colours[request.typeId] ?? 0,
          daysText: amount,
          arrival: arrivalText(arrival),
          counts: true,
          leaves: [
            arrivalLeavesText({
              unit: fixed.setting.unit,
              allowance: allowanceOf(fixed.setting, arrival.children),
              counted: fixed.counted - asking,
              asking,
              window: arrivalWindowOf(arrival, fixed.setting),
            }),
          ],
          warnings: [] as string[],
          carriedUsed: [] as string[],
          clash,
        };
      }
      const counts = balances.some(({ type }) => type.id === request.typeId);
      return {
        ...request,
        colour: colours[request.typeId] ?? 0,
        daysText: amount,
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
        clash,
      };
    }),
  );
}

/** A request as its card shows it. */
export type RequestToDecideView = Awaited<
  ReturnType<typeof requestsToDecideOf>
>[number];
