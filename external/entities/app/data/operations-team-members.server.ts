// An Operations team's members (ADR 0109): who exchanges its files in the
// Files App. Each is an email, kept with the team's History, and announced
// with the team; FGA follows through the tuple outbox.
import { type Author, SYSTEM } from "@poc/db";
import {
  type EmailChangedDetail,
  emailChangeReason,
  type EntitiesEvent,
  toEmailKey,
} from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Member } from "../lib/members.ts";
import { ulid } from "../lib/ulid.ts";
import {
  isAtOneOf,
  type MemberOptions,
  type MemberWrites,
} from "./member-writes.server.ts";
import { announcingRecord, updatedBy } from "./writes.server.ts";

/** What a change to a team's members did: them after, or why it's refused. */
type MembersResult<Refusal> =
  { ok: true; value: Member[] } | { ok: false; failure: "notFound" } | Refusal;

/**
 * Why nobody was added: the team is Archived, they're a member already, or
 * their email is at none of our own `domains`.
 */
export type AddMemberRefusal =
  | { ok: false; failure: "archived" | "alreadyMember" }
  | { ok: false; failure: "otherDomain"; domains: readonly string[] };

export type AddOperationsTeamMemberResult = MembersResult<AddMemberRefusal>;
export type RemoveOperationsTeamMemberResult = MembersResult<{
  ok: false;
  failure: "notMember";
}>;

export interface OperationsTeamMembersData {
  /**
   * The members of the Operations team with `id`, by email: none for an
   * unknown or malformed id.
   */
  listOperationsTeamMembers(id: string | undefined): Promise<Member[]>;
  /**
   * Adds `email`, trimmed and lowercased, as a member of the Operations
   * team with `id`, by the User, who may add themselves, resolving to its
   * members after. Refused for an email at none of our own domains, for a
   * member already, and while the team is Archived.
   *
   * Every change to a team's members is a Change to the team (an `edited`
   * one, holding `members`), announced as `Operations team changed`, and
   * enqueues its tuples (ADR 0034), which are written before it's published.
   */
  addOperationsTeamMember(
    id: string,
    email: string,
  ): Promise<AddOperationsTeamMemberResult>;
  /**
   * Removes `email` from the Operations team with `id`, Archived or not, as
   * `addOperationsTeamMember` changes members. Refused for someone who
   * isn't a member.
   */
  removeOperationsTeamMember(
    id: string,
    email: string,
  ): Promise<RemoveOperationsTeamMemberResult>;
}

/** An Operations team's members, read and changed as `author`. */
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
      return changingMembers<AddMemberRefusal>(
        db,
        id,
        writes,
        async (trx, { archived, members }) => {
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
      return changingMembers<{ ok: false; failure: "notMember" }>(
        db,
        id,
        writes,
        async (trx, { members }) => {
          if (!members.some((member) => member.email === email)) {
            return { ok: false, failure: "notMember" };
          }
          await setMember(trx, id, email, false);
        },
      );
    },
  };
}

/**
 * Moves every membership of an Operations team from the old email to the
 * new one on an Email change (ADR 0031), if it's at one of our own domains,
 * and ends it if it isn't (ADR 0109), Archived teams' included, each team's
 * as a Change by System. Safe to run again: the old email is a member of
 * nothing by then.
 */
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
  if (ownDomains.length === 0) {
    throw new Error(
      "OWN_EMAIL_DOMAINS names no domain, so whether an Email change ends a membership can't be told.",
    );
  }
  for (const { id } of teams) {
    await changingMembers(
      db,
      id,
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

/**
 * Runs `change` on the members of the Operations team with `id`, its row
 * locked, so an Archive or another change waits, as one write: if the
 * members it leaves differ, it takes the team a version on, adds an
 * `edited` Change holding `members` and announces it. `change` may refuse,
 * having written nothing.
 */
async function changingMembers<Refusal = never>(
  db: Kysely<DB>,
  id: string,
  {
    author,
    publisher,
    writer,
    reason,
  }: {
    author: Author;
    publisher: Publisher<EntitiesEvent> | undefined;
    writer: MemberOptions["writer"];
    reason?: string;
  },
  change: (
    trx: Transaction<DB>,
    team: { archived: boolean; members: Member[] },
  ) => Promise<Refusal | void>,
): Promise<MembersResult<Refusal>> {
  if (!ulid.test(id)) return { ok: false, failure: "notFound" };
  return announcingRecord(
    db,
    author,
    publisher,
    async (trx, announce): Promise<MembersResult<Refusal>> => {
      const team = await trx
        .selectFrom("operationsTeams")
        .select(["version", "archived"])
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!team) return { ok: false, failure: "notFound" };
      const members = await operationsTeamMembersIn(trx, id);
      const refusal = await change(trx, { archived: team.archived, members });
      if (refusal) return refusal;
      const after = await operationsTeamMembersIn(trx, id);
      if (JSON.stringify(after) === JSON.stringify(members)) {
        return { ok: true, value: after };
      }
      const { version } = await trx
        .updateTable("operationsTeams")
        .set(updatedBy(author))
        .where("id", "=", id)
        .returning("version")
        .executeTakeFirstOrThrow();
      const before = await addChange(trx, {
        record: "operations-team",
        kind: "edited",
        by: author,
        before: { id, version: team.version, members },
        after: { id, version, members: after },
        ...(reason && { reason }),
      });
      await announce("operationsTeams", "changed", id, before);
      return { ok: true, value: after };
    },
    { writer },
  );
}

/** The members of the Operations team with `id`, by email. */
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
