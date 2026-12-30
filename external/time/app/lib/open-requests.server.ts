/**
 * What waits for a User across Workers (ADR 0126): each request joined to
 * its current Approval step and the User's cached lists, by `passingOf`
 * alone.
 */
import { offsetOf, pagesOf, shownPage } from "@poc/db/paging";
import { getUser } from "@poc/auth/react-router.server";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { approverKinds, canApproveAs } from "@poc/fga/approvers";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import type { OpenRequest } from "../data/open-requests.server";
import type { RequestToDecide } from "../data/time-off-reads.server";
import { timeOffDataContext } from "../data/time-off.server";
import { type Sections, timeDataContext } from "../data/workers.server";
import { userListerContext } from "./approval-access.server";
import {
  approversText,
  currentStepOf,
  type Deciding,
  decidingOf,
} from "./approval-steps";
import { rememberedUsers } from "./remembered-users";
import { spanText } from "./time-off";
import { heldInMinutes } from "./unit-facts";
import { countedText } from "./units";

/** A request with what the User may do with its current step. */
export interface WaitingRequest extends OpenRequest {
  deciding: Deciding;
  /**
   * Whether Home counts it for the User as an HR team member: they could
   * decide it now as one, and its Worker is Unallocated or its step names the
   * HR team alone.
   */
  forHrTeam: boolean;
}

/** Whether it waits for the User: only what they could decide now, never an override. */
export const waitsForUser = ({ deciding }: Pick<WaitingRequest, "deciding">) =>
  deciding.passing.may === "pass";

/**
 * Every request of the Workers `managed`, by first day, each with what the
 * User may do with it. Their lists are cached for 5 minutes, so it's for
 * showing alone: a decision asks FGA afresh. `onHrTeam` says whether an HR
 * team of theirs covers anyone. A 503 when FGA doesn't answer
 * and nothing is cached.
 */
export async function waitingRequestsOf(
  context: Readonly<RouterContextProvider>,
  {
    managed,
    owned,
    policies: administrator,
  }: Pick<Sections, "managed" | "owned" | "policies">,
): Promise<{ requests: WaitingRequest[]; onHrTeam: boolean }> {
  const [requests, lists] = await Promise.all([
    context.get(timeOffDataContext).openRequests(managed),
    askFga(context, (asker) =>
      context.get(timeDataContext).approverLists(asker),
    ),
  ]);
  const { id: userId } = getUser(context);
  const waiting = requests.map((request) => {
    const { worker, approval } = request;
    const kinds = approverKinds.filter((kind) => lists[kind].has(worker.id));
    const deciding = decidingOf(
      approval,
      { own: owned.includes(worker.id), kinds, overrides: administrator },
      userId,
    );
    return {
      ...request,
      deciding,
      forHrTeam:
        waitsForUser({ deciding }) &&
        kinds.includes("hr_team") &&
        (worker.accountId === null ||
          deciding.waitsFor.every((kind) => kind === "hr_team")),
    };
  });
  return { requests: waiting, onHrTeam: lists.hr_team.size > 0 };
}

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
  const passed = new Set(
    approval.passes.map(({ by }) => by.email.toLowerCase()),
  );
  for (const kind of deciding.waitsFor) {
    const named = await users.usersOf(
      `worker:${worker.id}`,
      canApproveAs[kind],
    );
    if (named.some((email) => !passed.has(email.toLowerCase()))) return true;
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
      heldInMinutes(unit)
        ? counted.reduce((sum, { minutes }) => sum + minutes, 0)
        : (request.days ?? 0),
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
    waitsFor: approversText(currentStepOf(request.approval)?.approvers ?? []),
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
              waitsFor: approversText(deciding.waitsFor),
              shown: request.shown,
              occasionVersion: request.occasionVersion,
              forArrival: request.arrivalId !== null,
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
