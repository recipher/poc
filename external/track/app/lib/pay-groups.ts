// The Pay groups list's search and how its rows name a Pay frequency:
// shared by its loader and its page.
import type { PayGroupSearch } from "../data/track.server";
import { pageHolding, searchForPage } from "./list-page";

/** Each Pay frequency's name, as Entities' screens show it. */
const payFrequencyNames: Record<string, string> = {
  weekly: "Weekly",
  fortnightly: "Fortnightly",
  "four-weekly": "Four-weekly",
  "semi-monthly": "Semi-monthly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  "half-yearly": "Half-yearly",
  annually: "Annually",
};

/**
 * A Pay frequency's name: Entities' value as its screens show it, the
 * value itself for one Track doesn't know, or "Not known" without one.
 */
export function payFrequencyName(frequency: string | null) {
  if (frequency === null) return "Not known";
  return payFrequencyNames[frequency] ?? frequency;
}

/** The Pay groups list's search, as its loader reads it. */
export type PayGroupListSearch = Required<
  Pick<PayGroupSearch, "query" | "archived">
> &
  Pick<PayGroupSearch, "accountId" | "legalEntityId">;

/**
 * The Pay groups list's search: `?q=…` for a name, `account=<id>` and
 * `legal-entity=<id>` for Entities' ids to filter by, and `archived` to
 * show Archived Pay groups too.
 */
export function payGroupSearchOf(search: string): PayGroupListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    accountId: params.get("account") || undefined,
    legalEntityId: params.get("legal-entity") || undefined,
  };
}

/** The search for `list`, empty for every unarchived Pay group. */
export function payGroupSearchFor({
  query,
  archived,
  accountId,
  legalEntityId,
}: PayGroupListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (accountId) params.set("account", accountId);
  if (legalEntityId) params.set("legal-entity", legalEntityId);
  if (archived) params.set("archived", "");
  const search = params.toString().replace(/archived=(&|$)/, "archived$1");
  return search ? `?${search}` : "";
}

/**
 * The address of a Pay run opened from the Pay group `payGroupId`'s page,
 * the `index`th there, from 0: its list beside it keeps to that Pay
 * group's Pay runs, all of them, in the same order, on the page that holds
 * it.
 */
export function payRunInPayGroup(
  payRunId: string,
  payGroupId: string,
  index = 0,
) {
  const params = new URLSearchParams({ "pay-group": payGroupId, view: "all" });
  return `/pay-runs/${payRunId}${searchForPage(params.toString(), pageHolding(index))}`;
}
