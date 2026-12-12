import { PlusIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { regionName } from "@poc/ui/lib/regions";
import { Link } from "react-router";

import { requireAdministrator } from "../lib/administrator.server";
import { entitiesDataContext } from "../data/legal-entities.server";

import type { Route } from "./+types/settings-operations-teams";

/** Every Operations team, by name. */
export async function loader({ context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return {
    operationsTeams: await context
      .get(entitiesDataContext)
      .listOperationsTeams(),
  };
}

/**
 * Settings' Operations teams tab: Add, above a table of every team, by
 * name, with its Country and Region, each name linking to its page, an
 * Archived one badged.
 */
export default function SettingsOperationsTeams({
  loaderData,
}: Route.ComponentProps) {
  const { operationsTeams } = loaderData;

  return (
    <div className="flex flex-col gap-4">
      <Button size="sm" className="self-start" asChild>
        <Link to="/settings/operations-teams/new">
          <PlusIcon aria-hidden className="size-4" />
          Add
        </Link>
      </Button>
      <table aria-label="Operations teams" className="w-fit text-sm">
        <thead>
          <tr className="border-b">
            {["Name", "Country", "Region"].map((heading) => (
              <th
                key={heading}
                scope="col"
                className="py-2 pr-6 text-left font-medium"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {operationsTeams.map(({ id, name, country, region, archived }) => (
            <tr key={id} className="border-b last:border-0">
              <td className="py-2 pr-6">
                <Link
                  to={`/settings/operations-teams/${id}`}
                  className="font-medium hover:underline"
                >
                  {name}
                </Link>
                {archived && <ArchivedBadge className="ml-2" />}
              </td>
              <td className="py-2 pr-6">
                <CountryWithFlag country={country} />
              </td>
              <td className="py-2 pr-6">{region && regionName(region)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
