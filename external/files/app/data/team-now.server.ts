// Which Operations team has a Transfer or a File request now: the one that
// operates its Legal Entity, whichever it was at the time, or else its own.
// From when it moves, the new team sees everything and the old one nothing
// (ADR 0109), so whatever goes by what FGA said of a team holds the record's
// row, then has `checkTeam` say that it's still that team's.
import { type Kysely, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";

/** The records an Operations team has. */
type TeamsRecord = "transfers" | "fileRequests";

/**
 * The id of the team a record has now, or `null` when it has none, for a
 * query of `table` left-joined to `legalEntityCopies`.
 */
export const teamNow = (table: TeamsRecord) =>
  sql<
    string | null
  >`coalesce(${sql.ref("legalEntityCopies.operationsTeamId")}, ${sql.ref(`${table}.operationsTeamId`)})`;

/** The team the record `id` has now, or `undefined` when there's no record. */
export async function teamOf(
  db: Kysely<DB>,
  table: TeamsRecord,
  id: string,
): Promise<string | null | undefined> {
  // Either table has these columns, which is all that's read of it.
  const either = table as "transfers";
  const row = await db
    .selectFrom(either)
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      `${either}.legalEntityId`,
    )
    .select(teamNow(table).as("teamId"))
    .where(`${either}.id`, "=", id)
    .executeTakeFirst();
  return row?.teamId;
}

/** A record went to another team after something went by the one it had. */
export class TeamMoved extends Error {
  override name = "TeamMoved";
}

/**
 * Throws, for `asTeamsMove` to start again, unless the record `id`, whose row
 * `trx` has locked, still has the team `teamId`, which FGA was asked about.
 * Its lock keeps a Transfer's own team as it is until `trx` ends. A Legal
 * Entity's is on its Copy, which nothing here locks: should that move between
 * this and the commit, what's done counts as done just before it moved.
 */
export async function checkTeam(
  trx: Transaction<DB>,
  table: TeamsRecord,
  id: string,
  teamId: string | null,
): Promise<void> {
  if ((await teamOf(trx, table, id)) !== teamId) {
    throw new TeamMoved(`${table} ${id} has gone to another team`);
  }
}

/**
 * What `act` resolves to, done again from the start, FGA included, if the
 * record it's about goes to another team meanwhile. It mustn't have written
 * anything outside the transaction that `checkTeam` ends.
 */
export async function asTeamsMove<T>(act: () => Promise<T>): Promise<T> {
  for (let left = 2; ; left -= 1) {
    try {
      return await act();
    } catch (error) {
      if (!(error instanceof TeamMoved) || left === 0) throw error;
    }
  }
}
