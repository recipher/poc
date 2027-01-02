import { DocumentDuplicateIcon } from "@heroicons/react/20/solid";
import { DetailList } from "@poc/ui/components/detail-list";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { BesideListProvider } from "@poc/ui/lib/beside-list";
import { formatDate } from "@poc/ui/lib/date";
import { BackLink } from "@poc/ui/patterns/back-link";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { useAddressSearch } from "@poc/ui/react-router";
import { data, isRouteErrorResponse, Link } from "react-router";

import { Completion } from "../components/completion";
import { Parties } from "../components/parties";
import { versionNoun } from "../lib/nouns";
import { milestoneStateLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-version";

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

function BackToVersions({ payRunId }: { payRunId: string }) {
  const search = useAddressSearch();
  return (
    <BackLink
      place={versionNoun.many}
      renderLink={(props) => (
        <Link to={`/pay-runs/${payRunId}/versions${search}`} {...props} />
      )}
    />
  );
}

export default function PayRunVersion({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { version } = loaderData;
  const progress = !version.plannedOnly;
  const reasons = progress && version.manages;
  const parties = version.milestones.some(({ parties }) => parties !== null);
  return (
    <section aria-labelledby="pay-run-version" className="flex flex-col gap-4">
      <div>
        <BackToVersions payRunId={params.payRunId} />
        <h3 id="pay-run-version" className="text-xl font-semibold">
          Schedule version {version.number}
        </h3>
      </div>
      <DetailList
        details={[
          { label: "Pay date", value: formatDate(version.payDate) },
          ...(version.periodFirstDay && version.periodLastDay
            ? [
                {
                  label: "Pay period",
                  value: `${formatDate(version.periodFirstDay)} – ${formatDate(version.periodLastDay)}`,
                },
              ]
            : []),
        ]}
      />
      {!progress && (
        <p className="text-sm text-muted-foreground">
          This version arrived after a later one, so Track keeps only its plan,
          not its progress.
        </p>
      )}
      <Table aria-label={`Milestones of version ${version.number}`}>
        <TableHeader>
          <TableRow>
            <TableHead>Milestone</TableHead>
            {parties && <TableHead>Parties</TableHead>}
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
              {parties && (
                <TableCell className="whitespace-normal">
                  <Parties parties={milestone.parties} />
                </TableCell>
              )}
              <TableCell>{formatDate(milestone.plannedDate)}</TableCell>
              {progress && (
                <TableCell>
                  {milestone.state ? milestoneStateLabels[milestone.state] : ""}
                </TableCell>
              )}
              {progress && (
                <TableCell className="whitespace-normal">
                  <Completion milestone={milestone} />
                </TableCell>
              )}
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

export function ErrorBoundary({ error, params }: Route.ErrorBoundaryProps) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section className="flex flex-col">
      <BackToVersions payRunId={params.payRunId!} />
      {/* The list beside it is of Pay runs, so none to choose a Version from. */}
      <BesideListProvider value={false}>
        <RecordNotFound icon={DocumentDuplicateIcon} noun={versionNoun} />
      </BesideListProvider>
    </section>
  );
}
