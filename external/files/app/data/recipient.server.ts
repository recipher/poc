// Whom our staff may send to: every rule on it, asked before a file is
// uploaded, so nobody waits to be refused, and again on Send.
import type { Author } from "@poc/db";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { lacksOverseasBasis } from "../lib/overseas-basis.ts";
import type { Recipient, SendRefusal } from "../lib/sending.ts";
import type { Checks } from "./checks.server.ts";
import { connectionProblem } from "./connected.server.ts";
import type { FileStorage } from "./file-storage.server.ts";
import { whoCanOpen } from "./openers.server.ts";

/** What sending needs: the request's User, FGA and Files' storage. */
export interface Sender {
  db: Kysely<DB>;
  author: Author;
  asker: Asker;
  lister: UserLister;
  storage: FileStorage;
  /** What has a Transfer checked. */
  checks: Checks;
}

/** Why the User can't send to `recipient` now, or `undefined` if they can. */
export async function recipientRefusal(
  { db, asker, lister }: Sender,
  recipient: Recipient,
): Promise<SendRefusal | undefined> {
  const { counterparty } = recipient;
  const team = await sendingTeam(db, recipient);
  if (
    !team ||
    !(await asker.check(`operations_team:${team.id}`, "can_exchange_files", {
      mutation: true,
    }))
  ) {
    return "notPermitted";
  }
  if (team.archived) return "teamArchived";
  const problem = await connectionProblem(db, recipient, counterparty);
  if (problem) return problem;
  // Accounts and Workers abroad need no Overseas basis (ADR 0118), and a
  // Worker and an Account's Owner are always there to open one.
  if (counterparty.type !== "payroll_provider") return undefined;
  const provider = await db
    .selectFrom("payrollProviderCopies")
    .select([
      "country as providerCountry",
      "overseasBasisCountry",
      "overseasBasisReviewDate",
    ])
    .where("id", "=", counterparty.id)
    .executeTakeFirstOrThrow();
  if (lacksOverseasBasis(provider)) return "noOverseasBasis";
  return (await whoCanOpen(db, lister, counterparty)).length === 0
    ? "nobodyToOpen"
    : undefined;
}

/**
 * The Operations team that would send it: the one that operates its Legal
 * Entity now, whose Copy may not have arrived, or the one chosen.
 */
async function sendingTeam(
  db: Kysely<DB>,
  { legalEntityId, operationsTeamId }: Recipient,
): Promise<{ id: string; archived: boolean } | undefined> {
  if (operationsTeamId !== undefined) {
    return db
      .selectFrom("operationsTeamCopies")
      .select(["id", "archived"])
      .where("id", "=", operationsTeamId)
      .executeTakeFirst();
  }
  const legalEntity = await db
    .selectFrom("legalEntityCopies")
    .select("operationsTeamId")
    .where("id", "=", legalEntityId!)
    .executeTakeFirst();
  // A team that operates a Legal Entity can't be Archived.
  return legalEntity?.operationsTeamId
    ? { id: legalEntity.operationsTeamId, archived: false }
    : undefined;
}
