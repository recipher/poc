import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, type Country, countryName } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import { regionMessage, wrongRegion } from "./region-checks";

/**
 * An Operations team's Team kinds (ADR 0123), in the order the screens list
 * them. It's what the team works on, chosen when it's added and never
 * changed.
 */
export const teamKinds = [
  "payroll",
  "hr",
  "finance",
  "onboarding",
  "account",
] as const;
export type TeamKind = (typeof teamKinds)[number];

/** The Team kinds the form offers for a new team, and so takes. */
export const offeredTeamKinds = [
  "payroll",
  "finance",
  "onboarding",
] as const satisfies readonly TeamKind[];

/** Each Team kind as the screens say it. */
export const teamKindNames: Record<TeamKind, string> = {
  payroll: "Payroll",
  hr: "HR",
  finance: "Finance",
  onboarding: "Onboarding",
  account: "Account",
};

/** Whether `value` is a Team kind. */
export const isTeamKind = (value: unknown): value is TeamKind =>
  teamKinds.includes(value as TeamKind);

/** Whether a team of `kind` gives its members no access to anything. */
export const givesNoAccess = (kind: TeamKind) =>
  kind === "finance" || kind === "onboarding";

/**
 * An Operations team as the pages show one: one of our own teams, of one
 * Team kind, in one Country and, where it has one, one of its Regions. Its
 * name is unique across every team, ignoring case, Archived ones included.
 */
export interface OperationsTeam {
  id: string;
  name: string;
  kind: TeamKind;
  country: Country;
  /** Its Region within `country`, by code, or `null` for none. */
  region: string | null;
  archived: boolean;
}

/**
 * What a team of `kind` covers, by its Country or Region (ADR 0123), as the
 * screens say it: nothing but for an HR or Account team.
 */
export function coveredBy(kind: TeamKind) {
  if (kind === "hr") return "workers";
  if (kind === "account") return "accounts";
  return undefined;
}

/**
 * "Covers workers in Scotland": what an HR or Account team covers now, which
 * is nothing while it's Archived. `undefined` for any other team.
 */
export function coverageLine({
  kind,
  country,
  region,
  archived,
}: OperationsTeam) {
  const covered = coveredBy(kind);
  if (!covered) return undefined;
  return archived
    ? `Covers no ${covered} while it’s archived`
    : `Covers ${covered} in ${region ? regionName(region) : countryName(country)}`;
}

/** The most characters an Operations team's name holds, once trimmed. */
export const mostOperationsTeamNameCharacters = 100;

/**
 * What the Operations team form says is wrong with a field. The server's
 * schema says the same.
 */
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

/**
 * What's wrong with the form's input to edit one: `checkOperationsTeam`, but
 * for its Team kind, which Edit doesn't submit.
 */
export function checkOperationsTeamEdit(values: Record<string, string>) {
  const errors = checkOperationsTeam(values);
  delete errors.kind;
  return errors;
}

/**
 * Whether a Legal Entity may newly choose an Operations team: an open
 * Payroll team.
 */
export const mayOperateLegalEntities = ({
  kind,
  archived,
}: Pick<OperationsTeam, "kind" | "archived">) =>
  kind === "payroll" && !archived;

/**
 * Why a Legal Entity can't newly choose the Operations team it names: it's
 * Archived (`operationsTeamArchived`), it isn't a Payroll team
 * (`operationsTeamNotPayroll`), or there's no such team
 * (`operationsTeamUnavailable`).
 */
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
