// What every write to a record's members needs, whichever kind of record
// keeps them (ADRs 0109, 0110).
import type { Author } from "@poc/db";
import { type EntitiesEvent, toEmailKey } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { TupleWriter } from "@poc/fga/server";
import { addChange } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Member } from "../lib/members.ts";
import { ulid } from "../lib/ulid.ts";
import { announcingRecord, updatedBy } from "./writes.server.ts";

/** What the writes that change members are given. */
export interface MemberOptions {
  /**
   * Where their tuples are written once they commit, before their Events
   * are published. Without one, they wait in the tuple outbox.
   */
  writer?: TupleWriter;
  /** Our own email domains on this stage (`app/lib/own-domains.server.ts`). */
  ownDomains: readonly string[];
  /** The day it is in the UK, which memberships end by: now's by default. */
  today?: () => string;
}

/** The same, for the receiver and the daily job, which write as System. */
export interface MemberWrites extends MemberOptions {
  publisher: Publisher<EntitiesEvent>;
}

/** Whether `email` is at one of `domains`, each matched whole. */
export function isAtOneOf(email: string, domains: readonly string[]) {
  const key = toEmailKey(email);
  return domains.includes(key.slice(key.lastIndexOf("@") + 1));
}

/** Throws unless the stage names our own domains, before going by them. */
export function requireOwnDomains(ownDomains: readonly string[]) {
  if (ownDomains.length === 0) {
    throw new Error(
      "OWN_EMAIL_DOMAINS names no domain, so whether an Email change ends a membership can't be told.",
    );
  }
}

/** The tables whose records keep members, and each one's kind in History. */
const recordKinds = {
  operationsTeams: "operations-team",
  payrollProviders: "payroll-provider",
} as const;

/** What a change to a record's members did: them after, or why it's refused. */
export type MembersResult<Each, Refusal> =
  { ok: true; value: Each[] } | { ok: false; failure: "notFound" } | Refusal;

/** Who changes members, why, and where it goes. */
export interface MembersChange extends Pick<MemberOptions, "writer"> {
  author: Author;
  publisher: Publisher<EntitiesEvent> | undefined;
  /** Kept with the Change, as an Email change's is. */
  reason?: string;
}

/**
 * Runs `change` on the record of `table` with `id`, its row locked, so an
 * Archive or another change waits, as one write. `read` gives what of it may
 * change, as its Changes hold it, such as its `members`: if `change` leaves
 * any of that different, the record goes a version on, with an `edited`
 * Change of it, and is announced. Resolves to the members it leaves.
 * `change` may refuse, having written nothing.
 */
export async function changingMembers<
  Each extends Member,
  State extends { members: Each[] },
  Refusal = never,
>(
  db: Kysely<DB>,
  table: keyof typeof recordKinds,
  id: string,
  read: (db: Kysely<DB>, id: string) => Promise<State & { members: Each[] }>,
  { author, publisher, writer, reason }: MembersChange,
  change: (
    trx: Transaction<DB>,
    current: State & { archived: boolean },
  ) => Promise<Refusal | void>,
): Promise<MembersResult<Each, Refusal>> {
  if (!ulid.test(id)) return { ok: false, failure: "notFound" };
  return announcingRecord(
    db,
    author,
    publisher,
    async (trx, announce): Promise<MembersResult<Each, Refusal>> => {
      const record = await trx
        .selectFrom(table)
        .select(["version", "archived"])
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!record) return { ok: false, failure: "notFound" };
      const current = await read(trx, id);
      const refusal = await change(trx, {
        ...current,
        archived: record.archived,
      });
      if (refusal) return refusal;
      const after = await read(trx, id);
      if (JSON.stringify(after) === JSON.stringify(current)) {
        return { ok: true, value: after.members };
      }
      const { version } = await trx
        .updateTable(table)
        .set(updatedBy(author))
        .where("id", "=", id)
        .returning("version")
        .executeTakeFirstOrThrow();
      const before = await addChange(trx, {
        record: recordKinds[table],
        kind: "edited",
        by: author,
        before: { ...current, id, version: record.version },
        after: { ...after, id, version },
        ...(reason && { reason }),
      });
      await announce(table, "changed", id, before);
      return { ok: true, value: after.members };
    },
    { writer },
  );
}
