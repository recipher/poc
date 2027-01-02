import { NoMatch } from "@poc/ui/patterns/empty-state";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { useAddressFilters, useListLoading } from "@poc/ui/react-router";
import { Link, Outlet, useLocation, useParams } from "react-router";

import { holidaysDataContext } from "../data/holidays.server";
import { countryPath, countryYearPath } from "../lib/country";
import { countryNoun } from "../lib/noun";
import { listSearchOf, listSearchOfRequest, searchFor } from "../lib/search";

import type { Route } from "./+types/countries";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, page, size } = listSearchOfRequest(request);
  return {
    query,
    ...(await context
      .get(holidaysDataContext)
      .searchCountries(query, { page, size })),
  };
}

export function meta() {
  return [{ title: "Holidays" }];
}

/** The Countries, beside the one open or Sync, which has nothing to step through. */
/** What an address asks the list for, to tell one list from another. */
const listed = (search: string) => {
  const { query, page, size } = listSearchOf(search);
  return [query, page, size];
};

export default function Countries({ loaderData }: Route.ComponentProps) {
  const { query, size, countries, page, pages, total } = loaderData;
  const { pathname } = useLocation();
  const { country: open, year } = useParams();
  const address = useAddressFilters();
  // Ahead of the rows while they load.
  const asked = listSearchOf(address.search);
  const loading = useListLoading(address.search, listed);
  // A Region is the open Country's own, so another Country's link drops it.
  const search = searchFor({ ...asked, region: "" });

  return (
    <ListAndDetail
      noun={countryNoun}
      shows={
        pathname === "/"
          ? "list"
          : pathname.startsWith("/countries/")
            ? "record"
            : "form"
      }
      selected={open?.toUpperCase()}
      backHref={`/${search}`}
      search={{
        query: asked.query,
        onSearch: (typed) => address.change({ q: typed.trim() }),
        placeholder: "Name or code",
      }}
      rows={countries.map(({ country, name }) => ({
        id: country,
        href:
          (year && /^\d{4}$/.test(year)
            ? countryYearPath(country, Number(year))
            : countryPath(country)) + search,
        title: name,
        country,
      }))}
      loading={loading}
      empty={
        <NoMatch
          noun={countryNoun}
          query={query}
          onClear={() => address.change({ q: "" })}
        />
      }
      paging={{
        page,
        // Only while it loads: an address past the last page shows the last.
        asked: loading ? asked.page : page,
        pages,
        size,
        total,
        // Previous and Next keep the path, so what's open stays open.
        href: (to) => pathname + searchFor({ ...asked, page: to }),
      }}
      renderLink={({ href, ...props }, { keepScroll }) => (
        <Link to={href} preventScrollReset={keepScroll} {...props} />
      )}
    >
      <Outlet />
    </ListAndDetail>
  );
}
