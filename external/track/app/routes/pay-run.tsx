import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { formatDate } from "@poc/ui/lib/date";
import { data, Link, Outlet, useLocation } from "react-router";

import { OverdueBadge, PayRunStatusBadge } from "../components/pay-run-badges";
import { BackToList, PayRunNotFound } from "../components/pay-run-not-found";
import {
  AccountLink,
  LegalEntityLink,
  PayGroupScheduleLink,
} from "../components/record-links";
import { isAdministrator } from "../lib/fga.server";
import { cycleKindLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run";

/**
 * The Pay run `payRunId`, or Not found, a 404, when Track holds none or
 * the User may not see it, and whether the User is an Administrator, who
 * alone sees its Administrator-only tabs.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const payRun = await readTrack(context, (track) =>
    track.readPayRun(params.payRunId),
  );
  if (!payRun) throw data(null, { status: 404 });
  return { payRun, administrator: await isAdministrator(context) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.payRun.payGroup.name ?? "Pay run" }];
}

/**
 * The Pay run's tabs, in order, each a child route at its address plus
 * `path`: Milestones, the index, at the page's own address, then Notes,
 * Versions and Changes. One marked `administrator` shows only to an
 * Administrator, one marked `superseded` only once Track keeps an earlier
 * version of the Pay run.
 */
const tabs = [
  { label: "Milestones", path: "" },
  { label: "Notes", path: "/notes", administrator: true },
  { label: "Versions", path: "/versions", superseded: true },
  { label: "Changes", path: "/changes", administrator: true },
];

/**
 * A Pay run's page, beside the list: its header, named by its Pay group,
 * with its Legal Entity, Account, Cycle kind, Pay period (none for an
 * Off-cycle), Pay date and Schedule version, badged with its status
 * (Cancelled, once its Off-cycle is Archived), Overdue once it is, and
 * Archived while any of its parents is, above its tabs and the tab below
 * them. Its Pay group links to its Schedule and its Legal Entity to its
 * page in Entities, its Account to its page in Account. On every tab, it
 * refetches when a Nudge names this Pay run (ADR 0068).
 */
export default function PayRun({ loaderData }: Route.ComponentProps) {
  const { payRun, administrator } = loaderData;
  useNudges({ kinds: ["pay-run"], id: payRun.id });
  const { pathname, search } = useLocation();
  // A trailing slash reaches the same tab, so it's the same page.
  const path = pathname.replace(/\/+$/, "");
  const base = `/pay-runs/${payRun.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToList />}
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
            label: "Legal entity",
            value: <LegalEntityLink legalEntity={payRun.legalEntity} />,
          },
          { label: "Account", value: <AccountLink account={payRun.account} /> },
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
          .filter((tab) => administrator || !tab.administrator)
          .filter((tab) => payRun.superseded || !tab.superseded)
          .map((tab) => ({
            label: tab.label,
            href: `${base}${tab.path}${search}`,
            // A version's own page is under its Versions tab.
            current:
              path === `${base}${tab.path}` ||
              (tab.path !== "" && path.startsWith(`${base}${tab.path}/`)),
          }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

/** A Pay run Track doesn't hold: not found, beside the list. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayRunNotFound error={error} />;
}
