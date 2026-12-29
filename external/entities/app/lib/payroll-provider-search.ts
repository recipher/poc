import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { isCountry, type Country } from "@poc/ui/lib/countries";

import { listSearchIn } from "./list-search";
import {
  isPayrollProviderKind,
  type PayrollProviderKind,
} from "./payroll-providers";

/**
 * What the Payroll providers list shows: page `page`, `size` to a page, of
 * the Payroll providers matching `query`, Archived or in use, in `country`
 * and of `kind`, or any when it's `undefined`.
 */
export interface PayrollProviderListSearch {
  query: string;
  country: Country | undefined;
  kind: PayrollProviderKind | undefined;
  archived: boolean;
  page: number;
  size: number;
}

/**
 * Where the Payroll providers list is, each provider's page below it, as
 * `app/routes.ts` serves them.
 */
export const payrollProvidersPath = "/providers";

/**
 * The Payroll providers list's search: `?q=…` for a query, `country=GB`
 * for a Country, `kind=internal` or `kind=external` for a kind, `archived`
 * for the Archived ones, `page=N` for a page after the first, and `size=N`
 * for other than `pageSize` to a page. Nothing for the first page of every
 * Payroll provider in use. A Payroll provider's page is on its Used by
 * tab.
 */
export const {
  searchFor: payrollProviderSearchFor,
  listSearchOf: payrollProviderListSearchOf,
  tabSearchFor: payrollProviderTabSearchFor,
  keepSearch: keepPayrollProviderSearch,
  pageOf: payrollProviderPageOf,
  useKeptSearch: usePayrollProviderSearch,
  useListNavigate: usePayrollProviderListNavigate,
} = listSearchIn<PayrollProviderListSearch>({
  path: payrollProvidersPath,
  paramsOf({ query, country, kind, archived, page, size }) {
    const params = new URLSearchParams();
    const q = query.trim();
    if (q) params.set("q", q);
    if (country !== undefined) params.set("country", country);
    if (kind !== undefined) params.set("kind", kind);
    if (archived) params.set("archived", "");
    if (page > 1) params.set("page", String(page));
    if (size !== pageSize) params.set("size", String(size));
    return params;
  },
  listSearchOf(search) {
    const params = new URLSearchParams(search);
    const country = params.get("country");
    const kind = params.get("kind");
    return {
      query: params.get("q") ?? "",
      country: country !== null && isCountry(country) ? country : undefined,
      kind: isPayrollProviderKind(kind) ? kind : undefined,
      archived: params.has("archived"),
      page: pageOf(params.get("page")),
      size: sizeOf(params.get("size")),
    };
  },
});
