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

/** The list's filters by their parameters in the address. */
export const payGroupFilterValues = ({
  accountId,
  legalEntityId,
  archived,
}: PayGroupListSearch) => ({
  account: accountId,
  "legal-entity": legalEntityId,
  archived,
});

export function payRunInPayGroup(
  payRunId: string,
  payGroupId: string,
  index = 0,
) {
  const params = new URLSearchParams({ "pay-group": payGroupId, view: "all" });
  return `/pay-runs/${payRunId}${searchForPage(params.toString(), pageHolding(index))}`;
}
