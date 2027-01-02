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

export const maxWordsLength = 200;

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

export interface Filters {
  types: EntryType[];
  /** Each as `counterpartyKey` has it. */
  who: string[];
  /** Each one's id, or `noLegalEntity`. */
  legalEntities: string[];
  statuses: ShownStatus[];
}

export type FilteredColumn = keyof Filters;

export const columnNames = {
  types: "Type",
  who: "Who",
  legalEntities: "Legal Entity",
  statuses: "Status",
} as const satisfies Record<FilteredColumn, string>;

/** Each column as a sentence says it: "Filter by Legal Entity". */
export const columnWords = {
  types: "type",
  who: "who",
  legalEntities: "Legal Entity",
  statuses: "status",
} as const satisfies Record<FilteredColumn, string>;

export const noFilters: Filters = {
  types: [],
  who: [],
  legalEntities: [],
  statuses: [],
};

export const isFiltered = (filters: Filters) =>
  Object.values(filters).some((chosen: string[]) => chosen.length > 0);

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

/** What in the address chooses which entries the table shows. */
export const everythingParams = [...Object.values(params), "page"];

/** What a column's filter says in one line: "Who: Oliver Bennett and 2 more". */
export function filterText(
  column: FilteredColumn,
  chosen: readonly string[],
): string | undefined {
  const [first, ...rest] = chosen;
  if (first === undefined) return undefined;
  const said =
    rest.length > 1 ? `${first} and ${rest.length} more` : chosen.join(", ");
  return `${columnNames[column]}: ${said}`;
}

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

export const everythingHref = (filters: Filters, page = 1) =>
  withSearch(everythingPath, searchParamsOf(filters, page));

const listParam = "in";
const everythingList = "everything";

export const keptByEverything = (search: string) => {
  const asked = new URLSearchParams(search);
  return withSearch("", searchParamsOf(filtersOf(asked), askedPageOf(asked)));
};

export const isFromEverything = (search: string) =>
  new URLSearchParams(search).get(listParam) === everythingList;

/** The list a record with this address was opened from, as it was. */
export const listBehind = (search: string) =>
  isFromEverything(search)
    ? {
        place: "Everything",
        to: `${everythingPath}${keptByEverything(search)}`,
      }
    : { place: "To do", to: "/" };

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

export const counterpartyPath = ({ type, id }: CounterpartyRef) =>
  `/counterparties/${type}/${id}`;
/** Its own, as the table's `page` may be in its address too. */
export const exchangedParam = "exchanged";

export const entryName = ({
  title,
  kinds,
}: {
  title: string | null;
  kinds: readonly FileKind[];
}) => title ?? kindsText(kinds);

export const entryPath = ({
  kind,
  id,
}: {
  kind: "transfer" | "request";
  id: string;
}) => (kind === "transfer" ? transferPath(id) : fileRequestPath(id));

export const isRecordPage = (pathname: string) =>
  /^\/(transfers\/(?!new$)[^/]+|requests\/(?!new$)[^/]+(\/edit)?|counterparties\/[^/]+\/[^/]+)\/?$/.test(
    pathname,
  );
