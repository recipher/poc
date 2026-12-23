import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { data, isRouteErrorResponse, Link, useLocation } from "react-router";

import { milestoneStateLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-version";

/**
 * The Pay run's Superseded snapshot at Schedule version `number`, or Not
 * found when Track keeps none or the User may not see it.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const number = Number(params.number);
  if (!Number.isInteger(number) || number < 1) {
    throw data(null, { status: 404 });
  }
  const version = await readTrack(context, (track) =>
    track.readPayRunVersion(params.payRunId, number),
  );
  if (!version) throw data(null, { status: 404 });
  return { version };
}

/** When and by whom a Milestone was Completed, the Author an Administrator's alone. */
function completion(milestone: {
  completedAt: string | null;
  completedBy: { name: string } | null;
}) {
  if (!milestone.completedAt) return "";
  const on = formatDate(milestone.completedAt.slice(0, 10));
  return milestone.completedBy ? `${on}, by ${milestone.completedBy.name}` : on;
}

/** Back to the Versions tab. */
function AllVersions({ payRunId }: { payRunId: string }) {
  const { search } = useLocation();
  return (
    <Link
      to={`/pay-runs/${payRunId}/versions${search}`}
      className="text-sm underline-offset-4 hover:underline"
    >
      All versions
    </Link>
  );
}

/**
 * An earlier Schedule version of the Pay run, read-only, under its
 * Versions tab: its Pay date and Pay period, and its Milestones in order
 * with their planned dates and, as they stood when superseded, their
 * Milestone states and completion, and for an Administrator who Completed
 * them and why they were Blocked or Skipped. A version that arrived late
 * holds its planned dates alone.
 */
export default function PayRunVersion({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { version } = loaderData;
  const progress = !version.plannedOnly;
  const reasons = progress && version.administrator;
  return (
    <section aria-labelledby="pay-run-version" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pay-run-version" className="text-lg font-semibold">
          Schedule version {version.number}
        </h2>
        <AllVersions payRunId={params.payRunId} />
      </div>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Pay date</dt>
        <dd>{formatDate(version.payDate)}</dd>
        {version.periodFirstDay && version.periodLastDay && (
          <>
            <dt className="text-muted-foreground">Pay period</dt>
            <dd>
              {formatDate(version.periodFirstDay)} –{" "}
              {formatDate(version.periodLastDay)}
            </dd>
          </>
        )}
      </dl>
      {!progress && (
        <p className="text-sm text-muted-foreground">
          This version arrived after a later one, so Track keeps its planned
          dates only.
        </p>
      )}
      <Table aria-label={`Milestones of version ${version.number}`}>
        <TableHeader>
          <TableRow>
            <TableHead>Milestone</TableHead>
            <TableHead>Planned</TableHead>
            {progress && <TableHead>State</TableHead>}
            {progress && <TableHead>Completed</TableHead>}
            {reasons && <TableHead>Reason</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {version.milestones.map((milestone) => (
            <TableRow key={milestone.position}>
              <TableCell>{milestone.name}</TableCell>
              <TableCell>{formatDate(milestone.plannedDate)}</TableCell>
              {progress && (
                <TableCell>
                  {milestone.state ? milestoneStateLabels[milestone.state] : ""}
                </TableCell>
              )}
              {progress && <TableCell>{completion(milestone)}</TableCell>}
              {reasons && (
                <TableCell className="whitespace-normal">
                  {milestone.reason ?? ""}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

/** A version Track doesn't keep: not found, under the Pay run's tabs. */
export function ErrorBoundary({ error, params }: Route.ErrorBoundaryProps) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="pay-run-version-not-found"
      className="flex flex-col gap-2"
    >
      <h2 id="pay-run-version-not-found" className="text-lg font-semibold">
        Version not found
      </h2>
      <AllVersions payRunId={params.payRunId!} />
    </section>
  );
}
