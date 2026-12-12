import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import {
  data,
  isRouteErrorResponse,
  Link,
  Outlet,
  useLocation,
} from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";

import type { Route } from "./+types/operations-team";

/**
 * The Operations team's tabs, each a child route at its address plus
 * `path`: Details, its edit form, at the page's own address, then Changes.
 */
const tabs = [
  { label: "Details", path: "" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Operations team, Archived or not: Not found for an unknown or
 * malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const operationsTeam = await context
    .get(entitiesDataContext)
    .findOperationsTeam(params.id);
  if (!operationsTeam) throw data(null, { status: 404 });
  return { operationsTeam };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.operationsTeam.name ?? "Settings" }];
}

/**
 * An Operations team's page, under Settings' Operations teams tab: its
 * header, with its name and its Country and Region, above its tabs,
 * Details and Changes, and the tab below them.
 */
export default function OperationsTeam({ loaderData }: Route.ComponentProps) {
  const { operationsTeam } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const base = `/settings/operations-teams/${operationsTeam.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        title={operationsTeam.name}
        details={[
          {
            label: "Country",
            value: (
              <CountryAndRegion
                country={operationsTeam.country}
                region={operationsTeam.region}
              />
            ),
          },
        ]}
      />
      <TabBar
        label="Operations team"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

/**
 * An unknown Operations team: not found, under the Operations teams tab.
 * Anything else goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="operations-team-not-found"
      className="flex flex-col gap-4"
    >
      <h2 id="operations-team-not-found" className="text-xl font-semibold">
        Operations team not found
      </h2>
      <p className="text-sm text-muted-foreground">
        <Link to="/settings" className="underline">
          Pick an operations team from the list.
        </Link>
      </p>
    </section>
  );
}
