import type { ManagerSummary } from "@poc/tools/time-home";
import type { RouterContextProvider } from "react-router";

import { homeDataContext, type SummarisedWorker } from "../data/home.server";
import { policiesDataContext } from "../data/policies.server";
import type { TimeOff } from "../data/time-off-core.server";
import type { RequestToDecide } from "../data/time-off-reads.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { addDays } from "../lib/days";
import { groupedBy } from "../lib/grouped";
import { leaveYearHolding } from "../lib/leave-year";
import { missingWindow } from "../lib/missing-days";
import {
  requestsToDecideOf,
  type RequestToDecideView,
} from "../lib/requests-to-decide.server";
import { nowOn, todayContext } from "../lib/today.server";
import { heldInMinutes } from "../lib/unit-facts";
import type { WaitingRequest } from "../lib/waiting-requests";
import { readWorkerYear } from "../lib/worker-year.server";

const whosOffDays = 14;

const listSize = 5;

type Managed = ManagerSummary["whosOff"]["today"][number];
type Request = ManagerSummary["leaveToDecide"]["items"][number];

/** Time off with `Whose`: what the summary says of its Worker besides their name. */
type Item<Whose> = Omit<Managed, "account"> & Whose;

interface TeamSummary<Whose> {
  attention: ManagerSummary["attention"];
  leaveToDecide: {
    items: (Item<Whose> & Pick<Request, "unit" | "amount" | "warnings">)[];
    hasMore: boolean;
  };
  whosOff: {
    today: Item<Whose>[];
    upcoming: { items: Item<Whose>[]; hasMore: boolean };
  };
}

/**
 * Who's off among `workers`, which of their requests `waiting` the User is
 * to decide, by first day, and what else needs attention of those with an id
 * in `attended`, which leaves out the User's own. Queries scale O(1) with
 * Worker count, except for Workers with Open Absence and listed requests.
 */
export async function teamSummaryOf<Whose>(
  context: Readonly<RouterContextProvider>,
  workers: readonly SummarisedWorker<Whose>[],
  {
    attended,
    waiting,
  }: { attended: string[]; waiting: readonly WaitingRequest[] },
): Promise<TeamSummary<Whose>> {
  const homeData = context.get(homeDataContext);
  const byId = new Map(workers.map((worker) => [worker.id, worker]));
  const today = context.get(todayContext);
  const requests = waiting.filter(({ worker }) => byId.has(worker.id));
  const [listed, missing, open, unbookedRequirements, whosOff] =
    await Promise.all([
      context
        .get(timeOffDataContext)
        .requestsWith(requests.slice(0, listSize).map(({ id }) => id)),
      context.get(timesheetDataContext).missingCounts(attended, {
        since: addDays(today, -missingWindow),
        now: nowOn(today),
      }),
      homeData.openlyAbsent(attended),
      homeData.unbookedRequirementsAmong(attended, today),
      whosOffAmong(context, byId, today),
    ]);
  return {
    attention: {
      requestedLeave: requests.length,
      missingTimesheetDays: Object.values(missing).reduce((a, b) => a + b, 0),
      openAbsences: {
        count: open.length,
        workerId: open.length === 1 ? open[0]! : null,
      },
      unbookedRequirements,
    },
    leaveToDecide: {
      items: await toDecide(
        context,
        requests.flatMap(
          ({ id }) => listed.find((each) => each.id === id) ?? [],
        ),
        byId,
        today,
      ),
      hasMore: requests.length > listSize,
    },
    whosOff,
  };
}

const itemOf = <Whose>(
  piece: TimeOff,
  { id, name, whose }: SummarisedWorker<Whose>,
): Item<Whose> => ({
  id: piece.id,
  workerId: id,
  workerName: name,
  ...whose,
  typeName: piece.typeName,
  firstDay: piece.firstDay,
  lastDay: piece.lastDay,
  startsAfternoon: piece.startsAfternoon,
  endsMorning: piece.endsMorning,
});

// Read a Worker at a time so requests don't hold the DB pool.
async function toDecide<Whose>(
  context: Readonly<RouterContextProvider>,
  requests: readonly RequestToDecide[],
  byId: ReadonlyMap<string, SummarisedWorker<Whose>>,
  today: string,
): Promise<TeamSummary<Whose>["leaveToDecide"]["items"]> {
  const cards = new Map<string, RequestToDecideView>();
  const ofWorkers = groupedBy(
    requests,
    ({ workerId }) => workerId,
    ({ id }) => id,
  );
  for (const [workerId, only] of ofWorkers) {
    for (const card of await cardsOf(context, workerId, only, today)) {
      cards.set(card.id, card);
    }
  }
  return requests.flatMap((request) => {
    const worker = byId.get(request.workerId);
    // None when it was decided meanwhile.
    const card = cards.get(request.id);
    if (!worker || !card) return [];
    const { unit, warnings } = card;
    return [
      {
        ...itemOf(request, worker),
        unit,
        amount: heldInMinutes(unit)
          ? request.counted.reduce((sum, { minutes }) => sum + minutes, 0)
          : (request.days ?? 0),
        warnings,
      },
    ];
  });
}

async function cardsOf(
  context: Readonly<RouterContextProvider>,
  workerId: string,
  only: readonly string[],
  today: string,
): Promise<RequestToDecideView[]> {
  const timeOff = context.get(timeOffDataContext);
  const found = await timeOff.workerPolicy(workerId);
  if (!found) return [];
  const read = await readWorkerYear(
    {
      time: context.get(timeDataContext),
      timeOff,
      policies: context.get(policiesDataContext),
    },
    found,
    leaveYearHolding(found.leaveYears, today).year,
    today,
  );
  if (!read) return [];
  return requestsToDecideOf(context, {
    ...read,
    leaveYears: found.leaveYears,
    only,
  });
}

/**
 * The confirmed Time off of the Workers `byId` holds that counts today, and
 * the first `listSize` of the rest that counts a day in the `whosOffDays`
 * after, by the first of them, which days count being Team's `offAmong`'s
 * to say: what's under way but passes over today, a weekend, is to come.
 */
async function whosOffAmong<Whose>(
  context: Readonly<RouterContextProvider>,
  byId: ReadonlyMap<string, SummarisedWorker<Whose>>,
  today: string,
): Promise<TeamSummary<Whose>["whosOff"]> {
  const days = await context
    .get(timeOffDataContext)
    .offAmong([...byId.keys()], today, addDays(today, whosOffDays), today);
  const confirmed = days.filter(({ state }) => state !== "requested");
  const idsOf = (some: typeof days) => [
    ...new Set(some.map(({ timeOffId }) => timeOffId)),
  ];
  const now = idsOf(confirmed.filter(({ date }) => date === today));
  const next = idsOf(confirmed).filter((id) => !now.includes(id));
  const shown = next.slice(0, listSize);
  const pieces = await context
    .get(homeDataContext)
    .timeOffWith([...now, ...shown]);
  const itemsOf = (ids: readonly string[]) =>
    ids.flatMap((id): Item<Whose>[] => {
      const piece = pieces.get(id);
      const worker = piece && byId.get(piece.workerId);
      if (!worker) return [];
      // Unless it was cancelled meanwhile.
      const { state } = piece;
      return state === "approved" || state === "recorded"
        ? [itemOf(piece, worker)]
        : [];
    });
  return {
    today: itemsOf(now),
    upcoming: { items: itemsOf(shown), hasMore: next.length > listSize },
  };
}
