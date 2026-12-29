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

/**
 * Whom a Legal Entity belongs to: Internal, or the Account by name, linked
 * to its Legal Entities tab in the Account App through the Shell, for a
 * User who may open it there: not a Payroll provider's member (ADR 0110).
 */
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

/**
 * A Payroll provider, by name, "(archived)" when it's Archived, linked,
 * for an Administrator, to its page in the Payroll Providers section,
 * which keeps none of the current section's search.
 */
export function PayrollProvider({
  payrollProvider,
  linked,
}: {
  payrollProvider: PayrollProviderListing;
  linked: boolean;
}) {
  const name = payrollProvider.archived
    ? `${payrollProvider.name} (archived)`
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

/**
 * The Operations team that operates a Legal Entity, by name, linked, for
 * an Administrator, to its page in Operations Teams, or None for one from before
 * Operations teams.
 */
export function OperationsTeam({
  operationsTeam,
  linked,
}: {
  operationsTeam: OperationsTeamListing | null;
  linked: boolean;
}) {
  if (!operationsTeam) return "None";
  return (
    <OptionalLink
      to={`${operationsTeamsPath}/${operationsTeam.id}`}
      linked={linked}
    >
      {operationsTeam.name}
    </OptionalLink>
  );
}
