// Who can open a Transfer now, kept with it at the moments an investigation
// asks about, since access follows who someone is now (ADR 0115).
import { toEmailKey } from "@poc/events";
import type { UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CounterpartyRef, TransferSide } from "../lib/transfers.ts";

/** Someone who can open a Transfer, and as which side. */
export interface Opener {
  side: TransferSide;
  email: string;
  /** Null when Files has never been told it. */
  name: string | null;
}

/**
 * Everyone who can open a Transfer between the Operations team `teamId` and
 * `counterparty` now. FGA knows them by email: a name is that of someone who
 * has used Files, or of a Worker. Throws `FgaUnavailable` when FGA doesn't
 * answer, never a list that's short.
 */
export async function listOpeners(
  db: Kysely<DB>,
  users: UserLister,
  {
    teamId,
    counterparty,
  }: { teamId: string | null; counterparty: CounterpartyRef },
): Promise<Opener[]> {
  const on = async (side: TransferSide, object: string) =>
    (await users.usersOf(object, "can_exchange_files")).map((email) => ({
      side,
      email: toEmailKey(email),
    }));
  const openers = (
    await Promise.all([
      teamId ? on("operations_team", `operations_team:${teamId}`) : [],
      on("counterparty", `${counterparty.type}:${counterparty.id}`),
    ])
  ).flat();
  if (openers.length === 0) return [];
  const emails = openers.map(({ email }) => email);
  const [workers, people] = await Promise.all([
    db
      .selectFrom("workerCopies")
      .select((eb) => [eb.fn<string>("lower", ["email"]).as("email"), "name"])
      .where((eb) => eb(eb.fn<string>("lower", ["email"]), "in", emails))
      .execute(),
    db
      .selectFrom("people")
      .select(["email", "name"])
      .where("email", "in", emails)
      .execute(),
  ]);
  const names = new Map(
    [...workers, ...people].map(({ email, name }) => [email, name]),
  );
  return openers.map((opener) => ({
    ...opener,
    name: names.get(opener.email) ?? null,
  }));
}
