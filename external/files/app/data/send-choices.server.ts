// What the send form offers: the Legal Entities and Operations teams the
// User may send for, and whom they may send to.
import { type Asker, maxChecks } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  connectedTo,
  type Counterparty,
  withoutLegalEntity,
} from "./connected.server.ts";
import type { Named } from "./transfer-reads.server.ts";

/**
 * The Operations teams the User may send as, by name: those they're a
 * member of, none Archived. Asked team by team, as FGA's lists answer "all"
 * for any Administrator, who may send nothing unless they're a member.
 */
export async function listOperationsTeams(
  db: Kysely<DB>,
  asker: Asker,
): Promise<Named[]> {
  const teams = await db
    .selectFrom("operationsTeamCopies")
    .select(["id", "name"])
    .where("archived", "=", false)
    .orderBy("name")
    .orderBy("id")
    .execute();
  const mine: Named[] = [];
  for (let from = 0; from < teams.length; from += maxChecks) {
    const asked = teams.slice(from, from + maxChecks);
    const answers = await asker.checkEach(
      asked.map(({ id }) => ({
        object: `operations_team:${id}`,
        relation: "can_exchange_files",
      })),
    );
    mine.push(...asked.filter((_, i) => answers[i]));
  }
  return mine;
}

/**
 * The Legal Entities the User may send about, by name: those one of their
 * Operations teams operates, none Archived.
 */
export async function listLegalEntities(
  db: Kysely<DB>,
  asker: Asker,
): Promise<Named[]> {
  const teams = await listOperationsTeams(db, asker);
  if (teams.length === 0) return [];
  return db
    .selectFrom("legalEntityCopies")
    .select(["id", "legalName as name"])
    .where("archived", "=", false)
    .where(
      "operationsTeamId",
      "in",
      teams.map(({ id }) => id),
    )
    .orderBy("legalName")
    .orderBy("id")
    .execute();
}

/**
 * Whom the User may send to about the Legal Entity `legalEntityId`, by
 * name: nobody for one they may not send about.
 */
export async function listCounterparties(
  db: Kysely<DB>,
  asker: Asker,
  legalEntityId: string,
): Promise<Counterparty[]> {
  const mine = await listLegalEntities(db, asker);
  return mine.some(({ id }) => id === legalEntityId)
    ? connectedTo(db, legalEntityId)
    : [];
}

/**
 * Whom the User may send to as one of their Operations teams, by name:
 * nobody for someone in none.
 */
export async function listWithoutLegalEntity(
  db: Kysely<DB>,
  asker: Asker,
): Promise<Counterparty[]> {
  return (await listOperationsTeams(db, asker)).length > 0
    ? withoutLegalEntity(db)
    : [];
}
