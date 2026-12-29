import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { isCountry, type Country } from "@poc/ui/lib/countries";

import { listSearchIn } from "./list-search";
import {
  isPayrollProviderKind,
  type PayrollProviderKind,
} from "./payroll-providers";

export interface PayrollProviderListSearch {
  query: string;
  country: Country | undefined;
  kind: PayrollProviderKind | undefined;
  archived: boolean;
  page: number;
  size: number;
}

export const payrollProvidersPath = "/providers";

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
