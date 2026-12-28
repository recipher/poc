// Sending to us as a Counterparty: what its people may send about, and every
// rule on it, asked before a file is uploaded and again on Send.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { SendRefusal, ToUs } from "../lib/sending.ts";
import {
  type ConnectionProblem,
  connectionProblem,
  legalEntitiesOf,
  type OwnLegalEntity,
} from "./connected.server.ts";
import { isOnSide } from "./download-access.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import type { Sender } from "./recipient.server.ts";

/** What one of the User's Counterparties may send us now. */
export interface ToUsChoice {
  counterparty: OwnCounterparty;
  /**
   * The Legal Entities it may be about, by name. With none, and no
   * `refusal`, it's about none, and waits for an Administrator to give it to
   * an Operations team.
   */
  legalEntities: OwnLegalEntity[];
  /** Why nothing new can be sent for it, if nothing can. */
  refusal: SendRefusal | null;
}

/** Each connection problem, as its own people are told of it. */
const refusals: Record<ConnectionProblem, SendRefusal> = {
  counterpartyArchived: "senderArchived",
  legalEntityArchived: "legalEntityArchived",
  notConnected: "senderNotConnected",
  hasLegalEntity: "legalEntityNeeded",
};

/** What each of `own`, the User's Counterparties, may send us now. */
export function listToUsChoices(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
): Promise<ToUsChoice[]> {
  return Promise.all(
    own.map(async (counterparty) => {
      const legalEntities = counterparty.archived
        ? []
        : await legalEntitiesOf(db, counterparty);
      return {
        counterparty,
        legalEntities,
        refusal:
          legalEntities.length > 0
            ? null
            : await nothingToSendAbout(db, counterparty),
      };
    }),
  );
}

/**
 * Why a Counterparty with no Legal Entity to choose can't send at all, or
 * `null` when it's Connected to none, and so may.
 */
async function nothingToSendAbout(
  db: Kysely<DB>,
  counterparty: OwnCounterparty,
): Promise<SendRefusal | null> {
  if (counterparty.archived) return "senderArchived";
  const problem = await connectionProblem(db, {}, counterparty);
  if (problem === undefined) return null;
  // The one it has can't be chosen, so it's Archived.
  return problem === "hasLegalEntity"
    ? "legalEntityArchived"
    : refusals[problem];
}

/** Why the User can't send us `asked` now, or `undefined` if they can. */
export async function toUsRefusal(
  { db, asker }: Sender,
  { from, legalEntityId }: ToUs,
): Promise<SendRefusal | undefined> {
  const onSide = await isOnSide(
    asker,
    { teamId: null, counterparty: from },
    "counterparty",
    { mutation: true },
  );
  if (!onSide) return "notOnSide";
  const problem = await connectionProblem(
    db,
    { legalEntityId: legalEntityId ?? undefined },
    from,
  );
  return problem && refusals[problem];
}
