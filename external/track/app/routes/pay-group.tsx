import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { RecordHeader } from "@poc/ui/components/record-header";
import { formatDate } from "@poc/ui/lib/date";
import { data, Link } from "react-router";

import { OverdueBadge, PayRunStatusBadge } from "../components/pay-run-badges";
import {
  BackToPayGroups,
  PayGroupNotFound,
} from "../components/pay-group-not-found";
import {
  AccountLink,
  LegalEntityLink,
  PayGroupScheduleLink,
} from "../components/record-links";
import { payFrequencyName, payRunInPayGroup } from "../lib/pay-groups";
import { cycleKindLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-group";

/**
 * The Pay group `payGroupId` with all its Pay runs, or Not found, a 404,
 * when Track holds no Pay run of it or the User may not see it.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const payGroup = await readTrack(context, (track) =>
    track.readPayGroup(params.payGroupId),
  );
  if (!payGroup) throw data(null, { status: 404 });
  return { payGroup };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.payGroup.name ?? "Pay group" }];
}

/**
 * A Pay group's page, beside the list: its header, named by it, linking
 * to it (its Schedule) and its Legal Entity in Entities and its Account in
 * Account, above all its Pay runs of every Cycle, the active by Pay date
 * ascending, then the historical descending. Each opens with the Pay runs
 * list beside it kept to this Pay group.
 */
export default function PayGroup({ loaderData }: Route.ComponentProps) {
  const { payGroup } = loaderData;
  // Its Pay runs' Nudges name the Pay run, not the Pay group, so any.
  useNudges({ kinds: ["pay-run"] });

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToPayGroups />}
        title={payGroup.name}
        badges={payGroup.archived ? <ArchivedBadge /> : undefined}
        details={[
          {
            label: "Legal entity",
            value: <LegalEntityLink legalEntity={payGroup.legalEntity} />,
          },
          {
            label: "Account",
            value: <AccountLink account={payGroup.account} />,
          },
          { label: "Frequency", value: payFrequencyName(payGroup.frequency) },
          {
            label: "Schedule",
            value: (
              <PayGroupScheduleLink payGroupId={payGroup.id}>
                Schedule in Entities
              </PayGroupScheduleLink>
            ),
          },
        ]}
      />
      <ul
        aria-label={`Pay runs of ${payGroup.name}`}
        className="flex flex-col gap-1"
      >
        {payGroup.payRuns.map((payRun, index) => (
          <li key={payRun.id}>
            <Link
              to={payRunInPayGroup(payRun.id, payGroup.id, index)}
              className="flex flex-wrap items-center gap-3 rounded-md px-3 py-2 hover:bg-muted"
            >
              <span data-field className="font-medium">
                {cycleKindLabels[payRun.cycleKind]}
              </span>
              <span data-field className="text-sm text-muted-foreground">
                {formatDate(payRun.payDate)}
              </span>
              <PayRunStatusBadge data-field status={payRun.status} />
              {payRun.overdue && <OverdueBadge data-field />}
              {payRun.nextMilestone && (
                <span data-field className="text-sm text-muted-foreground">
                  Next: {payRun.nextMilestone.name},{" "}
                  {formatDate(payRun.nextMilestone.plannedDate)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** A Pay group Track holds no Pay run of: not found, beside the list. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayGroupNotFound error={error} />;
}
