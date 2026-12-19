import { shellPath } from "@poc/frame/shell";
import { refuse } from "@poc/tools";
import { z } from "zod";

import type { ApprovedFor, TeamLeave } from "../data/time-off-reads.server.ts";
import { sectionPaths } from "../lib/sections.ts";
import { slug } from "../lib/slug.ts";
import { standingStates } from "../lib/time-off.ts";
import type { TimeToolContext } from "./context.server.ts";
import { shortName } from "./lists.ts";

/**
 * The `note` of every Team Tool's result, the same whether or not anything
 * was left out of it, so that it never says a Worker has Absence or leave
 * for an Arrival.
 */
export const leaveOnly =
  "This covers Leave only, not Absence or parental leave. Team shows everyone who's off.";

/** What the Team Tools' descriptions say of what they leave out. */
export const leaveOnlyRule =
  "It covers Leave only: a Worker's Absence, such as sickness, and their parental leave are never returned or counted, so never say from it that a Worker is at work, or that nobody else is off. Always pass on the `note`.";

/** What a Team Tool answers a User who is nobody's Approver. */
const nobodyToApproveFor = () =>
  refuse(
    "The User isn't an Approver of any Worker, so Time has no Team for them. Tell them so.",
  );

/**
 * The Workers the User is an Approver of, by the rule that gives them the
 * Team section (`sections`), or the refusal, for a User with nobody to
 * approve for.
 */
export async function approvedForOf({
  time,
  asker,
  user,
}: TimeToolContext): Promise<
  ApprovedFor | ReturnType<typeof nobodyToApproveFor>
> {
  const { team, managed, owned } = await time.sections(asker, user.email);
  return team ? { managed, owned } : nobodyToApproveFor();
}

/** The Shell path of `path` under a Worker's page in Team. */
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
  link: z.string().describe("Their page in Team."),
});

/** `worker` as a {@link teamWorker}. */
export const teamWorkerOf = (worker: { id: string; name: string }) => ({
  id: worker.id,
  name: shortName(worker.name),
  link: teamLink(worker.id),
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

/** The days one piece of Leave runs for and counts. */
export const leaveDays = {
  firstDay: z.string(),
  lastDay: z.string(),
  startsAfternoon: z.literal(true).optional(),
  endsMorning: z.literal(true).optional(),
  days: z.number().describe("The Working days it counts."),
};

/** `leave` as {@link leaveDays}. */
export const leaveDaysOf = (leave: {
  firstDay: string;
  lastDay: string;
  startsAfternoon: boolean;
  endsMorning: boolean;
  days: number;
}) => ({
  firstDay: leave.firstDay,
  lastDay: leave.lastDay,
  ...(leave.startsAfternoon && { startsAfternoon: true as const }),
  ...(leave.endsMorning && { endsMorning: true as const }),
  days: leave.days,
});

/** One Worker's Standing Leave, as a Team Tool lists it. */
export const teamLeave = z.object({
  worker: teamWorker,
  type: z
    .string()
    .describe("The Type's name, cut short, ending …, when very long."),
  state: z.enum(standingStates),
  ...leaveDays,
  link: z.string().describe("Opens it on the Worker's page in Team."),
});

/** `leave` as a {@link teamLeave}, linked to where the page opens it. */
export const teamLeaveOf = (leave: TeamLeave) => ({
  worker: teamWorkerOf({ id: leave.workerId, name: leave.workerName }),
  type: shortName(leave.typeName),
  state: leave.state,
  ...leaveDaysOf(leave),
  link: teamTimeOffLink(leave.workerId, { timeOffId: leave.id }),
});
