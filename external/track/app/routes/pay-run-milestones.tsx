import {
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { toastError } from "@poc/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { toastSubmission } from "@poc/ui/react-router";
import { data } from "react-router";

import { Completion } from "../components/completion";
import { MilestoneStateMenu } from "../components/milestone-state-menu";
import { Parties } from "../components/parties";
import { OverdueBadge } from "../components/overdue-badge";
import {
  type MilestoneState,
  milestoneStateLabels,
  milestoneStates,
  reasonMessages,
} from "../lib/pay-runs";
import { milestoneToasts, offCycleArchivedToast } from "../lib/track-toasts";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-milestones";

export async function loader({ params, context }: Route.LoaderArgs) {
  const payRun = await readTrack(context, (track) =>
    track.readPayRun(params.payRunId),
  );
  if (!payRun) throw data(null, { status: 404 });
  return {
    milestones: payRun.milestones,
    manages: payRun.manages,
    locked: payRun.locked,
  };
}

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
      return data({ refused: moved.failure }, { status: 409 });
    default:
      return data(
        {
          errors: { reason: reasonMessages[moved.failure] },
          values: { reason: String(reason ?? "") },
        },
        { status: 400 },
      );
  }
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const submitted = await request.clone().formData();
  const answer = await toastSubmission(
    serverAction,
    request,
    milestoneToasts,
    (answer) => answer === null,
  );
  if (answer && "refused" in answer) {
    toastError(offCycleArchivedToast(submitted));
    // Without the 409, which would keep the page from loading again to show it.
    return data(answer);
  }
  return answer;
}

export default function PayRunMilestones({ loaderData }: Route.ComponentProps) {
  const { milestones, manages, locked } = loaderData;
  return (
    <Table aria-label="Milestones">
      <TableHeader>
        <TableRow>
          <TableHead>Milestone</TableHead>
          <TableHead>Parties</TableHead>
          <TableHead>Planned</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Completed</TableHead>
          {manages && <TableHead>Reason</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {milestones.map((milestone) => (
          <TableRow key={milestone.id}>
            <TableCell>{milestone.name}</TableCell>
            <TableCell className="whitespace-normal">
              <Parties parties={milestone.parties} />
            </TableCell>
            <TableCell>
              <span className="flex items-center gap-2">
                {formatDate(milestone.plannedDate)}
                {milestone.overdue && <OverdueBadge />}
              </span>
            </TableCell>
            <TableCell>
              {manages ? (
                <MilestoneStateMenu milestone={milestone} disabled={locked} />
              ) : (
                milestoneStateLabels[milestone.state]
              )}
            </TableCell>
            <TableCell className="whitespace-normal">
              <Completion milestone={milestone} />
            </TableCell>
            {manages && (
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
