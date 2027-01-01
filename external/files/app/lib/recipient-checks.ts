import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

/** Someone with no Legal Entity is sent to, or asked, by a team. */
export const recipientFieldsOf = (legalEntityId: string | null | undefined) =>
  legalEntityId === null
    ? (["operations-team", "counterparty"] as const)
    : (["legal-entity", "counterparty"] as const);

export type RecipientField =
  "legal-entity" | "operations-team" | "counterparty";

/** What's missing of whom a form is for, and `who` says to choose them. */
export function recipientErrors(
  values: Record<string, string>,
  legalEntityId: string | null | undefined,
  who: string,
): FieldErrors<RecipientField> {
  if (legalEntityId !== null && !values["legal-entity"]) {
    return { "legal-entity": "Choose a Legal Entity" };
  }
  return {
    ...(legalEntityId === null &&
      !values["operations-team"] && {
        "operations-team": "Choose an Operations team",
      }),
    ...(!values.counterparty && { counterparty: who }),
  };
}
