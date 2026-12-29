import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, type Country, countryName } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import { regionMessage, wrongRegion } from "./region-checks";

/** In the order the screens list them (ADR 0123). */
export const teamKinds = [
  "payroll",
  "hr",
  "finance",
  "onboarding",
  "account",
] as const;
export type TeamKind = (typeof teamKinds)[number];

/** The only Team kinds the server takes from the form. */
export const offeredTeamKinds = [
  "payroll",
  "finance",
  "onboarding",
  "account",
] as const satisfies readonly TeamKind[];

export const teamKindNames: Record<TeamKind, string> = {
  payroll: "Payroll",
  hr: "HR",
  finance: "Finance",
  onboarding: "Onboarding",
  account: "Account",
};

export const isTeamKind = (value: unknown): value is TeamKind =>
  teamKinds.includes(value as TeamKind);

/**
 * What a Team kind's members work on (ADR 0123): Legal Entities, chosen by
 * hand, or every record in the team's Country or Region, by the word copy
 * uses. Nothing for a kind that gives no access.
 */
const worksOn: Record<
  TeamKind,
  { legalEntities?: true; covers?: "workers" | "accounts" }
> = {
  payroll: { legalEntities: true },
  hr: { covers: "workers" },
  finance: {},
  onboarding: {},
  account: { covers: "accounts" },
};

export const operatesLegalEntities = (kind: TeamKind) =>
  worksOn[kind].legalEntities === true;

export const coveredNoun = (kind: TeamKind) => worksOn[kind].covers;

export const givesNoAccess = (kind: TeamKind) =>
  !operatesLegalEntities(kind) && !coveredNoun(kind);

export interface OperationsTeam {
  id: string;
  name: string;
  kind: TeamKind;
  country: Country;
  region: string | null;
  archived: boolean;
}

export function coverageLine({
  kind,
  country,
  region,
  archived,
}: OperationsTeam) {
  const covered = coveredNoun(kind);
  if (!covered) return undefined;
  return archived
    ? `Covers no ${covered} while it’s archived`
    : `Covers ${covered} in ${region ? regionName(region) : countryName(country)}`;
}

export const mostOperationsTeamNameCharacters = 100;

export const operationsTeamMessages = {
  name: "Enter a name",
  shorterName: `Keep the name to ${mostOperationsTeamNameCharacters} characters or fewer`,
  kind: "Choose a team kind",
  fixedKind: "A team’s kind never changes",
  country: "Choose a country",
  region: regionMessage,
} as const;

/** Why an Operations team's name is refused: `holder` already has it. */
export function operationsTeamNameTaken(holder: {
  name: string;
  archived: boolean;
}) {
  return `There’s already an operations team called ${holder.name}${holder.archived ? " (archived)" : ""}`;
}

/**
 * The fields the Operations team form submits, in its order. Its name is
 * `operationsTeamName`, which the toasts name it by.
 */
export const operationsTeamFields = [
  "operationsTeamName",
  "kind",
  "country",
  "region",
] as const;
export type OperationsTeamField = (typeof operationsTeamFields)[number];

/**
 * What's wrong with the form's input to add an Operations team, in the
 * browser, before it's sent: the same as the server's `operationsTeamInput`
 * says, which stays the authority.
 */
export function checkOperationsTeam(
  values: Record<string, string>,
): FieldErrors<OperationsTeamField> {
  const errors: FieldErrors<OperationsTeamField> = {};
  const messages = operationsTeamMessages;
  const name = values.operationsTeamName?.trim() ?? "";
  if (!name) errors.operationsTeamName = messages.name;
  else if (name.length > mostOperationsTeamNameCharacters) {
    errors.operationsTeamName = messages.shorterName;
  }
  if (!offeredTeamKinds.includes(values.kind as never)) {
    errors.kind = messages.kind;
  }
  if (!countries.includes(values.country as never)) {
    errors.country = messages.country;
  }
  if (wrongRegion(values)) errors.region = messages.region;
  return errors;
}

export function checkOperationsTeamEdit(values: Record<string, string>) {
  const errors = checkOperationsTeam(values);
  delete errors.kind;
  return errors;
}

export const mayOperateLegalEntities = ({
  kind,
  archived,
}: Pick<OperationsTeam, "kind" | "archived">) =>
  operatesLegalEntities(kind) && !archived;

export type OperationsTeamRefusal =
  | "operationsTeamArchived"
  | "operationsTeamNotPayroll"
  | "operationsTeamUnavailable";

/**
 * Why a Legal Entity's newly chosen Operations team is refused, as its
 * form says it, on its `operationsTeamId` field.
 */
export const operationsTeamRefusals = {
  operationsTeamArchived: "That operations team is archived now",
  operationsTeamNotPayroll: "That operations team isn’t a payroll team",
  operationsTeamUnavailable: "That operations team is no longer available",
} as const satisfies Record<OperationsTeamRefusal, string>;

/** "1 legal entity", "3 legal entities": how many a team operates. */
export function legalEntityCount(count: number) {
  return count === 1 ? "1 legal entity" : `${count} legal entities`;
}
