import { DocumentDuplicateIcon } from "@heroicons/react/20/solid";
import { Moment } from "@poc/ui/components/moment";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { useAddressSearch } from "@poc/ui/react-router";
import { data, Link } from "react-router";

import { versionNoun } from "../lib/nouns";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-versions";

export async function loader({ params, context }: Route.LoaderArgs) {
  const versions = await readTrack(context, (track) =>
    track.listPayRunVersions(params.payRunId),
  );
  if (!versions) throw data(null, { status: 404 });
  return { versions };
}

export default function PayRunVersions({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { versions } = loaderData;
  const search = useAddressSearch();
  if (versions.length === 0) {
    return <NothingYet icon={DocumentDuplicateIcon} noun={versionNoun} />;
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
            <TableCell>
              <Moment at={version.recordedAt} />
            </TableCell>
            <TableCell>
              {version.plannedOnly ? "Planned dates only" : "Superseded"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
