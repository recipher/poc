// Whom our staff may send to: every rule on it, asked before a file is
// uploaded, so nobody waits to be refused, and again on Send.
import type { Author } from "@poc/db";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { lacksOverseasBasis } from "../lib/overseas-basis.ts";
import type { Recipient, SendRefusal } from "../lib/sending.ts";
import { payrollKind } from "../lib/team-kind.ts";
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
  | ConnectionProblem
  | "notPermitted"
  | "teamArchived"
  | "notPayrollTeam"
  | "nobodyToOpen";

/** Why the User can't send to `recipient` now, or `undefined` if they can. */
export async function recipientRefusal(
  sender: Sender,
  recipient: Recipient,
): Promise<SendRefusal | undefined> {
  return (
    (await betweenRefusal(sender, recipient)) ??
    (await basisRefusal(sender.db, recipient)) ??
    (await nobodyRefusal(sender, recipient))
  );
}

/**
 * Why the User can't ask `recipient` for files now, or `undefined` if they
 * can: as for sending to it, but for its Overseas basis, which it needs only
 * to be sent something (ADR 0118).
 */
export async function askingRefusal(
  sender: Pick<Sender, "db" | "asker" | "lister">,
  recipient: Recipient,
): Promise<NewRefusal | undefined> {
  return (
    (await betweenRefusal(sender, recipient)) ??
    (await nobodyRefusal(sender, recipient))
  );
}

/** Why nothing new may pass between the User's team and `recipient`. */
async function betweenRefusal(
  { db, asker }: Pick<Sender, "db" | "asker">,
  recipient: Recipient,
): Promise<NewRefusal | undefined> {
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
  // FGA lets any kind's members exchange its files (ADR 0123).
  if (team.kind !== payrollKind) return "notPayrollTeam";
  return connectionProblem(db, recipient, recipient.counterparty);
}

/** Accounts and Workers abroad need no Overseas basis (ADR 0118). */
async function basisRefusal(
  db: Kysely<DB>,
  { counterparty: { type, id } }: Recipient,
): Promise<"noOverseasBasis" | undefined> {
  if (type !== "payroll_provider") return undefined;
  const provider = await db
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

/** A Worker and an Account's Owner are always there to open one. */
async function nobodyRefusal(
  { db, lister }: Pick<Sender, "db" | "lister">,
  { counterparty }: Recipient,
): Promise<"nobodyToOpen" | undefined> {
  return counterparty.type === "payroll_provider" &&
    (await whoCanOpen(db, lister, counterparty)).length === 0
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
): Promise<{ id: string; archived: boolean; kind: string } | undefined> {
  if (operationsTeamId !== undefined) {
    return db
      .selectFrom("operationsTeamCopies")
      .select(["id", "archived", "kind"])
      .where("id", "=", operationsTeamId)
      .executeTakeFirst();
  }
  const legalEntity = await db
    .selectFrom("legalEntityCopies as entity")
    .leftJoin(
      "operationsTeamCopies as team",
      "team.id",
      "entity.operationsTeamId",
    )
    .select(["entity.operationsTeamId", "team.kind"])
    .where("entity.id", "=", legalEntityId!)
    .executeTakeFirst();
  // A team that operates a Legal Entity can't be Archived, and is a Payroll
  // team unless its Copy says otherwise.
  return legalEntity?.operationsTeamId
    ? {
        id: legalEntity.operationsTeamId,
        archived: false,
        kind: legalEntity.kind ?? payrollKind,
      }
    : undefined;
}
