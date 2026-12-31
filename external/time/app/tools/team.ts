import { shellPath } from "@poc/frame/shell";
import { listSize, refuse } from "@poc/tools";
import { z } from "zod";

import type { TeamLeave } from "../data/time-off-reads.server.ts";
import { ownedAmong } from "../lib/decider.ts";
import type { CountedIn } from "../lib/day-counts.ts";
import { sectionPaths } from "../lib/sections.ts";
import { slug } from "../lib/slug.ts";
import { standingStates } from "../lib/time-off.ts";
import {
  type ManagedSections,
  type WaitingRequest,
  waitsForUser,
} from "../lib/waiting-requests.ts";
import {
  approvalFields,
  canDecideField,
  decidingFieldsOf,
} from "./approval-fields.ts";
import type { TimeToolContext } from "./context.server.ts";
import {
  calendarDaysFields,
  calendarDaysFieldsOf,
  calendarDaysNote,
  halves,
  halvesOf,
} from "./leave-year-fields.ts";
import { shortName } from "./lists.ts";

/**
 * What a Team Tool's `note` starts with, the same whether or not anything
 * was left out of the result, so that it never says a Worker has Absence or leave
 * for an Arrival.
 */
export const leaveOnly =
  "This covers Leave only, not Absence or parental leave. Team shows everyone who's off.";

/**
 * As {@link leaveOnly}, for the requests waiting: it names the page whose
 * link the result gives, as a model links "Team" alone to an address it
 * makes up.
 */
export const requestsLeaveOnly =
  "This covers Leave only, not Absence or parental leave. Team's Requests lists those too.";

export const leaveNote = (
  leave: Parameters<typeof calendarDaysNote>[0],
  covers = leaveOnly,
) =>
  [covers, calendarDaysNote(leave)]
    .filter((sentence) => sentence !== false)
    .join(" ");

export const leaveOnlyRule =
  "It covers Leave only: a Worker's Absence, such as sickness, and their parental leave are never returned or counted, so never say from it that a Worker is at work, or that nobody else is off. Always pass on the `note`, saying in those words that it covers Leave only.";

const nobodyToApproveFor = () =>
  refuse(
    "The User isn't an Approver of any Worker, so Time has no Team for them. Tell them so.",
  );

export async function approvedForOf({
  time,
  asker,
  user,
}: TimeToolContext): Promise<
  ManagedSections | ReturnType<typeof nobodyToApproveFor>
> {
  const { team, managed, owned, policies } = await time.sections(
    asker,
    user.email,
  );
  return team ? { managed, owned, policies } : nobodyToApproveFor();
}

/**
 * The page `page` of the Leave of the Workers the User is an Approver of
 * (the data layer's `teamLeave`), with none of a Worker they own on it.
 * `approvedFor` knows their own Workers by the email Time's Copy holds,
 * which lags a change of Owner, so FGA is asked of each Worker on the
 * page: one it says is theirs is left out and the page read again, so the
 * totals leave them out too.
 */
export async function teamLeavePage(
  { timeOff, asker }: TimeToolContext,
  { managed, owned }: ManagedSections,
  which: Parameters<TimeToolContext["timeOff"]["teamLeave"]>[1],
  page: number,
) {
  for (;;) {
    const found = await timeOff.teamLeave({ managed, owned }, which, {
      page,
      size: listSize,
    });
    const missed = await ownedAmong(asker, [
      ...new Set(found.leave.map(({ workerId }) => workerId)),
    ]);
    if (missed.length === 0) return found;
    // Each pass finds a Worker more of theirs, so there are few.
    owned = [...owned, ...missed];
  }
}

const teamLink = (workerId: string, path = "", search = "") =>
  shellPath(slug, {
    path: `${sectionPaths.team}/${workerId}${path}`,
    search,
    hash: "",
  });

/** A Worker a Team Tool names, with the link to their page in Team. */
export const teamWorker = z.object({
  id: z.string(),
  name: z.string().describe("Cut short, ending …, when very long."),
  archived: z
    .literal(true)
    .optional()
    .describe("Only for an Archived Worker: say that they are Archived."),
  link: z.string().describe("Their page in Team."),
});

/**
 * `worker` as a {@link teamWorker}: the one rule for an Archived Worker is
 * that whatever names them says so.
 */
export const teamWorkerOf = (worker: {
  id: string;
  name: string;
  archived: boolean;
}) => ({
  id: worker.id,
  name: shortName(worker.name),
  ...(worker.archived && { archived: true as const }),
  link: teamLink(worker.id),
});

/** The Shell path of Team's Requests, in their groups by who they wait for. */
export const teamRequestsLink = shellPath(slug, {
  path: sectionPaths.team,
  search: "?list=requests",
  hash: "",
});

/**
 * The Shell path of a Worker's Time off tab in Team: in the Leave year
 * starting in `year`, or, without one, in the Leave year the page takes
 * the Time off `timeOffId` to, where it opens it.
 */
export const teamTimeOffLink = (
  workerId: string,
  { year, timeOffId }: { year?: number; timeOffId?: string },
) =>
  teamLink(
    workerId,
    year === undefined ? "/time-off" : `/time-off/${year}`,
    timeOffId === undefined ? "" : `?timeoff=${timeOffId}`,
  );

/**
 * The days one piece of Leave runs for and counts. Time off's are the
 * same but for Open Absence, which has no last day (`get_my_time_off`).
 */
export const leaveDays = {
  firstDay: z.string(),
  lastDay: z.string(),
  ...halves,
  days: z
    .number()
    .describe(
      "The Working days it counts, or calendar days with `inCalendarDays`.",
    ),
  ...calendarDaysFields,
};

/** `leave` as {@link leaveDays}. */
export const leaveDaysOf = (
  leave: {
    firstDay: string;
    lastDay: string;
    startsAfternoon: boolean;
    endsMorning: boolean;
    days: number;
  } & CountedIn,
) => ({
  firstDay: leave.firstDay,
  lastDay: leave.lastDay,
  ...halvesOf(leave),
  days: leave.days,
  ...calendarDaysFieldsOf(leave),
});

/** One Worker's Standing Leave, as a Team Tool lists it. */
export const teamLeave = z.object({
  worker: teamWorker,
  type: z
    .string()
    .describe("The Type's name, cut short, ending …, when very long."),
  state: z.enum(standingStates),
  ...leaveDays,
  ...approvalFields,
  ...canDecideField,
  link: z.string().describe("Opens it on the Worker's page in Team."),
});

/**
 * `leave` as a {@link teamLeave}, linked to where the page opens it, with
 * where it has got to if it's still one of those `waiting`.
 */
export const teamLeaveOf = (
  leave: TeamLeave,
  waiting: readonly WaitingRequest[],
) => {
  const request = waiting.find(({ id }) => id === leave.id);
  return {
    worker: teamWorkerOf({
      id: leave.workerId,
      name: leave.workerName,
      archived: leave.workerArchived,
    }),
    type: shortName(leave.typeName),
    state: leave.state,
    ...leaveDaysOf(leave),
    ...decidingFieldsOf(
      request && {
        approval: request.approval,
        canDecide: waitsForUser(request),
      },
    ),
    link: teamTimeOffLink(leave.workerId, { timeOffId: leave.id }),
  };
};
