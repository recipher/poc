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
import { PartyNames } from "../components/party-names";
import { OverdueBadge } from "../components/pay-run-badges";
import {
  type MilestoneState,
  milestoneStateLabels,
  milestoneStates,
  reasonMaxLength,
} from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-milestones";

export async function loader({ params, context }: Route.LoaderArgs) {
  const payRun = await readTrack(context, (track) =>
    track.readPayRun(params.payRunId),
  );
  if (!payRun) throw data(null, { status: 404 });
  return {
    milestones: payRun.milestones,
    // PROTOTYPE: who the Parties are.
    records: {
      account: payRun.account,
      legalEntity: payRun.legalEntity,
      operationsTeam: payRun.operationsTeam,
      payrollProvider: payRun.payrollProvider,
    },
    manages: payRun.manages,
    locked: payRun.locked,
  };
}

const refusals = {
  offCycleArchived: "Restore the Off-cycle in Entities first.",
  reasonRequired: "Give a reason.",
  reasonTooLong: `Keep the reason to ${reasonMaxLength} characters.`,
};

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

function completion(milestone: {
  completedAt: string | null;
  completedBy: { name: string } | null;
}) {
  if (!milestone.completedAt) return "";
  const on = formatDate(milestone.completedAt.slice(0, 10));
  return milestone.completedBy ? `${on}, by ${milestone.completedBy.name}` : on;
}

export default function PayRunMilestones({ loaderData }: Route.ComponentProps) {
  const { milestones, records, manages, locked } = loaderData;
  const withParties = milestones.some(({ parties }) => parties);
  return (
    <Table aria-label="Milestones">
      <TableHeader>
        <TableRow>
          <TableHead>Milestone</TableHead>
          {withParties && <TableHead>Parties</TableHead>}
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
            {withParties && (
              <TableCell className="whitespace-normal text-muted-foreground">
                <PartyNames
                  parties={milestone.parties ?? []}
                  records={records}
                />
              </TableCell>
            )}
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
            <TableCell>{completion(milestone)}</TableCell>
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
