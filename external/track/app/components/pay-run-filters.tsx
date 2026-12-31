import { Checkbox } from "@poc/ui/components/checkbox";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Label } from "@poc/ui/components/label";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId } from "react";
import { useLocation, useNavigate } from "react-router";

import type { Named, PayRunFilterOptions } from "../data/track.server";
import { type ListFilters, searchWith } from "../lib/pay-run-filters";
import type { PayRunsProgress } from "../lib/pay-run-progress";
import {
  type ProgressFilters,
  searchForAccountParty,
  searchWithinList,
} from "../lib/pay-run-views";
import { cycleKindLabels, payRunStatusLabels } from "../lib/pay-runs";

const all = "all";

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: Named[];
  onChange: (value: string | undefined) => void;
}) {
  return (
    <Select
      value={value ?? all}
      onValueChange={(picked) => onChange(picked === all ? undefined : picked)}
    >
      <SelectTrigger aria-label={label} size="sm" className="w-full min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={all}>{`${label}: All`}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const optionsOf = (labels: Record<string, string>): Named[] =>
  Object.entries(labels).map(([id, name]) => ({ id, name }));

/** Changes some of `filters` in the address, by `searchFor`, on page one. */
function useFilterChange(filters: ListFilters, searchFor: typeof searchWith) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (changed: ListFilters) =>
    navigate(
      { pathname, search: searchFor(search, { ...filters, ...changed }) },
      { preventScrollReset: true },
    );
}

function PayRunSearch({
  filters,
  change,
}: {
  filters: ListFilters;
  change: (changed: ListFilters) => void;
}) {
  return (
    <SearchInput
      label="Search pay runs"
      placeholder="Pay group or legal entity"
      value={filters.search ?? ""}
      onSearch={(query) => change({ search: query.trim() || undefined })}
    />
  );
}

/**
 * Keeps Progress to the Pay runs whose next Milestone involves the Account,
 * left out when there are none, unless ticked, so it can be unticked.
 */
function AccountPartyFilter({
  checked,
  count,
}: {
  checked: boolean;
  count: number;
}) {
  const id = useId();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  if (count === 0 && !checked) return null;
  return (
    <div className="flex items-center gap-2 text-sm md:col-span-full">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(narrowed) =>
          navigate(
            {
              pathname,
              search: searchForAccountParty(search, narrowed === true),
            },
            { preventScrollReset: true },
          )
        }
      />
      <Label htmlFor={id}>
        Account is a Party to the next Milestone ({count})
      </Label>
    </div>
  );
}

/** The List's search, Account and Payroll team filters, and its own. */
export function ProgressFilterBar({
  filters,
  accounts,
  operationsTeams,
  accountPartyCount,
}: {
  filters: ProgressFilters;
} & Pick<
  PayRunsProgress,
  "accounts" | "operationsTeams" | "accountPartyCount"
>) {
  const change = useFilterChange(filters, searchWith);
  return (
    <div className="grid max-w-5xl gap-2 md:grid-cols-3">
      <PayRunSearch filters={filters} change={change} />
      {accounts.length > 1 && (
        <FilterSelect
          label="Account"
          value={filters.accountId}
          options={accounts}
          onChange={(accountId) => change({ accountId })}
        />
      )}
      {operationsTeams.length > 1 && (
        <FilterSelect
          label="Payroll team"
          value={filters.operationsTeamId}
          options={operationsTeams}
          onChange={(operationsTeamId) => change({ operationsTeamId })}
        />
      )}
      <AccountPartyFilter
        checked={filters.accountIsParty ?? false}
        count={accountPartyCount}
      />
    </div>
  );
}

export function PayRunFilterBar({
  filters,
  options,
}: {
  filters: ListFilters;
  options: PayRunFilterOptions;
}) {
  const overdueId = useId();
  const change = useFilterChange(filters, searchWithinList);

  return (
    <div className="flex flex-col gap-2">
      <PayRunSearch filters={filters} change={change} />
      <div className="grid grid-cols-2 gap-2">
        {options.accounts.length > 1 && (
          <FilterSelect
            label="Account"
            value={filters.accountId}
            options={options.accounts}
            onChange={(accountId) => change({ accountId })}
          />
        )}
        <FilterSelect
          label="Legal entity"
          value={filters.legalEntityId}
          options={options.legalEntities}
          onChange={(legalEntityId) => change({ legalEntityId })}
        />
        <FilterSelect
          label="Payroll team"
          value={filters.operationsTeamId}
          options={options.operationsTeams}
          onChange={(operationsTeamId) => change({ operationsTeamId })}
        />
        <FilterSelect
          label="Payroll provider"
          value={filters.payrollProviderId}
          options={options.payrollProviders}
          onChange={(payrollProviderId) => change({ payrollProviderId })}
        />
        <FilterSelect
          label="Cycle"
          value={filters.cycleKind}
          options={optionsOf(cycleKindLabels)}
          onChange={(cycleKind) =>
            change({ cycleKind: cycleKind as ListFilters["cycleKind"] })
          }
        />
        <FilterSelect
          label="Status"
          value={filters.status}
          options={optionsOf(payRunStatusLabels)}
          onChange={(status) =>
            change({ status: status as ListFilters["status"] })
          }
        />
        <DatePicker
          name="from"
          aria-label="Pay date from"
          placeholder="Paid from"
          value={filters.payDateFrom ?? ""}
          max={filters.payDateTo}
          onValueChange={(day) => change({ payDateFrom: day || undefined })}
          className="h-8 min-w-0"
        />
        <DatePicker
          name="to"
          aria-label="Pay date to"
          placeholder="Paid to"
          value={filters.payDateTo ?? ""}
          min={filters.payDateFrom}
          onValueChange={(day) => change({ payDateTo: day || undefined })}
          className="h-8 min-w-0"
        />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Checkbox
          id={overdueId}
          checked={filters.overdue ?? false}
          onCheckedChange={(checked) =>
            change({ overdue: checked === true || undefined })
          }
        />
        <Label htmlFor={overdueId}>Overdue only</Label>
      </div>
    </div>
  );
}
