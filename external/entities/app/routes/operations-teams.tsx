import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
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
import { Link, NavLink, Outlet, useLocation } from "react-router";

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

/** What the list says when it lists nothing. */
function emptyMessage(query: string, archived: boolean) {
  const teams = archived ? "archived operations teams" : "operations teams";
  return query.trim() ? (
    <>
      No {teams} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${teams}.`
  );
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
  const { pathname } = useLocation();
  const search = useOperationsTeamSearch();
  const navigateList = useOperationsTeamListNavigate();
  const selected = pathname.replace(/\/$/, "") !== operationsTeamsPath;
  const listSearch = { query, country, archived, page, size };

  return (
    // The column starts at the line, its divider running from it down.
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section
        aria-label="Operations Teams"
        className={cn(
          "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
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
        {operationsTeams.length > 0 ? (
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
                  <Flag
                    country={team.country}
                    className="h-4 w-auto shrink-0"
                  />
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
        ) : (
          <p className="text-sm text-muted-foreground">
            {emptyMessage(query, archived)}
          </p>
        )}
        {/* Previous and Next keep the path, so the selection stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) =>
            pathname + operationsTeamSearchFor({ ...listSearch, page: to })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: operationsTeamsPath,
            search: operationsTeamSearchFor({
              ...listSearch,
              archived: !archived,
              page: 1,
            }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide archived" : "Show archived"}
        </Link>
      </section>
      <section
        aria-label="Selected operations team"
        className={cn("min-w-0 flex-1 py-6 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
