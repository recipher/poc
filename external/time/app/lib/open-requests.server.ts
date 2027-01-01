/**
 * What Team shows of the requests that wait (ADR 0126): who each waits for,
 * a page of them at a time, and those nobody else can decide.
 */
import { offsetOf, pagesOf, shownPage } from "@poc/db/paging";
import { getUser } from "@poc/auth/react-router.server";
import {
  type Asker,
  FgaUnavailable,
  mayPassAs,
  type UserLister,
} from "@poc/fga";
import { approversText } from "@poc/fga/approvers";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import type { RequestToDecide } from "../data/time-off-reads.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timeDataContext } from "../data/workers.server";
import { userListerContext } from "./approval-access.server";
import { atLastStep, currentStepOf } from "./approval-steps";
import { rememberedUsers } from "./remembered-users";
import { countedTotal, spanText } from "./time-off";
import { countedText } from "./units";
import {
  type ManagedSections,
  waitingAmong,
  type WaitingReads,
  type WaitingRequest,
  waitsForUser,
} from "./waiting-requests";

/** A page's `WaitingReads`, asking FGA by `asker`. */
export const waitingReadsOf = (
  context: Readonly<RouterContextProvider>,
  asker: Asker,
): WaitingReads => ({
  asker,
  user: getUser(context),
  time: context.get(timeDataContext),
  timeOff: context.get(timeOffDataContext),
});

/**
 * `waitingAmong` for the request's User, for a page: a 503 when FGA doesn't
 * answer and nothing is cached.
 */
export const waitingRequestsOf = (
  context: Readonly<RouterContextProvider>,
  sections: ManagedSections,
) =>
  askFga(context, (asker) =>
    waitingAmong(waitingReadsOf(context, asker), sections),
  );

/** How many of `requests` wait for the User, by their Worker's id. */
export function toDecideOf(requests: readonly WaitingRequest[]) {
  const counts: Record<string, number> = {};
  for (const request of requests.filter(waitsForUser)) {
    counts[request.worker.id] = (counts[request.worker.id] ?? 0) + 1;
  }
  return counts;
}

/** How many requests' approvers are asked for at once. */
const askedTogether = 10;

/**
 * Which of `requests` nobody but an Administrator can decide, for one: those
 * they'd have to override, whose step FGA names nobody for once those who
 * passed an earlier one are left out, as the Inbox judges it. `unsure`
 * when FGA didn't answer for some, which are then not among them.
 */
export async function nobodyElseDecides(
  context: Readonly<RouterContextProvider>,
  requests: readonly WaitingRequest[],
): Promise<{ ids: Set<string>; unsure: boolean }> {
  const users = rememberedUsers(context.get(userListerContext));
  const overridden = requests.filter(
    ({ deciding }) => deciding.passing.may === "override",
  );
  const ids = new Set<string>();
  for (let from = 0; from < overridden.length; from += askedTogether) {
    try {
      await Promise.all(
        overridden.slice(from, from + askedTogether).map(async (request) => {
          if (!(await someoneMayPass(users, request))) ids.add(request.id);
        }),
      );
    } catch (error) {
      if (!(error instanceof FgaUnavailable)) throw error;
      return { ids, unsure: true };
    }
  }
  return { ids, unsure: false };
}

/** Asked a kind at a time, as the first mostly has someone. */
async function someoneMayPass(
  users: UserLister,
  { worker, approval, deciding }: WaitingRequest,
) {
  const passed = approval.passes.map(({ by }) => by.email);
  for (const kind of deciding.waitsFor) {
    const may = await mayPassAs(users, worker.id, [kind], passed);
    if (may.length > 0) return true;
  }
  return false;
}

/** Who a group of Team's Requests waits for, in the order they're shown. */
const groupNames = {
  you: "Waiting for you",
  nobodyElse: "Nobody else can decide",
  others: "Waiting for others",
} as const;

export type RequestGroupKey = keyof typeof groupNames;

/** A request's dates and what it counts, in words. */
const requestWords = (request: RequestToDecide) => {
  const { unit, counted } = request;
  return {
    dates: spanText({
      ...request,
      lastDay: request.lastDay ?? request.firstDay,
    }),
    daysText: countedText(
      countedTotal(unit, { total: request.days ?? 0, days: counted }),
      unit,
    ),
  };
};

/**
 * The open requests of the Worker with `workerId`, in any Leave year, by
 * first day, as their own page lists them: who each waits for, by role.
 */
export async function ownOpenRequestsOf(
  context: Readonly<RouterContextProvider>,
  workerId: string,
  /** Each Type's place in the palette. */
  colours: Record<string, number>,
) {
  const requests = await context
    .get(timeOffDataContext)
    .requestsToDecide(workerId);
  return requests.map((request) => ({
    id: request.id,
    typeName: request.typeName,
    colour: colours[request.typeId] ?? 0,
    ...requestWords(request),
    waitsForText: approversText(
      currentStepOf(request.approval)?.approvers ?? [],
    ),
  }));
}

/** The requests on one page, few enough to read the days of each. */
const requestsPerPage = 25;

/**
 * Page `page` (the last, if past it) of `requests` in the groups Team shows
 * them in: those that wait for the User, those `nobodyElse` can decide and
 * the rest, each with how many there are in all.
 */
export async function requestGroupsOf(
  context: Readonly<RouterContextProvider>,
  requests: readonly WaitingRequest[],
  {
    nobodyElse,
    page,
    colours,
  }: {
    nobodyElse: ReadonlySet<string>;
    page: number;
    /** Each Type's place in the palette. */
    colours: Record<string, number>;
  },
) {
  const groupOf = (request: WaitingRequest): RequestGroupKey =>
    waitsForUser(request)
      ? "you"
      : nobodyElse.has(request.id)
        ? "nobodyElse"
        : "others";
  const keys = Object.keys(groupNames) as RequestGroupKey[];
  const grouped = keys.map((key) => ({
    key,
    all: requests.filter((request) => groupOf(request) === key),
  }));
  const pages = pagesOf(requests.length, requestsPerPage);
  const shown = shownPage(page, pages);
  const start = offsetOf(shown, requestsPerPage);
  const onPage = grouped
    .flatMap(({ all }) => all)
    .slice(start, start + requestsPerPage);
  const read = new Map(
    (
      await context
        .get(timeOffDataContext)
        .requestsWith(onPage.map(({ id }) => id))
    ).map((request) => [request.id, request]),
  );
  return {
    page: shown,
    pages,
    size: requestsPerPage,
    total: requests.length,
    groups: grouped.flatMap(({ key, all }) => {
      const rows = all
        .filter((request) => onPage.includes(request))
        .flatMap(({ id, worker, deciding }) => {
          // Decided since the others were read, perhaps.
          const request = read.get(id);
          if (!request) return [];
          return [
            {
              id,
              workerId: worker.id,
              workerName: worker.name,
              accountName: worker.accountName,
              typeName: request.typeName,
              colour: colours[request.typeId] ?? 0,
              ...requestWords(request),
              waitsForText: approversText(deciding.waitsFor),
              shown: request.shown,
              occasionVersion: request.occasionVersion,
              // Approving it approves leave for an Arrival.
              mayAcceptArrival:
                request.arrivalId !== null && atLastStep(request.approval),
            },
          ];
        });
      return rows.length > 0
        ? [{ key, name: groupNames[key], count: all.length, rows }]
        : [];
    }),
  };
}

export type RequestGroup = Awaited<
  ReturnType<typeof requestGroupsOf>
>["groups"][number];
