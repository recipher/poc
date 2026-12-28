// The Counterparties the User exchanges files for, as one of their people:
// what everything they read and send as an outsider starts from.
import type { Asker } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type CounterpartyRef,
  type CounterpartyType,
  counterpartyTypes,
} from "../lib/transfers.ts";
import { nameCounterparties } from "./connected.server.ts";
import { isOnSide } from "./download-access.server.ts";

/** A Counterparty the User is one of the people of, by its name now. */
export interface OwnCounterparty extends CounterpartyRef {
  name: string;
  archived: boolean;
}

/**
 * The Counterparties the User may exchange files for, by name, Archived
 * ones included, since their people keep what they have (ADR 0111). An
 * Administrator has only those they're one of the people of. FGA's cached
 * lists only say what to ask: each is then asked live, as a change is, so
 * that someone who has left one loses everything at their next request.
 */
export async function listOwnCounterparties(
  db: Kysely<DB>,
  asker: Asker,
): Promise<OwnCounterparty[]> {
  const cache = listCache(db);
  const types = Object.keys(counterpartyTypes) as CounterpartyType[];
  const listed = await Promise.all(
    types.map(async (type) =>
      (await asker.listHeld(type, "can_exchange_files", cache)).map(
        (id): CounterpartyRef => ({ type, id }),
      ),
    ),
  );
  const asked = await Promise.all(
    listed.flat().map(async (counterparty) => ({
      counterparty,
      held: await isOnSide(
        asker,
        { teamId: null, counterparty },
        "counterparty",
        { mutation: true },
      ),
    })),
  );
  return nameCounterparties(
    db,
    asked.flatMap(({ counterparty, held }) => (held ? [counterparty] : [])),
  );
}
