import { pageOf, pagesOf, shownPage } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";

/** What Approvals lists: the Accounts matching `query`, in use or Archived. */
export interface ApprovalsSearch {
  query: string;
  archived: boolean;
  /** Without one, the page with the Account that's open. */
  page?: number;
}

/** The list's search in a URL's: `?q=…`, `archived` and `page=N`. */
export function approvalsSearchOf(search: string): ApprovalsSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    ...(params.has("page") ? { page: pageOf(params.get("page")) } : {}),
  };
}

export function approvalsSearchFor({ query, archived, page }: ApprovalsSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (page) params.set("page", String(page));
  return searchOf(params);
}

const perPage = 10;

/**
 * The page of `accounts` a search asks for (the last, if past it), or, where it
 * names none, the one with the Account `open`, if it's listed.
 */
export function accountsPage<
  Account extends { id: string; name: string; archived: boolean },
>(
  accounts: readonly Account[],
  { query, archived, page }: ApprovalsSearch,
  open: string | undefined,
) {
  const wanted = query.trim().toLowerCase();
  const found = accounts.filter(
    (account) =>
      account.archived === archived &&
      account.name.toLowerCase().includes(wanted),
  );
  const pages = pagesOf(found.length, perPage);
  const openAt = found.findIndex(({ id }) => id === open);
  const shown = shownPage(
    page ?? Math.floor(Math.max(openAt, 0) / perPage) + 1,
    pages,
  );
  return {
    accounts: found.slice((shown - 1) * perPage, shown * perPage),
    page: shown,
    pages,
    size: perPage,
    total: found.length,
  };
}
