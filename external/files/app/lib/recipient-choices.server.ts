import type { RecipientChoices } from "../components/recipient-fields";
import type { FilesData } from "../data/files.server";
import {
  counterpartyKey,
  counterpartyParam,
  legalEntityParam,
  noLegalEntity,
  teamParam,
} from "./recipient-address";

/**
 * What the User may send or ask about and as, and, once `search` says which
 * Legal Entity, or none, whom that leaves. A Counterparty and team it names
 * are chosen already, if they're among them.
 */
export async function recipientChoices(
  files: FilesData,
  search: URLSearchParams,
): Promise<RecipientChoices> {
  const operationsTeams = await files.listOperationsTeams();
  const legalEntities = await files.listLegalEntities();
  const asked = search.get(legalEntityParam);
  const legalEntityId =
    asked === noLegalEntity
      ? null
      : legalEntities.find(({ id }) => id === asked)?.id;
  if (legalEntityId === undefined) return { operationsTeams, legalEntities };
  const counterparties =
    legalEntityId === null
      ? await files.listWithoutLegalEntity()
      : await files.listCounterparties(legalEntityId);
  return {
    operationsTeams,
    legalEntities,
    legalEntityId,
    counterparties,
    filledIn: {
      operationsTeamId: operationsTeams.find(
        ({ id }) => id === search.get(teamParam),
      )?.id,
      counterparty: counterparties.find(
        (each) => counterpartyKey(each) === search.get(counterpartyParam),
      ),
    },
  };
}
