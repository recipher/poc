import { pageOf, pageSize, sizeOf } from "@poc/db/paging";

import { listSearchIn } from "./list-search";
import {
  isMilestoneSetKind,
  milestoneSetPoolOf,
  type MilestoneSetKind,
  type MilestoneSetPool,
} from "./milestone-sets";

export interface MilestoneSetListSearch {
  query: string;
  frequency: MilestoneSetPool | undefined;
  kind: MilestoneSetKind | undefined;
  archived: boolean;
  page: number;
  size: number;
}

export const milestoneSetsPath = "/milestones";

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
