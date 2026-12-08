import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { holidaysDataContext } from "../data/holidays.server";
import { countryPath } from "../lib/country";
import { listSearchOfRequest, searchFor, useSearch } from "../lib/search";

import type { Route } from "./+types/countries";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, page, size } = listSearchOfRequest(request);
  return {
    query,
    size,
    ...(await context
      .get(holidaysDataContext)
      .searchCountries(query, { page, size })),
  };
}

export function meta() {
  return [{ title: "Holidays" }];
}

/**
 * The Countries column, beside the Country picked, if any. Narrow, it shows
 * only one of them: the Countries at `/`, the Country at `/countries/…`.
 */
export default function Countries({ loaderData }: Route.ComponentProps) {
  const { query, size, countries, page, pages } = loaderData;
  const { pathname } = useLocation();
  const picked = pathname !== "/";
  const onSearch = useSearch();
  // Every link keeps the column's search and page.
  const search = searchFor({ query, page, size });

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="countries-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-60 md:shrink-0 md:border-r md:pr-6",
          picked && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="countries-heading" className="text-2xl font-semibold">
            Holidays
          </h1>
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
                  to={{ pathname: countryPath(country), search }}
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
        {/* Previous and Next keep the path, so the Country stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) => pathname + searchFor({ query, page: to, size })}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      </section>
      <section
        aria-label="Picked country"
        className={cn("min-w-0 flex-1 md:block", !picked && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
