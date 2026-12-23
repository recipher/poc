import {
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { data } from "react-router";

import { MilestoneStateMenu } from "../components/milestone-state-menu";
import { OverdueBadge } from "../components/pay-run-badges";
import {
  type MilestoneState,
  milestoneStateLabels,
  milestoneStates,
  reasonMaxLength,
} from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-milestones";

/** The Pay run's live Milestones, in order, and whether the User moves them. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const payRun = await readTrack(context, (track) =>
    track.readPayRun(params.payRunId),
  );
  if (!payRun) throw data(null, { status: 404 });
  return {
    milestones: payRun.milestones,
    administrator: payRun.administrator,
    locked: payRun.locked,
  };
}

/** Why a move was refused, as the reason dialog says it. */
const refusals = {
  offCycleArchived: "Restore the Off-cycle in Entities first.",
  reasonRequired: "Give a reason.",
  reasonTooLong: `Keep the reason to ${reasonMaxLength} characters.`,
};

/**
 * Moves the Pay run's Milestone `milestoneId` to `state`, with `reason`
 * for Blocked or Skipped, answering `null` once it's saved, or what's
 * wrong with the reason for the dialog to say. Anyone but an
 * Administrator, asked live, is Not permitted; a Milestone the Pay run
 * doesn't hold is Not found; any move while the Pay run's Off-cycle is
 * Archived is a Conflict, 409, saying to Restore it first.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const form = await request.formData();
  const milestoneId = form.get("milestoneId");
  const state = form.get("state");
  const reason = form.get("reason");
  if (
    typeof milestoneId !== "string" ||
    !milestoneStates.includes(state as MilestoneState)
  ) {
    throw data(null, { status: 400 });
  }
  const moved = await readTrack(context, (track) =>
    track.moveMilestone(params.payRunId, milestoneId, {
      state: state as MilestoneState,
      reason: typeof reason === "string" ? reason : undefined,
    }),
  );
  if (moved.ok) return null;
  switch (moved.failure) {
    case "notPermitted":
      throw data(null, {
        status: notPermittedStatus,
        statusText: notPermittedStatusText,
      });
    case "notFound":
      throw data(null, { status: 404 });
    case "offCycleArchived":
      return data({ refused: refusals[moved.failure] }, { status: 409 });
    default:
      return { refused: refusals[moved.failure] };
  }
}

/** When and by whom a Completed Milestone was Completed, the Author an Administrator's alone. */
function completion(milestone: {
  completedAt: string | null;
  completedBy: { name: string } | null;
}) {
  if (!milestone.completedAt) return "";
  const on = formatDate(milestone.completedAt.slice(0, 10));
  return milestone.completedBy ? `${on}, by ${milestone.completedBy.name}` : on;
}

/**
 * The Milestones tab, at the Pay run's own address: its Milestones in
 * order, each with its planned date, Overdue once it is, its Milestone
 * state and when it was Completed. An Administrator also sees who
 * Completed it and why it's Blocked or Skipped, and moves it through the
 * state menu, disabled while the Pay run's Off-cycle is Archived.
 */
export default function PayRunMilestones({ loaderData }: Route.ComponentProps) {
  const { milestones, administrator, locked } = loaderData;
  return (
    <Table aria-label="Milestones">
      <TableHeader>
        <TableRow>
          <TableHead>Milestone</TableHead>
          <TableHead>Planned</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Completed</TableHead>
          {administrator && <TableHead>Reason</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {milestones.map((milestone) => (
          <TableRow key={milestone.id}>
            <TableCell>{milestone.name}</TableCell>
            <TableCell>
              <span className="flex items-center gap-2">
                {formatDate(milestone.plannedDate)}
                {milestone.overdue && <OverdueBadge />}
              </span>
            </TableCell>
            <TableCell>
              {administrator ? (
                <MilestoneStateMenu milestone={milestone} disabled={locked} />
              ) : (
                milestoneStateLabels[milestone.state]
              )}
            </TableCell>
            <TableCell>{completion(milestone)}</TableCell>
            {administrator && (
              <TableCell className="whitespace-normal">
                {milestone.reason ?? ""}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
