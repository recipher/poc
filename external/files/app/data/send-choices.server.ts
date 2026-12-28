// What the send form offers: the Legal Entities the User may send about,
// and who is Connected to one of them.
import { type Asker, maxChecks } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { connectedTo, type Counterparty } from "./connected.server.ts";
import type { Named } from "./transfer-reads.server.ts";

/**
 * The Legal Entities the User may send about, by name: those one of their
 * Operations teams operates, none Archived. Asked team by team, as FGA's
 * lists answer "all" for any Administrator, who may send nothing unless
 * they're a member.
 */
export async function listLegalEntities(
  db: Kysely<DB>,
  asker: Asker,
): Promise<Named[]> {
  const rows = await db
    .selectFrom("legalEntityCopies")
    .select(["id", "legalName", "operationsTeamId"])
    .where("archived", "=", false)
    .where("operationsTeamId", "is not", null)
    .orderBy("legalName")
    .orderBy("id")
    .execute();
  const teams = [...new Set(rows.map((row) => row.operationsTeamId!))];
  const mine = new Set<string>();
  for (let from = 0; from < teams.length; from += maxChecks) {
    const asked = teams.slice(from, from + maxChecks);
    const answers = await asker.checkEach(
      asked.map((team) => ({
        object: `operations_team:${team}`,
        relation: "can_exchange_files",
      })),
    );
    asked.forEach((team, i) => answers[i] && mine.add(team));
  }
  return rows
    .filter((row) => mine.has(row.operationsTeamId!))
    .map(({ id, legalName }) => ({ id, name: legalName }));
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
