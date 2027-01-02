import type { PayGroupSearch } from "../data/track.server";
import { parameters } from "./pay-run-filters";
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
    query: params.get(parameters.search) ?? "",
    archived: params.has("archived"),
    accountId: params.get(parameters.accountId) || undefined,
    legalEntityId: params.get(parameters.legalEntityId) || undefined,
  };
}

/** The list's filters by their parameters in the address. */
export const payGroupFilterValues = ({
  accountId,
  legalEntityId,
  archived,
}: PayGroupListSearch) => ({
  [parameters.accountId]: accountId,
  [parameters.legalEntityId]: legalEntityId,
  archived,
});

export function payRunInPayGroup(
  payRunId: string,
  payGroupId: string,
  index = 0,
) {
  const params = new URLSearchParams({
    [parameters.payGroupId]: payGroupId,
    view: "all",
  });
  return `/pay-runs/${payRunId}${searchForPage(params.toString(), pageHolding(index))}`;
}
