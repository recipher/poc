import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation, useParams } from "react-router";

import { holidaysDataContext } from "../data/holidays.server";
import { columnClasses, useDepth } from "../lib/columns";
import { countryPath, countryYearPath } from "../lib/country";
import { listSearchOfRequest, searchFor, useSearch } from "../lib/search";

import type { Route } from "./+types/countries";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, page, size, region, removed } = listSearchOfRequest(request);
  return {
    query,
    size,
    region,
    removed,
    ...(await context
      .get(holidaysDataContext)
      .searchCountries(query, { page, size })),
  };
}

export function meta() {
  return [{ title: "Holidays" }];
}

/**
 * The Countries column, the first of three, beside the Country's year
 * picked, if any, and the Holiday open in it. All three show from `lg`, the
 * deepest two from `md`, and the deepest alone below that.
 */
export default function Countries({ loaderData }: Route.ComponentProps) {
  const { query, size, region, removed, countries, page, pages } = loaderData;
  const { pathname } = useLocation();
  const depth = useDepth();
  const onSearch = useSearch();
  // Every Country's link keeps the lists' search: the column's and Show
  // removed. It drops the Region, which is the open Country's.
  const search = searchFor({ query, page, size, removed });
  // And the open Country's year, so picking another Country keeps it.
  const year = Number(useParams().year) || undefined;

  return (
    <main className="flex min-h-svh gap-6 p-6">
      <section
        aria-labelledby="countries-heading"
        className={cn(
          "min-w-0 flex-1 flex-col gap-4 md:w-60 md:flex-none md:shrink-0 md:border-r md:pr-6",
          columnClasses(1, depth),
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="countries-heading" className="text-2xl font-semibold">
            Holidays
          </h1>
          <Button variant="outline" size="sm" asChild>
            <Link to={{ pathname: "/sync", search }}>
              <ArrowPathIcon aria-hidden className="size-4" />
              Sync
            </Link>
          </Button>
        </header>
        <SearchInput
          label="Search countries"
          placeholder="Name or code"
          value={query}
          onSearch={onSearch}
        />
        {countries.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {countries.map(({ country, name }) => (
              <li key={country}>
                <NavLink
                  to={{
                    pathname: year
                      ? countryYearPath(country, year)
                      : countryPath(country),
                    search,
                  }}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <Flag
                    country={country}
                    decorative
                    className="h-4 w-auto shrink-0"
                  />
                  <span className="font-medium">{name}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No countries match{" "}
            <strong className="font-semibold text-foreground">{query}</strong>.
          </p>
        )}
        {/* Previous and Next keep the path, so the Country stays open, with its Region. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) =>
            pathname + searchFor({ query, page: to, size, region, removed })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      </section>
      {/* The Country's year and its Holiday, or, from `md`, Pick a Country. */}
      <div
        data-column
        className={cn(
          "min-w-0 flex-1",
          depth === 1 ? "hidden md:block" : "block",
        )}
      >
        <Outlet />
      </div>
    </main>
  );
}
