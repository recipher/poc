// What every write to part of a record needs, such as its members, whichever
// kind of record it is (ADRs 0109, 0110, 0118).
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

/** The tables of those records, and each one's kind in History. */
const recordKinds = {
  operationsTeams: "operations-team",
  payrollProviders: "payroll-provider",
} as const;

/** What a change to a record left, or why it's refused. */
export type ChangeResult<State, Refusal> =
  { ok: true; value: State } | { ok: false; failure: "notFound" } | Refusal;

/** What a change to a record's members did: them after, or why it's refused. */
export type MembersResult<Each, Refusal> = ChangeResult<Each[], Refusal>;

/** Who changes a record, why, and where it goes. */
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
 * Change of it, and is announced. Resolves to what it leaves. `change` may
 * refuse, having written nothing.
 */
export async function changingRecord<
  State extends object,
  Refusal extends { ok: false } = never,
>(
  db: Kysely<DB>,
  table: keyof typeof recordKinds,
  id: string,
  read: (db: Kysely<DB>, id: string) => Promise<State>,
  { author, publisher, writer, reason }: MembersChange,
  change: (
    trx: Transaction<DB>,
    current: State & { archived: boolean },
  ) => Promise<Refusal | void>,
): Promise<ChangeResult<State, Refusal>> {
  if (!ulid.test(id)) return { ok: false, failure: "notFound" };
  return announcingRecord(
    db,
    author,
    publisher,
    async (trx, announce): Promise<ChangeResult<State, Refusal>> => {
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
        return { ok: true, value: after };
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
      return { ok: true, value: after };
    },
    { writer },
  );
}

/** `changingRecord`, for a change to its members: resolves to them. */
export async function changingMembers<
  Each extends Member,
  State extends { members: Each[] },
  Refusal extends { ok: false } = never,
>(
  ...change: Parameters<typeof changingRecord<State, Refusal>>
): Promise<MembersResult<Each, Refusal>> {
  const changed = await changingRecord<State, Refusal>(...change);
  return changed.ok ? { ok: true, value: changed.value.members } : changed;
}
