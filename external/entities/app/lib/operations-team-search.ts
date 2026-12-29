import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { isCountry, type Country } from "@poc/ui/lib/countries";

import { listSearchIn } from "./list-search";
import { isTeamKind, type TeamKind } from "./operations-teams";

/**
 * What the Operations teams list shows: page `page`, `size` to a page, of
 * the Operations teams matching `query`, Archived or in use, in `country`
 * and of `kind`, or any when it's `undefined`.
 */
export interface OperationsTeamListSearch {
  query: string;
  country: Country | undefined;
  kind: TeamKind | undefined;
  archived: boolean;
  page: number;
  size: number;
}

/**
 * Where the Operations teams list is, each team's page below it, as
 * `app/routes.ts` serves them.
 */
export const operationsTeamsPath = "/teams";

/**
 * The Operations teams list's search: `?q=…` for a query, `country=GB` for
 * a Country, `kind=payroll` for a Team kind, `archived` for the Archived
 * ones, `page=N` for a page after the first, and `size=N` for other than
 * `pageSize` to a page. Nothing for the first page of every Operations team
 * in use.
 */
export const {
  searchFor: operationsTeamSearchFor,
  listSearchOf: operationsTeamListSearchOf,
  tabSearchFor: operationsTeamTabSearchFor,
  keepSearch: keepOperationsTeamSearch,
  pageOf: operationsTeamPageOf,
  useKeptSearch: useOperationsTeamSearch,
  useListNavigate: useOperationsTeamListNavigate,
} = listSearchIn<OperationsTeamListSearch>({
  path: operationsTeamsPath,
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
      kind: isTeamKind(kind) ? kind : undefined,
      archived: params.has("archived"),
      page: pageOf(params.get("page")),
      size: sizeOf(params.get("size")),
    };
  },
});
