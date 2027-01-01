import type { FilterValues } from "@poc/ui/patterns/filters";

import {
  type CycleKind,
  cycleKindLabels,
  type PayRunStatus,
  payRunStatuses,
} from "./pay-runs.ts";

export interface PayRunFilters {
  search?: string;
  accountId?: string;
  legalEntityId?: string;
  payGroupId?: string;
  operationsTeamId?: string;
  payrollProviderId?: string;
  cycleKind?: CycleKind;
  status?: PayRunStatus;
  overdue?: boolean;
  payDateFrom?: string;
  payDateTo?: string;
}

/** Each filter's name in the address, for the list of Pay groups too. */
export const parameters = {
  search: "q",
  accountId: "account",
  legalEntityId: "legal-entity",
  payGroupId: "pay-group",
  operationsTeamId: "operations-team",
  payrollProviderId: "payroll-provider",
  cycleKind: "cycle",
  status: "status",
  overdue: "overdue",
  payDateFrom: "from",
  payDateTo: "to",
} as const satisfies Partial<Record<keyof PayRunFilters, string>>;

/**
 * Whether the filter `parameter`, only on or off, is on: `?overdue=yes`, as
 * Home links it, or `?overdue`, as the shared filters write it.
 */
export const isOn = (params: URLSearchParams, parameter: string) =>
  ["", "yes"].includes(params.get(parameter) ?? "no");

export type ListFilters = Pick<PayRunFilters, keyof typeof parameters>;

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const isIn = <T extends string>(
  labels: Record<T, string>,
  value: string | undefined,
) =>
  value !== undefined && Object.hasOwn(labels, value)
    ? (value as T)
    : undefined;

export function filtersOf(search: string): ListFilters {
  const params = new URLSearchParams(search);
  const value = (key: keyof ListFilters) =>
    params.get(parameters[key])?.trim() || undefined;
  const day = (key: "payDateFrom" | "payDateTo") => {
    const given = value(key);
    return given && isDay(given) ? given : undefined;
  };
  const filters: ListFilters = {
    search: value("search"),
    accountId: value("accountId"),
    legalEntityId: value("legalEntityId"),
    payGroupId: value("payGroupId"),
    operationsTeamId: value("operationsTeamId"),
    payrollProviderId: value("payrollProviderId"),
    cycleKind: isIn(cycleKindLabels, value("cycleKind")),
    status: payRunStatuses.find((each) => each === value("status")),
    overdue: isOn(params, parameters.overdue) || undefined,
    payDateFrom: day("payDateFrom"),
    payDateTo: day("payDateTo"),
  };
  return Object.fromEntries(
    Object.entries(filters).filter(([, each]) => each !== undefined),
  );
}

/**
 * Whether `filters` narrow the list beyond the Pay group it keeps to, if
 * any: `?pay-group=` scopes the list, as a Pay group's page opens it, and
 * clearing the filters keeps it.
 */
export const isFiltered = (filters: ListFilters) =>
  Object.keys(filters).some((key) => key !== "payGroupId");

/** `filters` by their parameters in the address, as the shared filters take them. */
export const filterValuesOf = (filters: ListFilters): FilterValues =>
  Object.fromEntries(
    Object.entries(filters)
      .filter(([key]) => key in parameters)
      .map(([key, value]) => [parameters[key as keyof ListFilters], value]),
  );
