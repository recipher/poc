import { DocumentPlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, useLocation } from "react-router";

import {
  BackToSchedules,
  SchedulePayGroupNotFound,
} from "../components/schedule-pay-group-not-found";
import { OptionalLink } from "../components/optional-link";
import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministrator } from "../lib/fga.server";
import { requirePayGroupView } from "../lib/legal-entity-access.server";
import { payDateStructureInWords, payGroupAnchor } from "../lib/pay-groups";
import { generateSearchFor, useScheduleSearch } from "../lib/schedule-search";

import type { Route } from "./+types/schedules-pay-group";

/**
 * The Pay group's tabs, each a child route at its address plus `path`:
 * Schedules, the index, at the page's own address, then Generations and
 * Changes.
 */
const tabs: { label: string; path: string; administrator?: true }[] = [
  { label: "Schedules", path: "" },
  // How its Schedules were made, and its History, which only an
  // Administrator sees.
  { label: "Generations", path: "/generations", administrator: true },
  { label: "Changes", path: "/changes", administrator: true },
];

/**
 * The Pay group, Archived or not, with its Legal Entity and its Milestone
 * set's latest version: Not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const found = await context
    .get(entitiesDataContext)
    .findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const { employerOfRecord } = await requirePayGroupView(context, {
    payGroupId: payGroup.id,
    accountId: legalEntity.accountId,
  });
  const administrator = await isAdministrator(context);
  // Restoring and generating are an Administrator's alone.
  const restore = administrator ? " Restore it to generate." : "";
  return {
    payGroup: { id: payGroup.id, name: payGroup.name },
    legalEntity,
    administrator,
    employerOfRecord,
    // Nothing new is made for an Archived Pay group or Legal Entity: its
    // page is read-only, saying why. Only an Administrator generates.
    generates: !payGroup.archived && !legalEntity.archived && administrator,
    readOnly: payGroup.archived
      ? `Archived: its live schedules stay readable.${restore}`
      : legalEntity.archived
        ? `Its legal entity is archived: its live schedules stay readable.${restore}`
        : undefined,
    payDates: payDateStructureInWords(payGroup),
    milestoneSet: milestoneSet && {
      id: milestoneSet.id,
      name: milestoneSet.name,
      version: milestoneSet.version.number,
    },
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.payGroup.name ?? "Schedules" }];
}

/**
 * A Pay group's page, beside the Schedules list: its header, with its
 * Legal Entity, how its Pay dates are worked out, and its Milestone set at
 * its latest version, with Generate unless it or its Legal Entity is
 * Archived, when a line beneath says why it's read-only, above its tabs
 * and the tab below them.
 */
export default function SchedulesPayGroup({
  loaderData,
}: Route.ComponentProps) {
  const {
    payGroup,
    legalEntity,
    administrator,
    employerOfRecord,
    generates,
    readOnly,
    payDates,
    milestoneSet,
  } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useScheduleSearch();
  const base = `/schedules/${payGroup.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToSchedules />}
        title={payGroup.name}
        actions={
          generates && (
            <Button size="sm" asChild>
              <Link
                to={{
                  pathname: "/schedules/generate",
                  search: generateSearchFor(payGroup.id, search),
                }}
              >
                <DocumentPlusIcon aria-hidden className="size-4" />
                Generate
              </Link>
            </Button>
          )
        }
        details={[
          {
            label: "Legal entity",
            value: (
              <Link
                to={`/entities/${legalEntity.id}`}
                className="flex items-center gap-2 underline"
              >
                <Flag
                  country={legalEntity.country}
                  decorative
                  className="h-3 w-4 shrink-0"
                />
                {legalEntity.legalName}
              </Link>
            ),
          },
          {
            label: "Pay dates",
            // The Pay group's row on its Legal Entity's Pay groups tab,
            // which its Employer of record's Accounts don't see.
            value: (
              <OptionalLink
                to={`/entities/${legalEntity.id}#${payGroupAnchor(payGroup.id)}`}
                linked={!employerOfRecord}
              >
                {payDates}
              </OptionalLink>
            ),
          },
          {
            label: "Milestone set",
            // Milestone sets are an Administrator's alone, so only they
            // get a link.
            value: !milestoneSet ? (
              "None"
            ) : (
              <OptionalLink
                to={`/milestones/${milestoneSet.id}`}
                linked={administrator}
              >
                {milestoneSet.name}, version {milestoneSet.version}
              </OptionalLink>
            ),
          },
        ]}
      />
      {readOnly && <p className="text-sm text-muted-foreground">{readOnly}</p>}
      <TabBar
        label="Pay group"
        tabs={tabs
          .filter((tab) => administrator || !tab.administrator)
          .map((tab) => ({
            label: tab.label,
            href: `${base}${tab.path}${search}`,
            // A Generation opened out is still the Generations tab.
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

/**
 * An unknown Pay group: not found, beside the list. Anything else goes to
 * the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
