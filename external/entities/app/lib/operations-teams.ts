import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, type Country } from "@poc/ui/lib/countries";

import { regionMessage, wrongRegion } from "./region-checks";

/**
 * An Operations team as the pages show one: one of our own teams that
 * operates Legal Entities, in one Country and, where it has one, one of its
 * Regions. Its name is unique across every team, ignoring case, Archived
 * ones included.
 */
export interface OperationsTeam {
  id: string;
  name: string;
  country: Country;
  /** Its Region within `country`, by code, or `null` for none. */
  region: string | null;
  archived: boolean;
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
  "country",
  "region",
] as const;
export type OperationsTeamField = (typeof operationsTeamFields)[number];

/**
 * What's wrong with the Operations team form's input, in the browser,
 * before it's sent: the same as the server's `operationsTeamInput` says,
 * which stays the authority.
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
  if (!countries.includes(values.country as never)) {
    errors.country = messages.country;
  }
  if (wrongRegion(values)) errors.region = messages.region;
  return errors;
}

/**
 * Why a Legal Entity can't newly choose the Operations team it names: it's
 * Archived (`operationsTeamArchived`), or there's no such team
 * (`operationsTeamUnavailable`).
 */
export type OperationsTeamRefusal =
  "operationsTeamArchived" | "operationsTeamUnavailable";

/**
 * Why a Legal Entity's newly chosen Operations team is refused, as its
 * form says it, on its `operationsTeamId` field.
 */
export const operationsTeamRefusals = {
  operationsTeamArchived: "That operations team is archived now",
  operationsTeamUnavailable: "That operations team is no longer available",
} as const satisfies Record<OperationsTeamRefusal, string>;

/** "1 legal entity", "3 legal entities": how many a team operates. */
export function legalEntityCount(count: number) {
  return count === 1 ? "1 legal entity" : `${count} legal entities`;
}
