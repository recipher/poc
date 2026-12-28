// Whom our staff may send to: every rule on it, asked before a file is
// uploaded, so nobody waits to be refused, and again on Send.
import type { Author } from "@poc/db";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { lacksOverseasBasis } from "../lib/overseas-basis.ts";
import type { Recipient, SendRefusal } from "../lib/sending.ts";
import type { Checks } from "./checks.server.ts";
import {
  type ConnectionProblem,
  connectionProblem,
} from "./connected.server.ts";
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

/** Why our staff can't start something new with a Counterparty. */
export type NewRefusal =
  ConnectionProblem | "notPermitted" | "teamArchived" | "nobodyToOpen";

/** Why the User can't send to `recipient` now, or `undefined` if they can. */
export async function recipientRefusal(
  sender: Sender,
  recipient: Recipient,
): Promise<SendRefusal | undefined> {
  const failure = await newRefusal(sender, recipient);
  if (failure) return failure;
  // Accounts and Workers abroad need no Overseas basis (ADR 0118).
  const { type, id } = recipient.counterparty;
  if (type !== "payroll_provider") return undefined;
  const provider = await sender.db
    .selectFrom("payrollProviderCopies")
    .select([
      "country as providerCountry",
      "overseasBasisCountry",
      "overseasBasisReviewDate",
    ])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return lacksOverseasBasis(provider) ? "noOverseasBasis" : undefined;
}

/**
 * Why the User can't start anything new with `recipient` now, a Transfer or a
 * File request, or `undefined` if they can. What only sending is refused for,
 * such as no Overseas basis, is `recipientRefusal`'s.
 */
export async function newRefusal(
  { db, asker, lister }: Pick<Sender, "db" | "asker" | "lister">,
  recipient: Recipient,
): Promise<NewRefusal | undefined> {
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
  // A Worker and an Account's Owner are always there to open one.
  if (counterparty.type !== "payroll_provider") return undefined;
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
