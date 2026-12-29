import type { Recipient } from "./sending.ts";
import type { CounterpartyRef } from "./transfers.ts";

export const legalEntityParam = "legal-entity";
export const noLegalEntity = "none";
export const teamParam = "team";
export const counterpartyParam = "who";

export const counterpartyKey = ({ type, id }: CounterpartyRef) =>
  `${type}:${id}`;

export const withRecipient = (
  path: string,
  { legalEntityId, operationsTeamId, counterparty }: Recipient,
) =>
  `${path}?${new URLSearchParams({
    [legalEntityParam]: legalEntityId ?? noLegalEntity,
    ...(operationsTeamId && { [teamParam]: operationsTeamId }),
    [counterpartyParam]: counterpartyKey(counterparty),
  })}`;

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
