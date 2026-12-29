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

export interface MemberOptions {
  /**
   * Where their tuples are written once they commit, before their Events
   * are published. Without one, they wait in the tuple outbox.
   */
  writer?: TupleWriter;
  ownDomains: readonly string[];
  today?: () => string;
}

export interface MemberWrites extends MemberOptions {
  publisher: Publisher<EntitiesEvent>;
}

export function isAtOneOf(email: string, domains: readonly string[]) {
  const key = toEmailKey(email);
  return domains.includes(key.slice(key.lastIndexOf("@") + 1));
}

export function requireOwnDomains(ownDomains: readonly string[]) {
  if (ownDomains.length === 0) {
    throw new Error(
      "OWN_EMAIL_DOMAINS names no domain, so whether an Email change ends a membership can't be told.",
    );
  }
}

const recordKinds = {
  operationsTeams: "operations-team",
  payrollProviders: "payroll-provider",
} as const;

export type ChangeResult<State, Refusal> =
  { ok: true; value: State } | { ok: false; failure: "notFound" } | Refusal;

export type MembersResult<Each, Refusal> = ChangeResult<Each[], Refusal>;

export interface MembersChange extends Pick<MemberOptions, "writer"> {
  author: Author;
  publisher: Publisher<EntitiesEvent> | undefined;
  reason?: string;
}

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
