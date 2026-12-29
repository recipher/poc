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
import { cn } from "@poc/ui/lib/utils";
import { NavLink } from "react-router";

import { ListSection } from "../components/list-section";
import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  payrollProviderListSearchOf,
  payrollProviderSearchFor,
  payrollProvidersPath,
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
  const search = usePayrollProviderSearch();
  const navigateList = usePayrollProviderListNavigate();
  const listSearch = { query, country, kind, archived, page, size };

  return (
    <ListSection
      label="Payroll Providers"
      selectedLabel="Selected payroll provider"
      things="payroll providers"
      path={payrollProvidersPath}
      list={listSearch}
      pages={pages}
      searchFor={payrollProviderSearchFor}
      empty={payrollProviders.length === 0}
      filters={
        <>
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
        </>
      }
    >
      <ul aria-label="Payroll providers" className="flex flex-col gap-1">
        {payrollProviders.map((provider) => (
          <li key={provider.id}>
            <NavLink
              to={{
                pathname: `${payrollProvidersPath}/${provider.id}`,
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
    </ListSection>
  );
}
