import { PencilIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, useLocation } from "react-router";

import { MilestoneList } from "../components/milestone-list";
import {
  BackToMilestoneSets,
  MilestoneSetNotFound,
} from "../components/milestone-set-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { useMilestoneSetSearch } from "../lib/milestone-set-search";
import { milestoneSetKindNames } from "../lib/milestone-sets";
import { payFrequencyNames } from "../lib/pay-groups";

import type { Route } from "./+types/milestone-set";

/**
 * The Milestone set's tabs, each a child route at its address plus `path`.
 * Changes alone so far: Used by, at the page's own address, and Versions
 * come with their own maps.
 */
const tabs = [{ label: "Changes", path: "/changes" }];

/**
 * The Milestone set, Archived or not, whatever the list shows, with its
 * latest version: Not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const milestoneSet = await context
    .get(entitiesDataContext)
    .findMilestoneSet(params.id);
  if (!milestoneSet) throw data(null, { status: 404 });
  return { milestoneSet };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.milestoneSet.name ?? "Milestone Sets" }];
}

/**
 * A Milestone set's page, beside the list: its header, with its name,
 * Default and Archived badges, and its Pay frequency, kind and latest
 * version, then the latest version's Milestones in order, above its tabs
 * and the tab below them. Edit, in its header, unless it's Archived.
 */
export default function MilestoneSet({ loaderData }: Route.ComponentProps) {
  const { milestoneSet } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useMilestoneSetSearch();
  const base = `/milestones/${milestoneSet.id}`;

  return (
    <article className="flex flex-col gap-4">
      <BackToMilestoneSets />
      <RecordHeader
        title={milestoneSet.name}
        badges={
          <>
            {milestoneSet.isDefault && (
              <Badge variant="secondary">Default</Badge>
            )}
            {milestoneSet.archived && <ArchivedBadge />}
          </>
        }
        actions={
          // An Archived set is read-only.
          !milestoneSet.archived && (
            <Button variant="outline" size="sm" asChild>
              <Link to={{ pathname: `${base}/edit`, search }}>
                <PencilIcon aria-hidden className="size-4" />
                Edit
              </Link>
            </Button>
          )
        }
        details={[
          {
            label: "Pay frequency",
            value: payFrequencyNames[milestoneSet.frequency],
          },
          { label: "Kind", value: milestoneSetKindNames[milestoneSet.kind] },
          {
            label: "Latest version",
            value: `Version ${milestoneSet.version.number}`,
          },
        ]}
      />
      <MilestoneList milestones={milestoneSet.version.milestones} />
      <TabBar
        label="Milestone set"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

/**
 * An unknown Milestone set: not found, beside the list. Anything else goes
 * to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <MilestoneSetNotFound error={error} />;
}
