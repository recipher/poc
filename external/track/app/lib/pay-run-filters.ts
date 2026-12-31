import {
  type CycleKind,
  cycleKindLabels,
  type PayRunStatus,
  payRunStatusLabels,
} from "./pay-runs.ts";
import { firstPage } from "./list-page.ts";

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

const parameters = {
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

/** What the address gives a filter that's only on or off, while on. */
export const switchedOn = "yes";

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
    status: isIn(payRunStatusLabels, value("status")),
    overdue: params.get(parameters.overdue) === switchedOn || undefined,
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

export function searchWith(search: string, filters: ListFilters) {
  const params = firstPage(new URLSearchParams(search));
  for (const parameter of Object.values(parameters)) params.delete(parameter);
  for (const [key, parameter] of Object.entries(parameters)) {
    const value = filters[key as keyof ListFilters];
    if (value === undefined || value === false || value === "") continue;
    params.set(parameter, value === true ? switchedOn : value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}
