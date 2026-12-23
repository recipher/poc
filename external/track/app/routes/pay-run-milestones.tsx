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

import { milestoneStateLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-milestones";

/** The Pay run's live Milestones, in order. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const payRun = await readTrack(context, (track) =>
    track.readPayRun(params.payRunId),
  );
  if (!payRun) throw data(null, { status: 404 });
  return { milestones: payRun.milestones };
}

/**
 * The Milestones tab, at the Pay run's own address: its Milestones in
 * order, each with its planned date and Milestone state, read-only.
 */
export default function PayRunMilestones({ loaderData }: Route.ComponentProps) {
  return (
    <Table aria-label="Milestones">
      <TableHeader>
        <TableRow>
          <TableHead>Milestone</TableHead>
          <TableHead>Planned</TableHead>
          <TableHead>State</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loaderData.milestones.map((milestone) => (
          <TableRow key={milestone.id}>
            <TableCell>{milestone.name}</TableCell>
            <TableCell>{formatDate(milestone.plannedDate)}</TableCell>
            <TableCell>{milestoneStateLabels[milestone.state]}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
