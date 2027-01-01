import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { PayRunStatusBadge } from "@poc/ui/patterns/pay-run-status-badge";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { useAddressSearch } from "@poc/ui/react-router";
import { formatDate } from "@poc/ui/lib/date";
import { data, Link, Outlet, useLocation } from "react-router";

import { OverdueBadge } from "../components/overdue-badge";
import { PayRunNotFound } from "../components/not-found";
import {
  AccountLink,
  LegalEntityLink,
  PayGroupScheduleLink,
} from "../components/record-links";
import { cycleKindLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run";

export async function loader({ params, context }: Route.LoaderArgs) {
  const payRun = await readTrack(context, (track) =>
    track.readPayRun(params.payRunId),
  );
  if (!payRun) throw data(null, { status: 404 });
  return { payRun, manages: payRun.manages };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.payRun.payGroup.name ?? "Pay run" }];
}

/** What the tabs under it take from the Pay run. */
export interface PayRunContext {
  name: string;
  manages: boolean;
}

const tabs = [
  { label: "Milestones", path: "" },
  { label: "Notes", path: "/notes", manages: true },
  { label: "Versions", path: "/versions", superseded: true },
  { label: "Changes", path: "/changes", manages: true },
];

export default function PayRun({ loaderData }: Route.ComponentProps) {
  const { payRun, manages } = loaderData;
  useNudges({ kinds: ["pay-run"], id: payRun.id });
  const { pathname } = useLocation();
  const search = useAddressSearch();
  const path = pathname.replace(/\/+$/, "");
  const base = `/pay-runs/${payRun.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        title={payRun.payGroup.name}
        badges={
          <>
            <PayRunStatusBadge status={payRun.status} />
            {payRun.overdue && <OverdueBadge />}
            {payRun.archived && <ArchivedBadge />}
          </>
        }
        details={[
          {
            label: "Pay group",
            value: (
              <PayGroupScheduleLink payGroupId={payRun.payGroup.id}>
                {payRun.payGroup.name}
              </PayGroupScheduleLink>
            ),
          },
          {
            label: "Legal Entity",
            value: <LegalEntityLink legalEntity={payRun.legalEntity} />,
          },
          {
            label: "Account",
            value: (
              <AccountLink
                account={payRun.account}
                linked={payRun.accountViewable}
              />
            ),
          },
          { label: "Cycle", value: cycleKindLabels[payRun.cycleKind] },
          ...(payRun.periodFirstDay && payRun.periodLastDay
            ? [
                {
                  label: "Pay period",
                  value: `${formatDate(payRun.periodFirstDay)} – ${formatDate(payRun.periodLastDay)}`,
                },
              ]
            : []),
          { label: "Pay date", value: formatDate(payRun.payDate) },
          { label: "Schedule version", value: String(payRun.scheduleNumber) },
        ]}
      />
      <TabBar
        label="Pay run"
        tabs={tabs
          .filter((tab) => manages || !tab.manages)
          .filter((tab) => payRun.superseded || !tab.superseded)
          .map((tab) => ({
            label: tab.label,
            href: `${base}${tab.path}${search}`,
            current:
              path === `${base}${tab.path}` ||
              (tab.path !== "" && path.startsWith(`${base}${tab.path}/`)),
          }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet
        context={
          { name: payRun.payGroup.name, manages } satisfies PayRunContext
        }
      />
    </article>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayRunNotFound error={error} />;
}
