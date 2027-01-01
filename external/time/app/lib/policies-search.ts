import { pageOf, pagesOf, shownPage } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";

import type { ListedPolicy } from "../data/policies-data.ts";
import {
  isAccountsForCountry,
  isAccountsForRegion,
  isCountrys,
  isUnderCountrys,
} from "./effective-policy.ts";
import { policyHref, policyName } from "./policies.ts";

/** What the list of Policies shows: those matching `query`, a page at a time. */
export interface PoliciesSearch {
  query: string;
  /** Without one, the page with the Policy that's open. */
  page?: number;
}

/** The list's search in a URL's: `?q=…` and `page=N`. */
export function policiesSearchOf(search: string): PoliciesSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    ...(params.has("page") ? { page: pageOf(params.get("page")) } : {}),
  };
}

/** The search string that shows it, with what `more` the page itself asks for. */
export function policiesSearchFor(
  { query, page }: PoliciesSearch,
  more: Record<string, string> = {},
) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (page) params.set("page", String(page));
  for (const [name, value] of Object.entries(more)) params.set(name, value);
  return searchOf(params);
}

const isListedUnder = (policy: ListedPolicy, other: ListedPolicy) =>
  policy.country === other.country &&
  (isCountrys(other)
    ? isUnderCountrys(policy)
    : isAccountsForCountry(other) &&
      isAccountsForRegion(policy) &&
      policy.accountId === other.accountId);

/** By its Country's name too, for a Region's and an Account's. */
function matches(policy: ListedPolicy, wanted: string) {
  const { country, region, accountName } = policy;
  return [
    policyName({ country, region: null, accountId: null }),
    region === null ? "" : policyName({ country, region, accountId: null }),
    accountName ?? "",
  ]
    .join(" ")
    .toLowerCase()
    .includes(wanted);
}

const perPage = 10;

/**
 * The page of Policies a search asks for (the last, if past it), or, where it
 * names none, the one with the Policy at `path`, if it's listed. What a match is
 * listed under stays with it, and counts.
 */
export function policiesPage(
  listed: readonly ListedPolicy[],
  { query, page }: PoliciesSearch,
  path: string,
) {
  const wanted = query.trim().toLowerCase();
  const found = listed.filter(
    (policy) =>
      matches(policy, wanted) ||
      listed.some(
        (other) => isListedUnder(other, policy) && matches(other, wanted),
      ),
  );
  const pages = pagesOf(found.length, perPage);
  const openAt = found.findIndex((policy) => policyHref(policy) === path);
  const shown = shownPage(
    page ?? Math.floor(Math.max(openAt, 0) / perPage) + 1,
    pages,
  );
  return {
    policies: found.slice((shown - 1) * perPage, shown * perPage),
    page: shown,
    pages,
    size: perPage,
    total: found.length,
  };
}
