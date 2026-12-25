import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import {
  type HomeAccount,
  homeDataContext,
  type ManagedWorker,
  type TimeOffInMinutes,
} from "../data/home.server";
import { policiesDataContext } from "../data/policies.server";
import type { TimeOff } from "../data/time-off-core.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { addDays } from "../lib/days";
import { fgaContext } from "../lib/fga.server";
import { groupedBy } from "../lib/grouped";
import { leaveYearHolding } from "../lib/leave-year";
import { missingWindow } from "../lib/missing-days";
import type { Unit } from "../lib/policies";
import {
  requestsToDecideOf,
  type RequestToDecideView,
  type RequestWarning,
} from "../lib/requests-to-decide.server";
import { nowOn, todayContext } from "../lib/today.server";
import { readWorkerYear } from "../lib/worker-year.server";

/** How many days after today Who's off looks. */
const whosOffDays = 14;

/** How many items Leave to decide holds, and Who's off of those to come. */
const listSize = 5;

/** What of a manager's Workers needs attention, never of their own Worker. */
export interface ManagerAttention {
  /** Requests awaiting a decision. */
  requestedLeave: number;
  /** Missing days in the last 4 weeks, as Team's list counts them. */
  missingTimesheetDays: number;
  /** Workers off with no end date, and which when it's one alone. */
  openAbsences: { count: number; workerId: string | null };
  /** Requirements not yet booked, their last start within the reminder's window. */
  unbookedRequirements: number;
}

/** A Worker's Time off, as either list says whose and when it is. */
interface ManagedTimeOff {
  id: string;
  workerId: string;
  workerName: string;
  account: HomeAccount;
  typeName: string;
  firstDay: string;
  /** `null` for Open Absence, which is never Requested. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/** A request awaiting a decision. */
export interface LeaveToDecide extends ManagedTimeOff {
  /** What `amount` is in: for hours, minutes; for weeks, calendar days. */
  unit: Unit;
  amount: number;
  /** What its card in Team flags, of a Limit broken or a deficit. */
  warnings: RequestWarning[];
}

/** `GET /home`'s `manager`: what Home shows a User of the Workers they manage. */
export interface ManagerSummary {
  /**
   * The id of the one Account it's all of, or `null` when it's of every one
   * the User manages, so that Home shows nothing under another's name.
   */
  account: string | null;
  attention: ManagerAttention;
  leaveToDecide: { items: LeaveToDecide[]; hasMore: boolean };
  /** Time off that's confirmed, so never Requested. */
  whosOff: {
    today: ManagedTimeOff[];
    upcoming: { items: ManagedTimeOff[]; hasMore: boolean };
  };
}

/**
 * What Home shows the request's User of the Workers in use on the Accounts
 * in use whose Workers they may view, an Account Owner's or a Workforce
 * manager's: none for a User with no such Account. Only the Account with
 * the id `account` when it's one of those; any other is as if none was
 * given. The User's own Worker is among who's off alone. Read by the rules
 * Team reads by, in as many queries for many Workers as for few, but for
 * those with Open Absence and the few whose requests are listed. Throws
 * `FgaUnavailable` when FGA doesn't answer.
 */
export async function managerSummaryOf(
  context: Readonly<RouterContextProvider>,
  account: string | null,
): Promise<ManagerSummary | undefined> {
  const asker = context.get(fgaContext);
  const timeData = context.get(timeDataContext);
  const homeData = context.get(homeDataContext);
  const accounts = await homeData.accountsInUse(
    await timeData.managedAccounts(asker),
  );
  if (accounts.length === 0) return undefined;
  const chosen = accounts.find(({ id }) => id === account);
  // Whom they manage as FGA says it, the Copy's Accounts lagging.
  const { managed, owned } = await timeData.sections(
    asker,
    getUser(context).email,
  );
  const workers = await homeData.workersOn(
    chosen ? [chosen] : accounts,
    managed,
  );
  const byId = new Map(workers.map((worker) => [worker.id, worker]));
  const others = workers
    .map(({ id }) => id)
    .filter((id) => !owned.includes(id));

  const today = context.get(todayContext);
  const [requests, missing, open, unbookedRequirements, whosOff] =
    await Promise.all([
      homeData.requestsOf(others, listSize + 1),
      context.get(timesheetDataContext).missingCounts(others, {
        since: addDays(today, -missingWindow),
        now: nowOn(today),
      }),
      homeData.openlyAbsent(others),
      homeData.unbookedRequirementsAmong(others, today),
      whosOffAmong(context, byId, today),
    ]);
  return {
    account: chosen?.id ?? null,
    attention: {
      requestedLeave: requests.count,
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
        requests.soonest.slice(0, listSize),
        byId,
        today,
      ),
      hasMore: requests.count > listSize,
    },
    whosOff,
  };
}

/** `piece` as either list says whose and when it is, `worker`'s. */
const itemOf = (piece: TimeOff, worker: ManagedWorker): ManagedTimeOff => ({
  id: piece.id,
  workerId: worker.id,
  workerName: worker.name,
  account: worker.account,
  typeName: piece.typeName,
  firstDay: piece.firstDay,
  lastDay: piece.lastDay,
  startsAfternoon: piece.startsAfternoon,
  endsMorning: piece.endsMorning,
});

/**
 * `requests`, of Workers `byId` holds, each in its Type's unit and with what
 * its card in Team would flag, read a Worker at a time, so that they don't
 * hold the pool.
 */
async function toDecide(
  context: Readonly<RouterContextProvider>,
  requests: readonly TimeOffInMinutes[],
  byId: ReadonlyMap<string, ManagedWorker>,
  today: string,
): Promise<LeaveToDecide[]> {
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
        amount: unit === "hours" ? request.minutes : (request.days ?? 0),
        warnings,
      },
    ];
  });
}

/** The cards in Team of the Worker with `workerId`'s requests with the ids `only`. */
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
async function whosOffAmong(
  context: Readonly<RouterContextProvider>,
  byId: ReadonlyMap<string, ManagedWorker>,
  today: string,
): Promise<ManagerSummary["whosOff"]> {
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
    ids.flatMap((id): ManagedTimeOff[] => {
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
