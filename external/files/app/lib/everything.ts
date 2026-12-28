// Everything our staff have exchanged, as one table: what its columns filter
// by, and its address. Filters go in it, and the words of a search
// never do, as the Shell gives a page's address to the Assistant and to
// Trails (ADR 0117).
import { z } from "zod";

import { type FileKind, kindsText } from "./file-kinds.ts";
import { fileRequestPath } from "./file-requests.ts";
import { askedPageOf } from "./list-page.ts";
import {
  counterpartyParam,
  legalEntityParam,
  noLegalEntity,
} from "./recipient-address.ts";
import {
  type CounterpartyRef,
  counterpartyTypes,
  transferPath,
} from "./transfers.ts";

export const everythingPath = "/everything";

/** The most characters a search holds: a title's worth. */
export const maxWordsLength = 200;

/** What an entry is: a Transfer to us or from us, or a File request. */
export const entryTypes = {
  received: "Received",
  sent: "Sent",
  asked: "Asked",
} as const;

export type EntryType = keyof typeof entryTypes;

/**
 * What an entry's badges say, in the order they're offered: its status, or
 * what is said in place of it or beside it. A filter goes by these, so
 * Available leaves out what's Collected or Reported, and Open what's overdue.
 */
export const shownStatuses = {
  checking: "Checking",
  available: "Available",
  collected: "Collected",
  reported: "Reported",
  refused: "Refused",
  recalled: "Recalled",
  expired: "Expired",
  erased: "Erased",
  misdelivery: "Misdelivery",
  needs_team: "Needs a team",
  open: "Open",
  overdue: "Overdue",
  answered: "Answered",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;

export type ShownStatus = keyof typeof shownStatuses;

/** What each column is filtered by: any of what it holds, or all for none. */
export interface Filters {
  types: EntryType[];
  /** Each as `counterpartyKey` has it. */
  who: string[];
  /** Each one's id, or `noLegalEntity`. */
  legalEntities: string[];
  statuses: ShownStatus[];
}

export type FilteredColumn = keyof Filters;

/** What each column that can be filtered is called. */
export const columnNames = {
  types: "Type",
  who: "Who",
  legalEntities: "Legal entity",
  statuses: "Status",
} as const satisfies Record<FilteredColumn, string>;

export const noFilters: Filters = {
  types: [],
  who: [],
  legalEntities: [],
  statuses: [],
};

export const isFiltered = (filters: Filters) =>
  Object.values(filters).some((chosen: string[]) => chosen.length > 0);

/** Each column's search parameter. */
const params = {
  types: "type",
  who: counterpartyParam,
  legalEntities: legalEntityParam,
  statuses: "status",
} as const satisfies Record<FilteredColumn, string>;

const isId = (value: string) => z.ulid().safeParse(value).success;

const isWho = (value: string) => {
  const [type = "", id = "", ...rest] = value.split(":");
  return Object.hasOwn(counterpartyTypes, type) && isId(id) && !rest.length;
};

/** The filters a search asks for, without anything that isn't one. */
export function filtersOf(search: URLSearchParams): Filters {
  const chosen = (column: FilteredColumn) => [
    ...new Set(search.get(params[column])?.split(",") ?? []),
  ];
  return {
    types: chosen("types").filter((each): each is EntryType =>
      Object.hasOwn(entryTypes, each),
    ),
    who: chosen("who").filter(isWho),
    legalEntities: chosen("legalEntities").filter(
      (each) => each === noLegalEntity || isId(each),
    ),
    statuses: chosen("statuses").filter((each): each is ShownStatus =>
      Object.hasOwn(shownStatuses, each),
    ),
  };
}

const searchParamsOf = (filters: Filters, page = 1) =>
  new URLSearchParams([
    ...Object.entries(params).flatMap(([column, param]) => {
      const chosen = filters[column as FilteredColumn];
      return chosen.length > 0 ? [[param, chosen.join(",")]] : [];
    }),
    ...(page > 1 ? [["page", String(page)]] : []),
  ]);

const withSearch = (path: string, search: URLSearchParams) =>
  search.size > 0 ? `${path}?${search}` : path;

/** The table's address, filtered so, at page `page`. */
export const everythingHref = (filters: Filters, page = 1) =>
  withSearch(everythingPath, searchParamsOf(filters, page));

/** What a record opened from the table has in its address, to return to it. */
const listParam = "in";
const everythingList = "everything";

/** What of a page's search the table's own Section link keeps. */
export const keptByEverything = (search: string) => {
  const asked = new URLSearchParams(search);
  return withSearch("", searchParamsOf(filtersOf(asked), askedPageOf(asked)));
};

/** Whether a record's page was opened from the table. */
export const isFromEverything = (search: string) =>
  new URLSearchParams(search).get(listParam) === everythingList;

/**
 * What a link to a record adds to its address, on the page at `pathname` and
 * `search`, so that the table's filters last while one record leads to
 * another: nothing on a page that didn't start there.
 */
export function carriedSearch({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}): string {
  if (pathname !== everythingPath && !isFromEverything(search)) return "";
  const asked = new URLSearchParams(search);
  return `?${new URLSearchParams([
    [listParam, everythingList],
    ...searchParamsOf(filtersOf(asked), askedPageOf(asked)),
  ])}`;
}

/** The page of everything exchanged with one Counterparty, and its paging. */
export const counterpartyPath = ({ type, id }: CounterpartyRef) =>
  `/counterparties/${type}/${id}`;
/** Its own, as the table's `page` may be in its address too. */
export const exchangedParam = "exchanged";

/** What an entry is called: its title or, where that's hidden, its kinds. */
export const entryName = ({
  title,
  kinds,
}: {
  title: string | null;
  kinds: readonly FileKind[];
}) => title ?? kindsText(kinds);

/** The page of a Transfer or File request. */
export const entryPath = ({
  kind,
  id,
}: {
  kind: "transfer" | "request";
  id: string;
}) => (kind === "transfer" ? transferPath(id) : fileRequestPath(id));

/** Whether `pathname` is a record's page, which the table or To do opens. */
export const isRecordPage = (pathname: string) =>
  /^\/((transfers|requests)\/(?!new$)[^/]+|counterparties\/[^/]+\/[^/]+)\/?$/.test(
    pathname,
  );
