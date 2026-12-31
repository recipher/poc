// An Operations team's members (ADR 0109): who exchanges its files in the
// Files App and manages the Legal Entities it operates (ADR 0127), if it's a
// Payroll team. Each is an email, kept with the team's History, and announced
// with the team; FGA follows through the tuple outbox.
import { type Author, SYSTEM } from "@poc/db";
import {
  type EmailChangedDetail,
  emailChangeReason,
  type EntitiesEvent,
  toEmailKey,
} from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Member } from "../lib/members.ts";
import { ulid } from "../lib/ulid.ts";
import {
  changingMembers,
  isAtOneOf,
  type MemberOptions,
  type MembersResult,
  type MemberWrites,
  requireOwnDomains,
} from "./member-writes.server.ts";

export type AddMemberRefusal =
  | { ok: false; failure: "archived" | "alreadyMember" }
  | { ok: false; failure: "otherDomain"; domains: readonly string[] };

type NotMember = { ok: false; failure: "notMember" };

export type AddOperationsTeamMemberResult = MembersResult<
  Member,
  AddMemberRefusal
>;
export type RemoveOperationsTeamMemberResult = MembersResult<Member, NotMember>;

export interface OperationsTeamMembersData {
  listOperationsTeamMembers(id: string | undefined): Promise<Member[]>;
  addOperationsTeamMember(
    id: string,
    email: string,
  ): Promise<AddOperationsTeamMemberResult>;
  removeOperationsTeamMember(
    id: string,
    email: string,
  ): Promise<RemoveOperationsTeamMemberResult>;
}

export function createOperationsTeamMembersData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent> | undefined,
  { writer, ownDomains }: MemberOptions,
): OperationsTeamMembersData {
  const writes = { author, publisher, writer };
  return {
    async listOperationsTeamMembers(id) {
      if (id === undefined || !ulid.test(id)) return [];
      return operationsTeamMembersIn(db, id);
    },

    async addOperationsTeamMember(id, typed) {
      const email = toEmailKey(typed);
      return changingMembers(
        db,
        "operationsTeams",
        id,
        membersOf,
        writes,
        async (
          trx,
          { archived, members },
        ): Promise<AddMemberRefusal | void> => {
          if (archived) return { ok: false, failure: "archived" };
          if (!isAtOneOf(email, ownDomains)) {
            return { ok: false, failure: "otherDomain", domains: ownDomains };
          }
          if (members.some((member) => member.email === email)) {
            return { ok: false, failure: "alreadyMember" };
          }
          await setMember(trx, id, email, true);
        },
      );
    },

    async removeOperationsTeamMember(id, typed) {
      const email = toEmailKey(typed);
      return changingMembers(
        db,
        "operationsTeams",
        id,
        membersOf,
        writes,
        async (trx, { members }): Promise<NotMember | void> => {
          if (!members.some((member) => member.email === email)) {
            return { ok: false, failure: "notMember" };
          }
          await setMember(trx, id, email, false);
        },
      );
    },
  };
}

export async function moveOperationsTeamMember(
  db: Kysely<DB>,
  { publisher, writer, ownDomains }: MemberWrites,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
): Promise<void> {
  if (from === to) return;
  const teams = await db
    .selectFrom("operationsTeamMembers")
    .select("operationsTeamId as id")
    .where("email", "=", from)
    .where("removed", "=", false)
    .orderBy("operationsTeamId")
    .execute();
  if (teams.length === 0) return;
  requireOwnDomains(ownDomains);
  for (const { id } of teams) {
    await changingMembers(
      db,
      "operationsTeams",
      id,
      membersOf,
      { author: SYSTEM, publisher, writer, reason: emailChangeReason },
      async (trx, { members }) => {
        // Removed since they were listed.
        if (!members.some(({ email }) => email === from)) return;
        await setMember(trx, id, from, false);
        if (isAtOneOf(to, ownDomains)) await setMember(trx, id, to, true);
      },
    );
  }
}

const membersOf = async (db: Kysely<DB>, id: string) => ({
  members: await operationsTeamMembersIn(db, id),
});

function operationsTeamMembersIn(
  db: Kysely<DB>,
  id: string,
): Promise<Member[]> {
  return db
    .selectFrom("operationsTeamMembers")
    .select("email")
    .where("operationsTeamId", "=", id)
    .where("removed", "=", false)
    .orderBy("email")
    .execute();
}

/**
 * Makes `email` a member of the Operations team with `id`, or not. A row
 * is never deleted, as Entities' role may not: a removed member's stays,
 * `removed`, until they're added again.
 */
async function setMember(
  trx: Transaction<DB>,
  id: string,
  email: string,
  member: boolean,
): Promise<void> {
  await trx
    .insertInto("operationsTeamMembers")
    .values({ operationsTeamId: id, email, removed: !member })
    .onConflict((oc) =>
      oc
        .columns(["operationsTeamId", "email"])
        .doUpdateSet({ removed: !member }),
    )
    .execute();
}
