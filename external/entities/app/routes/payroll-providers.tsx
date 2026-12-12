import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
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
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { requireAdministrator } from "../lib/administrator.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  payrollProviderListSearchOf,
  payrollProviderSearchFor,
  usePayrollProviderListNavigate,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import {
  payrollProviderKindNames,
  payrollProviderKinds,
} from "../lib/payroll-providers";

import type { Route } from "./+types/payroll-providers";

/** A filter dropdown's value for every Payroll provider. */
const all = "all";

/**
 * The list's page of Payroll providers, searched, filtered by Country and
 * kind and paged as the query says, and the Countries to filter by: each
 * with a Payroll provider, and the one filtered to, by name.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = payrollProviderListSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const [countries, page] = await Promise.all([
    entities.listPayrollProviderCountries(),
    entities.searchPayrollProviders(list.query, list),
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
  return [{ title: "Payroll Providers" }];
}

/** What the list says when it lists nothing. */
function emptyMessage(query: string, archived: boolean) {
  const providers = archived
    ? "archived payroll providers"
    : "payroll providers";
  return query.trim() ? (
    <>
      No {providers} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${providers}.`
  );
}

/**
 * The Payroll providers column beside the Payroll provider selected, if
 * any, as the Legal Entities list lays itself out. Narrow, it shows only
 * one of them: the list at `/providers`, the rest below it.
 */
export default function PayrollProviders({ loaderData }: Route.ComponentProps) {
  const {
    query,
    country,
    kind,
    archived,
    size,
    countries,
    payrollProviders,
    page,
    pages,
  } = loaderData;
  const { pathname } = useLocation();
  const search = usePayrollProviderSearch();
  const navigateList = usePayrollProviderListNavigate();
  const selected = pathname.replace(/\/$/, "") !== "/providers";
  const listSearch = { query, country, kind, archived, page, size };

  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="payroll-providers-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="payroll-providers-heading" className="text-2xl font-semibold">
            Payroll Providers
          </h1>
          <Button size="sm" asChild>
            <Link to={{ pathname: "/providers/new", search }}>
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Link>
          </Button>
        </header>
        <SearchInput
          label="Search payroll providers"
          placeholder="Name"
          value={query}
          onSearch={(changed) => navigateList({ query: changed })}
        />
        <div className="flex gap-2">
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
          <Select
            value={kind ?? all}
            onValueChange={(picked) =>
              navigateList({
                kind: payrollProviderKinds.find((each) => each === picked),
              })
            }
          >
            <SelectTrigger aria-label="Kind" className="w-36 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={all}>All kinds</SelectItem>
              {payrollProviderKinds.map((each) => (
                <SelectItem key={each} value={each}>
                  {payrollProviderKindNames[each]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {payrollProviders.length > 0 ? (
          <ul aria-label="Payroll providers" className="flex flex-col gap-1">
            {payrollProviders.map((provider) => (
              <li key={provider.id}>
                <NavLink
                  to={{ pathname: `/providers/${provider.id}`, search }}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <Flag
                    country={provider.country}
                    className="h-4 w-auto shrink-0"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span data-name className="truncate font-medium">
                      {provider.name}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {payrollProviderKindNames[provider.kind]}
                    </span>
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
            pathname + payrollProviderSearchFor({ ...listSearch, page: to })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: "/providers",
            search: payrollProviderSearchFor({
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
        aria-label="Selected payroll provider"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
