import { DateRange } from "@poc/ui/components/date-range";
import { formatDate, formatDateRange } from "@poc/ui/lib/date";
import { payRunStatusStates } from "@poc/ui/patterns/pay-run-status-badge";
import type { Filter, FilterValues } from "@poc/ui/patterns/filters";
import { useAddressFilters } from "@poc/ui/react-router";

import type { Named, PayRunFilterOptions } from "../data/track.server";
import { type ListFilters, parameters } from "../lib/pay-run-filters";
import type { PayRunsProgress } from "../lib/pay-run-progress";
import {
  accountPartyParameter,
  type ProgressFilters,
  withAnyFilter,
} from "../lib/pay-run-views";
import { withoutTabPages } from "../lib/list-page";
import { cycleKindLabels, payRunStatuses } from "../lib/pay-runs";

/** The address's search and filters, each change staying on the view shown. */
export function usePayRunFilters() {
  const address = useAddressFilters();
  // As the server writes it too: `?overdue`, not `?overdue=`.
  const search = withoutTabPages(address.search);
  return {
    search,
    change: (changed: FilterValues) =>
      address.change({ ...changed, ...withAnyFilter(search) }),
  };
}

const named = (options: readonly Named[]) =>
  options.map(({ id, name }) => ({ value: id, label: name }));

const labelled = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/**
 * The Account filter, for a User with more than one to choose from, or while
 * it's in use, as a link from another App may have it.
 */
export const accountFilters = (
  accounts: readonly Named[],
  inUse: string | undefined,
): Filter[] =>
  accounts.length > 1 || inUse
    ? [
        {
          kind: "select",
          name: parameters.accountId,
          label: "Account",
          all: "All Accounts",
          options: named(accounts),
        },
      ]
    : [];

export const legalEntityFilter = (legalEntities: readonly Named[]): Filter => ({
  kind: "select",
  name: parameters.legalEntityId,
  label: "Legal Entity",
  all: "All Legal Entities",
  options: named(legalEntities),
});

const payrollTeamFilter = (operationsTeams: readonly Named[]): Filter => ({
  kind: "select",
  name: parameters.operationsTeamId,
  label: "Payroll team",
  all: "All Payroll teams",
  options: named(operationsTeams),
});

function payDateChip({ payDateFrom: from, payDateTo: to }: ListFilters) {
  if (from && to) {
    // The range names its year only where its ends are in different ones.
    const year =
      from.slice(0, 4) === to.slice(0, 4) ? ` ${to.slice(0, 4)}` : "";
    return `Pay date ${formatDateRange(from, to)}${year}`;
  }
  if (from) return `Pay date from ${formatDate(from)}`;
  return to && `Pay date to ${formatDate(to)}`;
}

const payDateFilter = (
  filters: ListFilters,
  change: (changed: FilterValues) => void,
): Filter => ({
  kind: "other",
  names: [parameters.payDateFrom, parameters.payDateTo],
  label: "Pay date",
  chip: payDateChip(filters),
  control: (
    <DateRange
      size="sm"
      first={{
        name: parameters.payDateFrom,
        label: "Pay date from",
        placeholder: "From",
      }}
      last={{
        name: parameters.payDateTo,
        label: "Pay date to",
        placeholder: "To",
      }}
      value={{
        first: filters.payDateFrom ?? "",
        last: filters.payDateTo ?? "",
      }}
      onValueChange={({ first, last }) =>
        change({
          [parameters.payDateFrom]: first || undefined,
          [parameters.payDateTo]: last || undefined,
        })
      }
    />
  ),
});

/** The filters the List offers, `filters` those in use. */
export const listFilters = (
  options: PayRunFilterOptions,
  filters: ListFilters,
  change: (changed: FilterValues) => void,
): Filter[] => [
  ...accountFilters(options.accounts, filters.accountId),
  legalEntityFilter(options.legalEntities),
  payrollTeamFilter(options.operationsTeams),
  {
    kind: "select",
    name: parameters.payrollProviderId,
    label: "Payroll provider",
    all: "All Payroll providers",
    options: named(options.payrollProviders),
  },
  {
    kind: "select",
    name: parameters.cycleKind,
    label: "Cycle",
    all: "All Cycles",
    options: labelled(cycleKindLabels),
  },
  {
    kind: "select",
    name: parameters.status,
    label: "Status",
    all: "All statuses",
    options: payRunStatuses.map((status) => ({
      value: status,
      label: payRunStatusStates[status]?.label ?? status,
    })),
  },
  payDateFilter(filters, change),
  { kind: "switch", name: parameters.overdue, label: "Overdue" },
];

/**
 * The filters Progress offers: of the List's, those with a choice to make, and
 * its own, which keeps it to the Pay runs whose next Milestone involves the
 * Account. That's always there, so the panel is never empty and its button
 * doesn't come and go with the count.
 */
export const progressFilters = (
  {
    accounts,
    operationsTeams,
    accountPartyCount,
  }: Pick<
    PayRunsProgress,
    "accounts" | "operationsTeams" | "accountPartyCount"
  >,
  filters: ProgressFilters,
): Filter[] => [
  ...accountFilters(accounts, filters.accountId),
  ...(operationsTeams.length > 1 || filters.operationsTeamId
    ? [payrollTeamFilter(operationsTeams)]
    : []),
  {
    kind: "switch",
    name: accountPartyParameter,
    label: `Account is a Party to the next Milestone (${accountPartyCount})`,
    chip: "Account is a Party next",
  },
];
