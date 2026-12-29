// Giving an Operations team to a Transfer with no Legal Entity to find one by
// (ADR 0111): what a Counterparty with none sent us, which only
// Administrators see until then, or one to be moved to another team.
import type { Author, Result } from "@poc/db";
import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { GiveTeamRefusal } from "../lib/giving-team.ts";
import { payrollKind } from "../lib/team-kind.ts";
import { isAdministrator } from "./administrator.server.ts";
import type { Named } from "./named.server.ts";
import { giveTeam, lockTransfer } from "./transfer-status.server.ts";

/** Every open Payroll team, by name: no other kind exchanges files. */
export const openTeams = (db: Kysely<DB>): Promise<Named[]> =>
  db
    .selectFrom("operationsTeamCopies")
    .select(["id", "name"])
    .where("archived", "=", false)
    .where("kind", "=", payrollKind)
    .orderBy("name")
    .orderBy("id")
    .execute();

/**
 * Gives the Transfer `id` to the Payroll team `teamId`, as a Change by
 * `author`, an Administrator. Giving it to the one it has changes nothing.
 */
export async function giveTransferTeam(
  { db, author, asker }: { db: Kysely<DB>; author: Author; asker: Asker },
  id: string,
  teamId: string,
): Promise<Result<undefined, GiveTeamRefusal>> {
  if (!(await isAdministrator(asker, { mutation: true }))) {
    return { ok: false, failure: "notPermitted" };
  }
  const team = await db
    .selectFrom("operationsTeamCopies")
    .select(["archived", "kind"])
    .where("id", "=", teamId)
    .executeTakeFirst();
  if (!team || team.archived) return { ok: false, failure: "teamArchived" };
  if (team.kind !== payrollKind) {
    return { ok: false, failure: "notPayrollTeam" };
  }
  return db.transaction().execute(async (trx) => {
    const locked = await lockTransfer(trx, id);
    if (!locked) return { ok: false, failure: "notPermitted" } as const;
    if (locked.row.legalEntityId !== null) {
      return { ok: false, failure: "hasLegalEntity" } as const;
    }
    if (locked.row.operationsTeamId !== teamId) {
      await giveTeam(trx, author, locked, teamId);
    }
    return { ok: true, value: undefined } as const;
  });
}
