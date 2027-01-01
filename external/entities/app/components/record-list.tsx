import type { Noun } from "@poc/ui/lib/noun";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import {
  cleared,
  type Filter,
  inUse,
  showArchived,
} from "@poc/ui/patterns/filters";
import { ListAndDetail, type ListRow } from "@poc/ui/patterns/list-and-detail";
import { useAddressFilters } from "@poc/ui/react-router";
import type { ComponentProps, ReactNode } from "react";
import { Link, Outlet, useLocation, useParams } from "react-router";

import type { PagedSearch } from "../lib/list-search";

export type SelectFilter = Extract<Filter, { kind: "select" }>;

interface RecordListProps<S extends PagedSearch> {
  noun: Noun;
  /** The list's accessible name, where it isn't the noun's plural. */
  label?: string;
  icon: ComponentProps<typeof NothingYet>["icon"];
  /** From `listSearchIn`, which keeps the list's search in the address. */
  address: {
    path: string;
    searchFor: (list: S) => string;
    listSearchOf: (search: string) => S;
  };
  placeholder: string;
  /** Each named as its parameter in the address. Show Archived follows them. */
  selects?: readonly SelectFilter[];
  /** What the rows are, as the loader read them. */
  list: S;
  pages: number;
  total: number;
  rows: readonly Omit<ListRow, "href">[];
  /** The search a row's link has, where it isn't the whole of the list's. */
  rowSearchFor?: (list: S) => string;
  notice?: ReactNode;
  /** Offers to add the first, at `new` under the list's path. */
  adds?: boolean;
  /** What makes the records appear, where the User can't add one here. */
  line?: string;
}

/** What `search`'s filters are set to, by name. */
function valuesIn(search: string, selects: readonly SelectFilter[]) {
  const params = new URLSearchParams(search);
  return {
    ...Object.fromEntries(
      selects.map(({ name }) => [name, params.get(name) ?? undefined]),
    ),
    archived: params.has("archived"),
  };
}

/** Pages that add or change something, which a phone shows without previous and next. */
const isForm = (pathname: string) =>
  /\/(new|edit|generate|off-cycle)\/?$/.test(pathname);

/**
 * One of Entities' lists, its route's page: a `ListAndDetail` whose search,
 * filters and page are in the address. The record or form open is the route's
 * `Outlet`, by the `id` or `payGroupId` in its path.
 */
export function RecordList<S extends PagedSearch>({
  noun,
  label,
  icon,
  address: { path, searchFor, listSearchOf },
  placeholder,
  selects = [],
  list,
  pages,
  total,
  rows,
  rowSearchFor = searchFor,
  notice,
  adds = false,
  line,
}: RecordListProps<S>) {
  const { pathname, search: current } = useLocation();
  const { id, payGroupId } = useParams();
  const { search, change } = useAddressFilters();
  // Ahead of the rows while they load, which `list` says.
  const asked = listSearchOf(search);
  const offered = [...selects, showArchived];
  // By these alone, as a page beside the list may keep options there too.
  const listed = (from: string) => {
    const params = new URLSearchParams(searchFor(listSearchOf(from)));
    return JSON.stringify(
      ["q", "archived", "page", "size", ...selects.map(({ name }) => name)].map(
        (name) => params.get(name),
      ),
    );
  };
  const loading = listed(search) !== listed(current);
  const shows =
    pathname.replace(/\/$/, "") === path
      ? "list"
      : isForm(pathname)
        ? "form"
        : "record";
  const used = inUse(offered, valuesIn(searchFor(list), selects));
  const narrowed = list.query.trim() !== "" || used.length > 0;

  return (
    <ListAndDetail
      noun={noun}
      label={label}
      shows={shows}
      selected={id ?? payGroupId}
      backHref={path + searchFor(asked)}
      search={{
        query: asked.query,
        onSearch: (typed) => change({ q: typed.trim() }),
        placeholder,
      }}
      filters={{
        offered,
        values: valuesIn(searchFor(asked), selects),
        onChange: change,
      }}
      notice={notice}
      rows={rows.map((row) => ({
        ...row,
        href: `${path}/${row.id}${rowSearchFor(asked)}`,
      }))}
      loading={loading}
      empty={
        narrowed ? (
          <NoMatch
            noun={noun}
            query={list.query}
            filters={used}
            onClear={() => change({ q: "", ...cleared(offered) })}
          />
        ) : (
          <NothingYet
            icon={icon}
            noun={noun}
            line={line}
            {...(adds && {
              renderAdd: (props: { children: ReactNode }) => (
                <Link {...props} to={`${path}/new`} />
              ),
            })}
          />
        )
      }
      paging={{
        page: list.page,
        // Only while it loads: an address past the last page shows the last.
        asked: loading ? asked.page : list.page,
        pages,
        size: list.size,
        total,
        // Previous and Next keep the path, so what's open stays open.
        href: (page) => pathname + searchFor({ ...asked, page }),
      }}
      renderLink={({ href, ...props }, { keepScroll }) => (
        <Link to={href} preventScrollReset={keepScroll} {...props} />
      )}
    >
      {/* With no rows, there's nothing to choose. */}
      {(shows !== "list" || rows.length > 0) && <Outlet />}
    </ListAndDetail>
  );
}
