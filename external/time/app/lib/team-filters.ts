import {
  type Filter,
  type FilterValues,
  showArchived,
} from "@poc/ui/patterns/filters";

import { type ListSearch, unallocated, yourAccounts } from "./search";

/** What the filters in use are, by their names in the address. */
export const teamFilterValues = ({
  account,
  decide,
  missing,
  archived,
  hrTeam,
}: ListSearch): FilterValues => ({
  account: account || undefined,
  decide,
  missing,
  archived,
  hr: hrTeam,
});

/**
 * The Account filter, for whose Workers it lists. It's left out with nothing to
 * choose between, unless it's in use. Home links to "Your Accounts", which is
 * offered only then.
 */
function accountFilter(
  {
    accounts,
    unallocated: anyUnallocated,
  }: {
    accounts: readonly { id: string; name: string }[];
    unallocated: boolean;
  },
  inUse: string,
): Filter[] {
  const options = [
    ...(inUse === yourAccounts
      ? [{ value: yourAccounts, label: "Your Accounts" }]
      : []),
    ...accounts.map(({ id, name }) => ({ value: id, label: name })),
    ...(anyUnallocated || inUse === unallocated
      ? [{ value: unallocated, label: "Unallocated" }]
      : []),
  ];
  if (options.length < 2 && !inUse) return [];
  return [
    {
      kind: "select",
      name: "account",
      label: "Account",
      all: "All Accounts",
      options,
    },
  ];
}

/** What Team's Workers can be filtered by, saying how many each switch counts. */
export const workerFilters = (
  accounts: Parameters<typeof accountFilter>[0],
  inUse: string,
  { waiting, missingDays }: { waiting: number; missingDays: number },
): Filter[] => [
  ...accountFilter(accounts, inUse),
  {
    kind: "switch",
    name: "decide",
    label: `Only with something to decide (${waiting})`,
    chip: "Something to decide",
  },
  {
    kind: "switch",
    name: "missing",
    label: `Only with Missing days (${missingDays})`,
    chip: "Missing days",
  },
  showArchived,
];

/**
 * What Team's requests can be filtered by. `forHrTeam` is how many wait for an HR
 * team member as Home counts them, and `undefined` for anyone else.
 */
export const requestFilters = (
  accounts: Parameters<typeof accountFilter>[0],
  inUse: string,
  forHrTeam: number | undefined,
): Filter[] => [
  ...accountFilter(accounts, inUse),
  ...(forHrTeam === undefined
    ? []
    : [
        {
          kind: "switch" as const,
          name: "hr",
          label: `Only Unallocated Workers’, and those only the HR team can decide (${forHrTeam})`,
          chip: "For the HR team",
        },
      ]),
];
