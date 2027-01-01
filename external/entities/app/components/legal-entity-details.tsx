import { ShellLink } from "@poc/frame/react-router";

import type {
  AccountListing,
  OperationsTeamListing,
} from "../data/legal-entities.server";
import type { PayrollProviderListing } from "../data/payroll-provider-use.server";
import { operationsTeamsPath } from "../lib/operations-team-search";
import { accountLegalEntitiesPage } from "../lib/pages";
import { payrollProvidersPath } from "../lib/payroll-provider-search";
import { OptionalLink } from "./optional-link";

export function BelongsTo({
  belongsTo,
  linked,
}: {
  belongsTo: AccountListing | null;
  linked: boolean;
}) {
  if (!belongsTo) return "Internal";
  if (!linked) return belongsTo.name;
  return (
    <ShellLink
      {...accountLegalEntitiesPage(belongsTo.id)}
      className="underline"
    >
      {belongsTo.name}
    </ShellLink>
  );
}

export function PayrollProvider({
  payrollProvider,
  linked,
}: {
  payrollProvider: PayrollProviderListing;
  linked: boolean;
}) {
  const name = payrollProvider.archived
    ? `${payrollProvider.name} (Archived)`
    : payrollProvider.name;
  return (
    <OptionalLink
      to={`${payrollProvidersPath}/${payrollProvider.id}`}
      linked={linked}
    >
      {name}
    </OptionalLink>
  );
}

export function OperationsTeam({
  operationsTeam,
  linked,
}: {
  operationsTeam: OperationsTeamListing | null;
  linked: boolean;
}) {
  if (!operationsTeam) return "None yet";
  return (
    <OptionalLink
      to={`${operationsTeamsPath}/${operationsTeam.id}`}
      linked={linked}
    >
      {operationsTeam.name}
    </OptionalLink>
  );
}
