import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { isCountry, type Country } from "@poc/ui/lib/countries";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

import {
  isPayrollProviderKind,
  type PayrollProviderKind,
} from "./payroll-providers";

/**
 * What the Payroll providers list shows: page `page`, `size` to a page, of
 * the Payroll providers matching `query`, Archived or in use, in `country`
 * and of `kind`, or any when it's `undefined`. The Legal Entities list's
 * `ListSearch` counterpart.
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
 * The list's search: `?q=…` for a query, `country=GB` for a Country,
 * `kind=internal` or `kind=external` for a kind, `archived` for the
 * Archived ones, `page=N` for a page after the first, and `size=N` for
 * other than `pageSize` to a page. Nothing for the first page of every
 * Payroll provider in use.
 */
export function payrollProviderSearchFor({
  query,
  country,
  kind,
  archived,
  page,
  size,
}: PayrollProviderListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (country !== undefined) params.set("country", country);
  if (kind !== undefined) params.set("kind", kind);
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return searchOf(params);
}

/**
 * The list's search in a URL's search string, a malformed or unknown value
 * read as its default.
 */
export function payrollProviderListSearchOf(
  search: string,
): PayrollProviderListSearch {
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
}

/**
 * Only the list's search from a URL's search string, as
 * `payrollProviderSearchFor` writes it: what every link in the Payroll
 * Providers section keeps, dropping anything else.
 */
export function keepPayrollProviderSearch(search: string) {
  return payrollProviderSearchFor(payrollProviderListSearchOf(search));
}

/**
 * The Payroll provider `id`'s page, on its Used by tab, keeping only the
 * list's search from `url`: where an action goes once it's done.
 */
export const payrollProviderPageOf = (url: URL, id: string) =>
  `/providers/${id}${keepPayrollProviderSearch(url.search)}`;

/** `keepPayrollProviderSearch` of the current page's search, for its links. */
export function usePayrollProviderSearch() {
  return keepPayrollProviderSearch(useLocation().search);
}

/** The param a Payroll provider's tab's page goes in, after the list's search. */
type TabPageParam = "changes-page";

/**
 * A Payroll provider's tab's search: the list's search, then its
 * `param=N` for a page after the first.
 */
export function payrollProviderTabSearchFor(
  list: PayrollProviderListSearch,
  param: TabPageParam,
  page: number,
) {
  const params = new URLSearchParams(payrollProviderSearchFor(list));
  if (page > 1) params.set(param, String(page));
  return searchOf(params);
}

/**
 * Navigates the list from the current page to `changes` of its search, as
 * the Legal Entities list's `useListNavigate` does: keeps its path and the
 * rest of the search, starts again at the first page, and replaces the
 * history entry.
 */
export function usePayrollProviderListNavigate() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return useCallback(
    (changes: Partial<Omit<PayrollProviderListSearch, "page">>) =>
      void navigate(
        {
          pathname,
          search: payrollProviderSearchFor({
            ...payrollProviderListSearchOf(search),
            ...changes,
            page: 1,
          }),
        },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, search],
  );
}
