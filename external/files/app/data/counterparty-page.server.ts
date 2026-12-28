// One Counterparty, as our staff see it: who there can open files, whom a
// new Transfer or File request to it would be as, and everything exchanged.
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Recipient } from "../lib/sending.ts";
import type { CounterpartyRef } from "../lib/transfers.ts";
import {
  counterparties,
  type Counterparty,
  legalEntitiesOf,
} from "./connected.server.ts";
import { type EntryPage, pageOfEntries, seenTeams } from "./entries.server.ts";
import { type Opener, whoCanOpen } from "./openers.server.ts";
import {
  listLegalEntities,
  listOperationsTeams,
  listWithoutLegalEntity,
} from "./send-choices.server.ts";

/** One way to start something new with it: about what, or as which team. */
export interface NewWith {
  name: string;
  recipient: Recipient;
}

export interface CounterpartyPage {
  counterparty: Counterparty & { archived: boolean };
  /** Everyone who can open its files now, by email. */
  openers: Opener[];
  /** What the User may send it, or ask it for, something about. */
  newWith: NewWith[];
  /** Every Transfer and File request with it, newest first. */
  exchanged: EntryPage;
}

/**
 * The Counterparty `ref`, or `undefined` unless the User may see something
 * exchanged with it: its people are nobody else's to know.
 */
export async function readCounterparty(
  { db, asker, lister }: { db: Kysely<DB>; asker: Asker; lister: UserLister },
  { type, id }: CounterpartyRef,
  page: number,
): Promise<CounterpartyPage | undefined> {
  const exchanged = await pageOfEntries(
    db,
    await seenTeams(db, asker),
    (eb) =>
      eb.and([
        eb("counterpartyType", "=", type),
        eb("counterpartyId", "=", id),
      ]),
    { page },
  );
  if (exchanged.found === 0) return undefined;
  const copy = await db
    .selectFrom(counterparties(db).as("party"))
    .selectAll()
    .where("type", "=", type)
    .where("id", "=", id)
    .executeTakeFirst();
  // Its Copy may not have arrived yet.
  const counterparty = copy ?? {
    type,
    id,
    name: id,
    email: null,
    account: null,
    country: "",
    archived: false,
  };
  return {
    counterparty,
    openers: await whoCanOpen(db, lister, { type, id }),
    newWith: counterparty.archived
      ? []
      : await newWithOf(db, asker, { type, id }),
    exchanged,
  };
}

/**
 * The Legal Entities `counterparty` is Connected to that one of the User's
 * teams operates, or, for one with none, their teams.
 */
async function newWithOf(
  db: Kysely<DB>,
  asker: Asker,
  counterparty: CounterpartyRef,
): Promise<NewWith[]> {
  const mine = await listLegalEntities(db, asker);
  const connected = await legalEntitiesOf(db, counterparty);
  const about = connected.filter((each) =>
    mine.some(({ id }) => id === each.id),
  );
  if (about.length > 0) {
    return about.map(({ id, name }) => ({
      name,
      recipient: { legalEntityId: id, counterparty },
    }));
  }
  const without = await listWithoutLegalEntity(db, asker);
  return without.some(
    ({ type, id }) => type === counterparty.type && id === counterparty.id,
  )
    ? (await listOperationsTeams(db, asker)).map(({ id, name }) => ({
        name,
        recipient: { operationsTeamId: id, counterparty },
      }))
    : [];
}
