import { pageOf, pageSize, sizeOf } from "@poc/db/paging";

import type { BelongsTo } from "../data/legal-entities.server";
import { listSearchIn } from "./list-search";
import { ulid } from "./ulid";

export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
  belongsTo: BelongsTo | undefined;
}

function belongsToOf(value: string | null): BelongsTo | undefined {
  if (value === "internal") return value;
  return value !== null && ulid.test(value) ? value : undefined;
}

export const legalEntitiesPath = "/entities";

export const {
  address: legalEntitiesAddress,
  searchFor,
  listSearchOf,
  tabSearchFor,
  keepSearch: keepListSearch,
  pageOf: legalEntityPageOf,
  useKeptSearch: useListSearch,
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
