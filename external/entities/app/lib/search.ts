import { pageOf, pageSize, sizeOf } from "@poc/db/paging";

import type { BelongsTo } from "../data/legal-entities.server";
import { listSearchIn } from "./list-search";
import { ulid } from "./ulid";

/**
 * What the list shows: page `page`, `size` to a page, of the Legal Entities
 * matching `query`, Archived or in use, belonging to `belongsTo` (`internal`,
 * or an Account's id), or to anyone when it's `undefined`.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
  belongsTo: BelongsTo | undefined;
}

/**
 * `value` as a `belongsTo`: `internal`, or something shaped like an Account's
 * id, which the list then checks it knows. Anything else is All.
 */
function belongsToOf(value: string | null): BelongsTo | undefined {
  if (value === "internal") return value;
  return value !== null && ulid.test(value) ? value : undefined;
}

/**
 * Where the Legal Entities list is, each Legal Entity's page below it, as
 * `app/routes.ts` serves them.
 */
export const legalEntitiesPath = "/entities";

/**
 * The Legal Entities list's search: `?q=…` for a query, `archived` for the
 * Archived Legal Entities, `page=N` for a page after the first, `size=N`
 * for other than `pageSize` to a page, and `belongs-to=internal` or
 * `belongs-to=<Account id>` for whom they belong to. Nothing for the first
 * page of every Legal Entity in use. A Legal Entity's page is on its Pay
 * groups tab.
 */
export const {
  searchFor,
  listSearchOf,
  tabSearchFor,
  keepSearch: keepListSearch,
  pageOf: legalEntityPageOf,
  useKeptSearch: useListSearch,
  useListNavigate,
} = listSearchIn<ListSearch>({
  path: legalEntitiesPath,
  paramsOf({ query, archived, page, size, belongsTo }) {
    const params = new URLSearchParams();
    const q = query.trim();
    if (q) params.set("q", q);
    if (archived) params.set("archived", "");
    if (page > 1) params.set("page", String(page));
    if (size !== pageSize) params.set("size", String(size));
    if (belongsTo !== undefined) params.set("belongs-to", belongsTo);
    return params;
  },
  listSearchOf(search) {
    const params = new URLSearchParams(search);
    return {
      query: params.get("q") ?? "",
      archived: params.has("archived"),
      page: pageOf(params.get("page")),
      size: sizeOf(params.get("size")),
      belongsTo: belongsToOf(params.get("belongs-to")),
    };
  },
});
