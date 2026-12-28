// An App's tuple outbox and its drain (ADR 0034): a trigger on the App's
// records adds a row whenever one's Owner (or other parent) changes; a drain
// writes each record's tuples as its row says now, and keeps its Owners'
// membership of the App, and any other membership its records grant (ADR
// 0062), under a lock per email.

import { createDb, type Connection } from "@poc/db";
import { sql, type ColumnType, type Kysely } from "kysely";

import { platform, type Tuple, userObject } from "../model.ts";
import type { TupleWriter } from "./writer.ts";

/**
 * An App's `tuple_outbox` table, as its migration creates it: one row per
 * change to a record's ownership, until a drain has written its tuples.
 */
export interface TupleOutboxTable {
  id: ColumnType<string, never, never>;
  recordId: string;
  /** The record's state before the change, `null` for a new record. */
  before: unknown;
  /** Its state after the change. */
  after: unknown;
  createdAt: ColumnType<Date, Date | string | undefined, Date | string>;
}

interface OutboxDatabase {
  tupleOutbox: TupleOutboxTable;
}

/**
 * What a drain needs to know of one App's kind of record, `State` being the
 * part of its row its tuples are made from, as the trigger puts it in the
 * outbox (`{ email, accountId }` for a Worker).
 */
export interface TupleSource<DB, State> {
  /**
   * The kind of record: its objects are `<type>:<id>`, unless `object` says
   * otherwise, its Owners are `member` of `app:<type>`, and its emails'
   * locks are its own.
   */
  type: string;
  /**
   * The record's object in `state`, `<type>:<id>` by default: for an outbox
   * that several kinds of record share, each state saying which it is, as
   * Entities' Operations teams and Payroll providers do (ADR 0109).
   */
  object?(id: string, state: State): string;
  /** The current state of each record in `ids` there is, by id. */
  read(db: Kysely<DB>, ids: string[]): Promise<Map<string, State>>;
  /**
   * The Owner's email in `state`. Left out, with `owning`, for records that
   * have no Owner: they get no `owner` tuple, and `app:<type>` no `member`.
   */
  owner?(state: State): string;
  /**
   * The record's tuples in `state` beyond its `platform` and `owner`, such
   * as a Worker's `account`. None by default.
   */
  related?(id: string, state: State): Tuple[];
  /**
   * Which of `emails` (each trimmed and lowercased) Own any record of the
   * type, Archived ones included. Given with `owner`.
   */
  owning?(db: Kysely<DB>, emails: string[]): Promise<string[]>;
  /**
   * The memberships of Apps the records grant beyond their Owners'
   * `app:<type>#member`, such as an Account member's
   * `app:account#account_member` (ADR 0062). None by default.
   */
  grants?: AppGrant<DB, State>[];
  /**
   * The id of every record of the type, Archived ones included, for the
   * reconcile to enqueue (`reconcileTuples`).
   */
  ids(db: Kysely<DB>): Promise<string[]>;
  /**
   * Clears the list cache (ADR 0035, `listCache`) of the Users whose lists
   * a batch's changes touch: `emails`, every Owner email the batch named
   * and every email its `grants` checked (trimmed and lowercased), and any
   * the App finds from `states`, each
   * state the batch named or read, such as a Worker's Account's Owners.
   * The drain calls it in its transaction, once FGA has taken the batch's
   * tuples. Nothing by default, for an App without a list cache.
   */
  clearLists?(db: Kysely<DB>, emails: string[], states: State[]): Promise<void>;
}

/**
 * A membership of an App a record grants Users beyond its Owner, as
 * `relation` on `object`: kept for an email, under the same lock as its
 * `member`, while any record of the type grants it to them, Archived ones
 * included, as the App's database says.
 */
export interface AppGrant<DB, State> {
  /** The App's object, as `app:account`. */
  object: string;
  /** The relation, as `account_member`. */
  relation: string;
  /**
   * The emails `state` names that might hold it, held or not: a drain
   * checks each of them with `holding`.
   */
  emails(state: State): string[];
  /** Which of `emails` (each trimmed and lowercased) hold it now. */
  holding(db: Kysely<DB>, emails: string[]): Promise<string[]>;
}

/**
 * Every membership of an App `source`'s records keep, for the drain and
 * the reconcile alike: its Owners' `app:<type>#member`, where they have
 * Owners, with no `emails`, as the drain takes those from the Owners it
 * touched, then its `grants`.
 */
export function membershipsOf<DB, State>(
  source: TupleSource<DB, State>,
): (Omit<AppGrant<DB, State>, "emails"> &
  Partial<Pick<AppGrant<DB, State>, "emails">>)[] {
  return [
    ...(source.owning
      ? [
          {
            object: `app:${source.type}`,
            relation: "member",
            holding: (db: Kysely<DB>, emails: string[]) =>
              source.owning!(db, emails),
          },
        ]
      : []),
    ...(source.grants ?? []),
  ];
}

/**
 * Outbox rows a drain takes at once: at most about 100 tuples, a few
 * requests' worth.
 */
const BATCH = 10;

/**
 * How long a drain's transaction may sit idle, its rows and locks held,
 * while it waits on FGA. If the drain never comes back (a Lambda frozen
 * mid-write), Postgres ends the session after this, releasing them.
 */
const DRAIN_IDLE_LIMIT = "10s";

/** How a drain goes: see `drainTupleOutbox`. */
export interface DrainOptions {
  budgetMs?: number;
  clearing?: readonly string[];
}

/**
 * Drains the App's tuple outbox to `writer`, oldest first, a batch at a
 * time, in a transaction per batch:
 *
 * - it locks the batch's rows, skipping those another drain has locked;
 * - for each record, it writes its tuples as its row says now (`platform`,
 *   `owner` and `related`), and deletes those of the states the rows name
 *   that it no longer has, such as the old Owner's `owner`;
 * - for each email the batch touches, in the order of their locks, it takes
 *   a Postgres advisory lock, held until the transaction ends, asks the
 *   database whether the email still owns a record (`owning`), and writes
 *   or deletes its `app:<type>#member`, and likewise, for each of the
 *   source's `grants`, whether a record still grants it to the emails the
 *   states name (`holding`), writing or deleting its tuple;
 * - once FGA has taken them all, it clears those emails' cached lists
 *   (`clearLists`), deletes the rows and commits, so the
 *   next drain for the same email sees the latest state.
 *
 * Throws the writer's error, leaving the batch for a later drain. With
 * `budgetMs`, starts no batch after that long, leaving the rest. With
 * `clearing`, each batch also clears those emails' cached lists, as for the
 * User whose write it drains, whose lists the App may not find from the
 * states (a Worker's Account whose Copy knows no Owner).
 *
 * An Owner email FGA can't know (with `#` or `:`) gives its record no
 * `owner` tuple, and is logged with the record's id.
 */
export async function drainTupleOutbox<DB, State>(
  db: Kysely<DB>,
  writer: TupleWriter,
  source: TupleSource<DB, State>,
  { budgetMs, clearing = [] }: DrainOptions = {},
): Promise<void> {
  const also = clearing.flatMap((email) => normalised(email) ?? []);
  const deadline = budgetMs === undefined ? Infinity : Date.now() + budgetMs;
  for (;;) {
    const taken = await (db as unknown as Kysely<OutboxDatabase>)
      .transaction()
      .execute(async (outboxTrx) => {
        const trx = outboxTrx as unknown as Kysely<DB>;
        await sql`set local idle_in_transaction_session_timeout = ${sql.lit(DRAIN_IDLE_LIMIT)}`.execute(
          outboxTrx,
        );
        const rows = await outboxTrx
          .selectFrom("tupleOutbox")
          .select(["id", "recordId", "before", "after"])
          .orderBy("id")
          .limit(BATCH)
          .forUpdate()
          .skipLocked()
          .execute();
        if (rows.length === 0) return 0;

        const ids = [...new Set(rows.map((row) => row.recordId))];
        const current = await source.read(trx, ids);
        const tuples = tuplesOf(source);

        const writes: Tuple[] = [];
        const stale: Tuple[] = [];
        const emails = new Set<string>();
        const states: State[] = [];
        for (const id of ids) {
          const now = current.get(id);
          const wanted = now ? tuples(id, now) : [];
          writes.push(...wanted);
          const named = rows
            .filter((row) => row.recordId === id)
            .flatMap((row) => [row.before, row.after])
            .filter((state): state is State => state != null);
          for (const state of [...named, ...(now ? [now] : [])]) {
            states.push(state);
            const email = source.owner && normalised(source.owner(state));
            if (email) emails.add(email);
          }
          const keep = new Set(wanted.map(key));
          stale.push(
            ...named
              .flatMap((state) => tuples(id, state, { quiet: true }))
              .filter((tuple) => !keep.has(key(tuple))),
          );
        }

        // The Owners the batch touched for `member`, and for each grant,
        // the emails its states name.
        const memberships = membershipsOf(source).map(
          ({ emails: named, ...membership }) => ({
            ...membership,
            emails: named
              ? [
                  ...new Set(
                    states.flatMap((state) =>
                      named(state).flatMap((email) => normalised(email) ?? []),
                    ),
                  ),
                ]
              : [...emails],
          }),
        );
        const locked = [
          ...new Set(memberships.flatMap(({ emails }) => emails)),
        ];
        await lockEmails(trx, source.type, locked);
        const membershipWrites: Tuple[] = [];
        const membershipDeletes: Tuple[] = [];
        for (const { object, relation, emails, holding } of memberships) {
          if (emails.length === 0) continue;
          const held = new Set(await holding(trx, emails));
          for (const email of emails) {
            const tuple = { user: `user:${email}`, relation, object };
            (held.has(email) ? membershipWrites : membershipDeletes).push(
              tuple,
            );
          }
        }
        await writer.write({
          writes: [...writes, ...membershipWrites],
          deletes: [...stale, ...membershipDeletes],
        });
        await source.clearLists?.(
          trx,
          [...new Set([...locked, ...also])],
          states,
        );

        await outboxTrx
          .deleteFrom("tupleOutbox")
          .where(
            "id",
            "in",
            rows.map((row) => row.id),
          )
          .execute();
        return rows.length;
      });
    if (taken < BATCH || Date.now() >= deadline) return;
  }
}

/**
 * Drains the tuple outbox after a write commits, for the write's own
 * request to await (`drainTupleOutbox`, for up to `budgetMs`). A failed
 * drain is logged and never fails the write: its rows stay for the next
 * drain or the sweep.
 */
export async function drainTuplesAfterWrite<DB, State>(
  db: Kysely<DB>,
  writer: TupleWriter,
  source: TupleSource<DB, State>,
  { budgetMs = 2000, clearing }: DrainOptions = {},
): Promise<void> {
  try {
    await drainTupleOutbox(db, writer, source, { budgetMs, clearing });
  } catch (error) {
    console.error(
      "Couldn't write the tuple outbox to FGA after a write; the sweep will.",
      error,
    );
  }
}

/** What an App's tuple sweep needs: see `SweepOptions` in `@poc/events/server`. */
export interface TupleSweepOptions<DB, State> {
  /** The App's `<App>Database` link, read on each run. */
  connection: () => Connection;
  writer: TupleWriter;
  source: TupleSource<DB, State>;
}

/**
 * A sweep's drain of the App's tuple outbox, as `<app>_app`: writes what
 * earlier drains left behind. Throws if a drain fails, so the run shows as
 * failed; what's left stays for the next drain or sweep.
 */
export function tupleSweepHandler<DB, State>({
  connection,
  writer,
  source,
}: TupleSweepOptions<DB, State>): () => Promise<void> {
  return async () => {
    // A paused cluster takes about 15 s to resume.
    const db = createDb<DB>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    try {
      await drainTupleOutbox(db, writer, source);
    } finally {
      await db.destroy();
    }
  };
}

const key = ({ user, relation, object }: Tuple) =>
  `${object}#${relation}@${user}`;

/** `email` trimmed and lowercased, or undefined if FGA can't know it. */
function normalised(email: string): string | undefined {
  try {
    return userObject(email).slice("user:".length);
  } catch {
    return undefined;
  }
}

/** A record's tuples in a state: `platform`, any `owner`, and `related`. */
function tuplesOf<DB, State>(source: TupleSource<DB, State>) {
  return (id: string, state: State, { quiet = false } = {}): Tuple[] => {
    const object = source.object?.(id, state) ?? `${source.type}:${id}`;
    const email = source.owner && normalised(source.owner(state));
    if (source.owner && !email && !quiet) {
      console.error(
        `FGA can't know ${object}'s Owner by their email: it has no owner tuple.`,
      );
    }
    return [
      { user: platform, relation: "platform", object },
      ...(email ? [{ user: `user:${email}`, relation: "owner", object }] : []),
      ...(source.related?.(id, state) ?? []),
    ];
  };
}

/**
 * Takes the advisory lock of each email's memberships through `<type>`'s
 * records (`app:<type>#member` and any `grants`), held until the
 * transaction ends, in the order of the locks' keys, so two drains never
 * wait on each other's.
 */
export async function lockEmails<DB>(
  trx: Kysely<DB>,
  type: string,
  emails: string[],
): Promise<void> {
  if (emails.length === 0) return;
  const { rows } = await sql<{ key: string }>`
    select distinct hashtextextended(${`app:${type}#member@`} || email, 0)::text as key
    from unnest(${emails}::text[]) as email`.execute(trx);
  const keys = rows
    .map((row) => BigInt(row.key))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const lock of keys) {
    await sql`select pg_advisory_xact_lock(${lock.toString()}::bigint)`.execute(
      trx,
    );
  }
}
