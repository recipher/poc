import type { PayGroupSearch } from "../data/track.server";
import { pageHolding, searchForPage } from "./list-page";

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

export function payFrequencyName(frequency: string | null) {
  if (frequency === null) return "Not known";
  return payFrequencyNames[frequency] ?? frequency;
}

export type PayGroupListSearch = Required<
  Pick<PayGroupSearch, "query" | "archived">
> &
  Pick<PayGroupSearch, "accountId" | "legalEntityId">;

export function payGroupSearchOf(search: string): PayGroupListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    accountId: params.get("account") || undefined,
    legalEntityId: params.get("legal-entity") || undefined,
  };
}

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

export function payRunInPayGroup(
  payRunId: string,
  payGroupId: string,
  index = 0,
) {
  const params = new URLSearchParams({ "pay-group": payGroupId, view: "all" });
  return `/pay-runs/${payRunId}${searchForPage(params.toString(), pageHolding(index))}`;
}
