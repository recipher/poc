import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import {
  byCountryName,
  countryName,
  type Country,
} from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";
import { cn } from "@poc/ui/lib/utils";
import { NavLink } from "react-router";

import { ListSection } from "../components/list-section";
import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  operationsTeamListSearchOf,
  operationsTeamSearchFor,
  operationsTeamsPath,
  useOperationsTeamListNavigate,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";

import type { Route } from "./+types/operations-teams";

/** A filter dropdown's value for every Operations team. */
const all = "all";

/**
 * The list's page of Operations teams, searched, filtered by Country and
 * paged as the query says, and the Countries to filter by: each with an
 * Operations team, and the one filtered to, by name.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = operationsTeamListSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const [countries, page] = await Promise.all([
    entities.listOperationsTeamCountries(),
    entities.searchOperationsTeams(list.query, list),
  ]);
  return {
    ...list,
    countries: [
      ...new Set<Country>([
        ...countries,
        ...(list.country ? [list.country] : []),
      ]),
    ].sort(byCountryName),
    ...page,
  };
}

export function meta() {
  return [{ title: "Operations Teams" }];
}

/**
 * The Operations teams column beside the Operations team selected, if any,
 * as the Payroll providers list lays itself out. Narrow, it shows only
 * one of them: the list at `/teams`, the rest below it.
 */
export default function OperationsTeams({ loaderData }: Route.ComponentProps) {
  const {
    query,
    country,
    archived,
    size,
    countries,
    operationsTeams,
    page,
    pages,
  } = loaderData;
  const search = useOperationsTeamSearch();
  const navigateList = useOperationsTeamListNavigate();
  const listSearch = { query, country, archived, page, size };

  return (
    <ListSection
      label="Operations Teams"
      selectedLabel="Selected operations team"
      things="operations teams"
      path={operationsTeamsPath}
      list={listSearch}
      pages={pages}
      searchFor={operationsTeamSearchFor}
      empty={operationsTeams.length === 0}
      filters={
        <>
          <SearchInput
            label="Search operations teams"
            placeholder="Name"
            value={query}
            onSearch={(changed) => navigateList({ query: changed })}
          />
          <Select
            value={country ?? all}
            onValueChange={(picked) =>
              navigateList({
                country: picked === all ? undefined : (picked as Country),
              })
            }
          >
            <SelectTrigger aria-label="Country" className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={all}>All countries</SelectItem>
              {countries.length > 0 && <SelectSeparator />}
              {countries.map((each) => (
                <SelectItem key={each} value={each}>
                  {countryName(each)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      }
    >
      <ul aria-label="Operations teams" className="flex flex-col gap-1">
        {operationsTeams.map((team) => (
          <li key={team.id}>
            <NavLink
              to={{ pathname: `${operationsTeamsPath}/${team.id}`, search }}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                  isActive && "bg-muted",
                )
              }
            >
              <Flag country={team.country} className="h-4 w-auto shrink-0" />
              <span className="flex min-w-0 flex-col">
                <span data-name className="truncate font-medium">
                  {team.name}
                </span>
                {team.region && (
                  <span className="text-sm text-muted-foreground">
                    {regionName(team.region)}
                  </span>
                )}
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </ListSection>
  );
}
