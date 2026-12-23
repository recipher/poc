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
import { cycleKindLabels, payRunStatusLabels } from "../lib/pay-runs";

/** A dropdown's value for no filter. */
const all = "all";

/** One filter's dropdown: All, then `options`, each by its name. */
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

/** `labels` as a dropdown's options. */
const optionsOf = (labels: Record<string, string>): Named[] =>
  Object.entries(labels).map(([id, name]) => ({ id, name }));

/**
 * The Pay runs list's filters, each kept in the address as it's changed,
 * so a reload or a shared link shows the same list: a search of Pay group
 * and Legal Entity names, an Account (offered only to a User who sees
 * more than one), Legal Entity, Operations team, Payroll provider, Cycle
 * kind and Pay run status, Overdue only, and Pay dates from and to.
 */
export function PayRunFilterBar({
  filters,
  options,
}: {
  filters: ListFilters;
  options: PayRunFilterOptions;
}) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const overdueId = useId();
  const change = (changed: ListFilters) =>
    navigate(
      { pathname, search: searchWith(search, { ...filters, ...changed }) },
      { preventScrollReset: true },
    );

  return (
    <div className="flex flex-col gap-2">
      <SearchInput
        label="Search pay runs"
        placeholder="Pay group or legal entity"
        value={filters.search ?? ""}
        onSearch={(query) => change({ search: query.trim() || undefined })}
      />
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
          label="Operations team"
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
