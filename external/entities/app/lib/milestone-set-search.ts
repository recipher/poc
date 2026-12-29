import { pageOf, pageSize, sizeOf } from "@poc/db/paging";

import { listSearchIn } from "./list-search";
import {
  isMilestoneSetKind,
  milestoneSetPoolOf,
  type MilestoneSetKind,
  type MilestoneSetPool,
} from "./milestone-sets";

/**
 * What the Milestone sets list shows: page `page`, `size` to a page, of the
 * Milestone sets matching `query`, Archived or in use, of the pool
 * `frequency`, a Pay frequency or the Off-cycle pool, and of `kind`, or
 * any when it's `undefined`.
 */
export interface MilestoneSetListSearch {
  query: string;
  frequency: MilestoneSetPool | undefined;
  kind: MilestoneSetKind | undefined;
  archived: boolean;
  page: number;
  size: number;
}

/**
 * Where the Milestone sets list is, each set's page below it, as
 * `app/routes.ts` serves them.
 */
export const milestoneSetsPath = "/milestones";

/**
 * The Milestone sets list's search: `?q=…` for a query, `frequency=weekly`
 * for a Pay frequency or `frequency=off-cycle` for the Off-cycle pool, `kind=internal` or `kind=external` for a kind,
 * `archived` for the Archived ones, `page=N` for a page after the first,
 * and `size=N` for other than `pageSize` to a page. Nothing for the first
 * page of every Milestone set in use.
 */
export const {
  searchFor: milestoneSetSearchFor,
  listSearchOf: milestoneSetListSearchOf,
  tabSearchFor: milestoneSetTabSearchFor,
  keepSearch: keepMilestoneSetSearch,
  pageOf: milestoneSetPageOf,
  useKeptSearch: useMilestoneSetSearch,
  useListNavigate: useMilestoneSetListNavigate,
} = listSearchIn<MilestoneSetListSearch>({
  path: milestoneSetsPath,
  paramsOf({ query, frequency, kind, archived, page, size }) {
    const params = new URLSearchParams();
    const q = query.trim();
    if (q) params.set("q", q);
    if (frequency !== undefined) params.set("frequency", frequency);
    if (kind !== undefined) params.set("kind", kind);
    if (archived) params.set("archived", "");
    if (page > 1) params.set("page", String(page));
    if (size !== pageSize) params.set("size", String(size));
    return params;
  },
  listSearchOf(search) {
    const params = new URLSearchParams(search);
    const kind = params.get("kind");
    return {
      query: params.get("q") ?? "",
      frequency: milestoneSetPoolOf(params.get("frequency")),
      kind: isMilestoneSetKind(kind) ? kind : undefined,
      archived: params.has("archived"),
      page: pageOf(params.get("page")),
      size: sizeOf(params.get("size")),
    };
  },
});
