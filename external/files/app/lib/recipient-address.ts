// Whom the forms that send and ask are to, as they're chosen, and in the
// address of one that starts with them filled in.
import type { Recipient } from "./sending.ts";
import type { CounterpartyRef } from "./transfers.ts";

/**
 * The search parameters for the Legal Entity chosen, and what it holds for
 * someone who has none, then the Operations team instead of it, and the
 * Counterparty, as `worker:01KT…`.
 */
export const legalEntityParam = "legal-entity";
export const noLegalEntity = "none";
export const teamParam = "team";
export const counterpartyParam = "who";

/** A Counterparty as `counterpartyParam` has it. */
export const counterpartyKey = ({ type, id }: CounterpartyRef) =>
  `${type}:${id}`;

/** The address of the form at `path`, with `recipient` filled in. */
export const withRecipient = (
  path: string,
  { legalEntityId, operationsTeamId, counterparty }: Recipient,
) =>
  `${path}?${new URLSearchParams({
    [legalEntityParam]: legalEntityId ?? noLegalEntity,
    ...(operationsTeamId && { [teamParam]: operationsTeamId }),
    [counterpartyParam]: counterpartyKey(counterparty),
  })}`;

/** Whom a form is to, once everything that says so has been chosen. */
export function recipientOf({
  counterparty,
  legalEntityId,
  operationsTeamId,
}: {
  counterparty?: CounterpartyRef;
  legalEntityId?: string | null;
  operationsTeamId?: string;
}): Recipient | undefined {
  if (!counterparty) return undefined;
  const { type, id } = counterparty;
  if (legalEntityId) return { legalEntityId, counterparty: { type, id } };
  return legalEntityId === null && operationsTeamId
    ? { operationsTeamId, counterparty: { type, id } }
    : undefined;
}
