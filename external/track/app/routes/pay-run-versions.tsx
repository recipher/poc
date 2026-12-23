import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { exactTime } from "@poc/ui/lib/relative-time";
import { data, Link, useLocation } from "react-router";

import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-versions";

/**
 * The Pay run's Superseded snapshots, newest first, or Not found when
 * Track holds no such Pay run or the User may not see it.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const versions = await readTrack(context, (track) =>
    track.listPayRunVersions(params.payRunId),
  );
  if (!versions) throw data(null, { status: 404 });
  return { versions };
}

/**
 * The Versions tab: each earlier Schedule version Track keeps, newest
 * first, linked to its own read-only page, with its Pay date, when Track
 * kept it, and whether it holds its progress as it stood when superseded
 * or, for a version that arrived late, its planned dates only.
 */
export default function PayRunVersions({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { versions } = loaderData;
  const { search } = useLocation();
  if (versions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No earlier versions.</p>
    );
  }
  return (
    <Table aria-label="Versions">
      <TableHeader>
        <TableRow>
          <TableHead>Version</TableHead>
          <TableHead>Pay date</TableHead>
          <TableHead>Kept</TableHead>
          <TableHead>Holds</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {versions.map((version) => (
          <TableRow key={version.number}>
            <TableCell>
              <Link
                to={`/pay-runs/${params.payRunId}/versions/${version.number}${search}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                Version {version.number}
              </Link>
            </TableCell>
            <TableCell>{formatDate(version.payDate)}</TableCell>
            <TableCell>{exactTime(version.recordedAt)}</TableCell>
            <TableCell>
              {version.plannedOnly ? "Planned dates only" : "Superseded"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
