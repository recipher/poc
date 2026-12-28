// Who can open a Counterparty's files: whoever holds `can_exchange_files` on
// it now, as FGA says (ADR 0111). Files' Copies and people only name them.
import { toEmailKey } from "@poc/events";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type {
  CounterpartyRef,
  TransferDirection,
  TransferSide,
} from "../lib/transfers.ts";
import { isOnSide } from "./download-access.server.ts";
import { teamNow } from "./team-now.server.ts";

/** Someone who can open a Counterparty's files. */
export interface Opener {
  /** `null` until they use Files, unless they're a Worker (ADR 0117). */
  name: string | null;
  email: string;
  /** What they are to the Counterparty, in words. */
  role: string;
}

/**
 * The names Files has for `emails`, by `toEmailKey`: a Worker's, or, before
 * that, what someone who has used Files calls themselves.
 */
async function namesOf(
  db: Kysely<DB>,
  emails: readonly string[],
): Promise<Map<string, string>> {
  const keys = emails.map(toEmailKey);
  const workers = await db
    .selectFrom("workerCopies")
    .select((eb) => [eb.fn<string>("lower", ["email"]).as("email"), "name"])
    .where((eb) => eb(eb.fn<string>("lower", ["email"]), "in", keys))
    .execute();
  const people = await db
    .selectFrom("people")
    .select(["email", "name"])
    .where("email", "in", keys)
    .execute();
  return new Map(
    [...workers, ...people].map(({ email, name }) => [email, name]),
  );
}

/** Everyone who can open `counterparty`'s files, by email. */
export async function whoCanOpen(
  db: Kysely<DB>,
  lister: UserLister,
  { type, id }: CounterpartyRef,
): Promise<Opener[]> {
  const emails = await lister.usersOf(`${type}:${id}`, "can_exchange_files");
  if (emails.length === 0) return [];
  const names = await namesOf(db, emails);
  const owner =
    type === "account"
      ? await db
          .selectFrom("accountCopies")
          .select("ownerEmail")
          .where("id", "=", id)
          .executeTakeFirst()
      : undefined;
  const roleOf = (email: string) => {
    if (type === "worker") return "Worker";
    if (type === "payroll_provider") return "Member";
    return email === owner?.ownerEmail ? "Owner" : "Payroll manager";
  };
  return emails.sort().map((email) => ({
    name: names.get(toEmailKey(email)) ?? null,
    email,
    role: roleOf(email),
  }));
}

/** A Transfer's two sides, and which of them sent it. */
export interface TransferSides {
  direction: TransferDirection;
  /** The Operations team that sees it now, or `null` when it has none. */
  teamId: string | null;
  counterparty: CounterpartyRef;
}

/** The two sides of the Transfer `id`, or `undefined` when there's none. */
export async function sidesOf(
  db: Kysely<DB>,
  id: string,
): Promise<TransferSides | undefined> {
  const row = await db
    .selectFrom("transfers")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "transfers.legalEntityId",
    )
    .select([
      "direction",
      "counterpartyType",
      "counterpartyId",
      teamNow("transfers").as("teamId"),
    ])
    .where("transfers.id", "=", id)
    .executeTakeFirst();
  return (
    row && {
      direction: row.direction,
      teamId: row.teamId,
      counterparty: { type: row.counterpartyType, id: row.counterpartyId },
    }
  );
}

/**
 * The two sides of the Transfer `id`, if `side` is the one it's to and
 * `asker`'s User is on it now, asked as a change is.
 */
export async function sidesAsReceiver(
  db: Kysely<DB>,
  asker: Asker,
  id: string,
  side: TransferSide,
): Promise<TransferSides | undefined> {
  const sides = await sidesOf(db, id);
  return sides &&
    receivingSide(sides.direction) === side &&
    (await isOnSide(asker, sides, side, { mutation: true }))
    ? sides
    : undefined;
}

/** Someone who can open a Transfer, and as which side. */
export interface TransferOpener {
  side: TransferSide;
  email: string;
  name: string | null;
}

/**
 * Everyone who can open a Transfer between the Operations team `teamId` and
 * `counterparty` now, kept with it at the moments an investigation asks about
 * (ADR 0115). Throws `FgaUnavailable` when FGA doesn't answer, never a list
 * that's short.
 */
export async function transferOpeners(
  db: Kysely<DB>,
  lister: UserLister,
  { teamId, counterparty }: Omit<TransferSides, "direction">,
): Promise<TransferOpener[]> {
  const team = teamId
    ? await lister.usersOf(`operations_team:${teamId}`, "can_exchange_files")
    : [];
  const names = team.length > 0 ? await namesOf(db, team) : undefined;
  const theirs = await whoCanOpen(db, lister, counterparty);
  return [
    ...team.map((email) => ({
      side: "operations_team" as const,
      email: toEmailKey(email),
      name: names?.get(toEmailKey(email)) ?? null,
    })),
    ...theirs.map(({ email, name }) => ({
      side: "counterparty" as const,
      email: toEmailKey(email),
      name,
    })),
  ];
}
