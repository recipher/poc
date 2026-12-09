import {
  contains,
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  SYSTEM,
  type Author,
  authorOf,
  type Result,
} from "@poc/db";
import {
  emailChangeReason,
  emailChangeRequestDetailTypes,
  type EmailChangeRequestedEvent,
  noteDetailTypes,
  toEmailKey,
  workerDetailTypes,
  workerSource,
  type EmailChangedDetail,
  type EventKind,
  type WorkerEvent,
  type WorkerRecord,
} from "@poc/events";
import {
  writeAndAnnounce,
  type Announced,
  type Publisher,
} from "@poc/events/server";
import type { Asker, Viewable } from "@poc/fga";
import {
  drainTuplesAfterWrite,
  listCache,
  type TupleWriter,
} from "@poc/fga/server";
import {
  readHistory,
  type ChangeKind,
  type ChangesPage,
  type NewChange,
} from "@poc/history";
import {
  sql,
  type ExpressionBuilder,
  type Kysely,
  type Selectable,
  type Transaction,
} from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import { createContext } from "react-router";

import type { AccountCopies, DB, Notes, Workers } from "../../db/types.ts";
import type { NoteInput, WorkerInput } from "./worker-input.server.ts";
import { workerTuples } from "./worker-tuples.server.ts";

/** A Worker as the pages show one: no audit columns. */
export type Worker = Pick<
  Selectable<Workers>,
  | "id"
  | "name"
  | "role"
  | "status"
  | "location"
  | "country"
  | "email"
  | "startDate"
  | "accountId"
  | "archived"
>;

/**
 * The Account a Worker works for, as Worker's Copy of Accounts knows it.
 */
export type WorkerAccount = Pick<
  Selectable<AccountCopies>,
  "id" | "name" | "country" | "archived"
>;

/**
 * A Worker as its pages show one: with its Account, or `null` if it has
 * none or the Copy doesn't know its `accountId`.
 */
export type WorkerWithAccount = Worker & { account: WorkerAccount | null };

/**
 * A page of a Worker's History, with the Accounts its Changes mention, by
 * id, as Worker's Copy knows them now. An Account the Copy doesn't know
 * isn't there.
 */
export interface WorkerChangesPage extends ChangesPage {
  accounts: Record<string, WorkerAccount>;
}

/**
 * A Note about a Worker: its text, its Author as they were when they wrote
 * it, and when that was.
 */
export type WorkerNote = Pick<Selectable<Notes>, "id" | "text" | "at"> & {
  by: Author;
};

/** A page of a Worker's Notes, in the paging shape of its Changes. */
export interface WorkerNotesPage {
  /** At most a page's size of Notes, newest first. */
  notes: WorkerNote[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the Notes fill: at least 1, even when there are none. */
  pages: number;
}

/** An Account a Worker may be assigned to. */
export type AssignableAccount = Pick<Selectable<AccountCopies>, "id" | "name">;

/** A page of Worker's list. */
export interface WorkersPage {
  /** At most a page's size of Workers, by name and then id. */
  workers: WorkerWithAccount[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/** What Worker's loaders read and its actions write, for one request's User. */
export interface WorkerData {
  /**
   * The Workers `asker`'s User may see (ADR 0035): `"all"` for an
   * Administrator, or else the ids FGA lists for `can_view` on `worker`,
   * through Worker's list cache. Throws `FgaUnavailable` when FGA doesn't
   * answer and nothing is cached.
   */
  viewableWorkers(asker: Asker): Promise<Viewable>;
  /**
   * Page `page` (1 by default) of the `visible` Workers (all, or those with
   * the ids) whose name or role contains `query`, ignoring case, by name and
   * then id, `size` (`pageSize` by default) to a page. Everyone visible for
   * a blank query. Leaves Archived Workers out, or, with `archived`, lists
   * only them. A page past the end is the last.
   */
  searchWorkers(
    query: string,
    options: {
      visible: Viewable;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<WorkersPage>;
  /** The Worker with `id`, or `undefined` if there's none. */
  findWorker(id: string | undefined): Promise<WorkerWithAccount | undefined>;
  /**
   * The Accounts in Worker's Copy that `asker`'s User may assign a Worker
   * to, by name: those FGA's ListObjects of `can_add_worker` gives, through
   * Worker's list cache, or every one for an Administrator, leaving out the
   * Archived. Throws `FgaUnavailable` when FGA doesn't answer and nothing is
   * cached.
   */
  listAccounts(asker: Asker): Promise<AssignableAccount[]>;
  /**
   * Adds a Worker with a new id, by the User. `emailTaken` if another Worker
   * has its email, ignoring case. `accountUnavailable` if its Account isn't
   * in the Copy or is Archived.
   */
  addWorker(
    input: WorkerInput,
  ): Promise<Result<Worker, "emailTaken" | "accountUnavailable">>;
  /**
   * Replaces every field of the Worker with `id`, by the User. An edit that
   * changes nothing writes nothing, leaving its last change as it was.
   * `emailTaken` if another Worker has its email, ignoring case. An
   * Archived Worker is read-only. `accountUnavailable` if its Account isn't
   * in the Copy or is Archived, unless it's the one the Worker has already.
   *
   * With `samePerson` (ADR 0042), the email stays as it was, and if
   * `input`'s, trimmed and lowercased, differs, the same transaction adds
   * `Email change requested` from it, by the User, to the outbox, for
   * Settings to start an Email change for the Worker's Owner. Asking is no
   * Change: if only the email differs, the Worker and its History stay as
   * they were.
   */
  editWorker(
    id: string,
    input: WorkerInput,
    options?: { samePerson?: boolean },
  ): Promise<
    Result<
      Worker,
      "notFound" | "archived" | "emailTaken" | "accountUnavailable"
    >
  >;
  /**
   * Archives the Worker with `id`, by the User: it leaves the list but still
   * opens by its id. Archiving an Archived Worker writes nothing.
   */
  archiveWorker(id: string): Promise<Result<Worker, "notFound">>;
  /**
   * Restores the Archived Worker with `id` to the list, by the User.
   * Restoring a Worker that isn't Archived writes nothing.
   */
  restoreWorker(id: string): Promise<Result<Worker, "notFound">>;
  /**
   * Page `page` (1 by default) of the History of the Worker with `id`,
   * newest first, `size` (`pageSize` by default) to a page. A page past the
   * end is the last. Archived Workers keep theirs. With it, each Account its
   * Changes mention that the Copy knows, by its current name.
   */
  listChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<WorkerChangesPage>;
  /**
   * Page `page` (1 by default) of the Notes about the Worker with `id`,
   * newest first, `size` (`pageSize` by default) to a page. A page past the
   * end is the last. Archived Workers keep theirs.
   */
  listNotes(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<WorkerNotesPage>;
  /**
   * Adds a Note about the Worker with `id`, by the User, its Author. In one
   * transaction it checks the Worker is there and isn't Archived, and adds
   * the Note. It's not a Change: it writes no History, and leaves the
   * Worker's `version`, `updatedAt` and `updatedBy` as they were. A Note is
   * never changed or removed, so there's no write that would.
   */
  addNote(
    id: string,
    input: NoteInput,
  ): Promise<Result<WorkerNote, "notFound" | "archived">>;
}

const columns = [
  "id",
  "name",
  "role",
  "status",
  "location",
  "country",
  "email",
  "startDate",
  "accountId",
  "archived",
] as const;

/**
 * The columns a write returns, for its Event: every column but `created_*`.
 */
const writtenColumns = [
  ...columns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** The row a write returns. */
type WrittenWorker = Pick<Selectable<Workers>, (typeof writtenColumns)[number]>;

/**
 * Every Account a page of Worker Changes names, before or after, the
 * Accounts the Copy doesn't know included.
 */
export function accountIdsOf({ changes }: Pick<ChangesPage, "changes">) {
  return [
    ...new Set(
      changes
        .flatMap(({ before, after }) => [before?.accountId, after.accountId])
        .filter((accountId) => typeof accountId === "string"),
    ),
  ];
}

/**
 * Worker's data, read and written as `user`, whom writes record as their
 * Author (`authorOf`).
 *
 * A write that changes something bumps the Worker's `version`, and adds its
 * Change to the History and its Event, carrying the Change's `before`, to
 * the outbox in its own transaction, then, once that commits,
 * drains the outbox to `publisher` (`writeAndAnnounce`). A failed or slow
 * drain is logged and leaves the Event for the sweep: the write still
 * succeeds.
 *
 * A write that changes a Worker's Owner or Account also leaves a row in the
 * tuple outbox, through its trigger, which the write then drains to
 * `writer` (ADR 0034), before publishing its Event, likewise logging a
 * failure and succeeding. The drain clears the cached lists of the User
 * making the write too, so an Account Owner sees a Worker they add at once,
 * even while the Account Copy doesn't know them as its Owner.
 */
export function createWorkerData(
  db: Kysely<DB>,
  user: Author,
  publisher: Publisher,
  writer: TupleWriter,
): WorkerData {
  const author = authorOf(user);

  /** Runs `write` in one transaction, announcing what it changed. */
  const announcing = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) => writeAndAnnounce(db, publisher, write);

  /**
   * `announcing`, draining the tuple outbox before publishing, for a write
   * that may change a Worker's Owner or Account.
   */
  const announcingTuples = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) =>
    writeAndAnnounce(db, publisher, write, {
      beforePublishing: () =>
        drainTuplesAfterWrite(db, writer, workerTuples, {
          clearing: [author.email],
        }),
    });

  /** Workers with their Account from the Copy, if it knows it. */
  const withAccount = () =>
    db.selectFrom("workers").select(columns).select(account);

  return {
    async viewableWorkers(asker) {
      return asker.listViewable("worker", listCache(db));
    },

    async searchWorkers(
      query,
      { visible, archived = false, page = 1, size = pageSize },
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("workers")
        .$if(visible !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${visible}::text[])`),
        )
        .where("archived", "=", archived)
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("name", "ilike", pattern!),
              eb("role", "ilike", pattern!),
            ]),
          ),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const workers = await matching
        .select(columns)
        .select(account)
        .orderBy("name")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { workers, page: shown, pages };
    },

    async findWorker(id) {
      if (id === undefined) return undefined;
      return withAccount().where("id", "=", id).executeTakeFirst();
    },

    async listAccounts(asker) {
      const addable = await asker.listViewable("account", listCache(db), {
        relation: "can_add_worker",
      });
      return db
        .selectFrom("accountCopies")
        .select(["id", "name"])
        .$if(addable !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${addable}::text[])`),
        )
        .where("archived", "=", false)
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async addWorker(input) {
      return emailUnique(() =>
        announcingTuples(
          async (
            trx,
          ): Promise<Announced<Result<Worker, "accountUnavailable">>> => {
            if (!(await mayWorkFor(trx, input.accountId))) {
              return { result: { ok: false, failure: "accountUnavailable" } };
            }
            const worker = await trx
              .insertInto("workers")
              .values({
                id: newId(),
                ...input,
                createdBy: author,
                updatedBy: author,
              })
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            return {
              result: { ok: true, value: toWorker(worker) },
              announce: announcementBy(author, "added", worker),
              change: newChange(author, "added", null, worker),
            };
          },
        ),
      );
    },

    async editWorker(id, submitted, { samePerson = false } = {}) {
      return emailUnique(() =>
        announcingTuples(
          async (
            trx,
          ): Promise<
            Announced<
              Result<Worker, "notFound" | "archived" | "accountUnavailable">
            >
          > => {
            const current = await trx
              .selectFrom("workers")
              .select(columns)
              .where("id", "=", id)
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { result: { ok: false, failure: "notFound" } };
            if (current.archived) {
              return { result: { ok: false, failure: "archived" } };
            }
            const input = samePerson
              ? { ...submitted, email: current.email }
              : submitted;
            const alsoAnnounce =
              samePerson &&
              toEmailKey(submitted.email) !== toEmailKey(current.email)
                ? [emailChangeRequest(author, current, submitted.email)]
                : [];
            if (sameFields(current, input)) {
              return { result: { ok: true, value: current }, alsoAnnounce };
            }
            if (!(await mayWorkFor(trx, input.accountId, current))) {
              return { result: { ok: false, failure: "accountUnavailable" } };
            }

            const worker = await trx
              .updateTable("workers")
              .set({ ...input, ...changeBy(author) })
              .where("id", "=", id)
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            return {
              result: { ok: true, value: toWorker(worker) },
              announce: announcementBy(author, "changed", worker),
              change: newChange(author, "edited", current, worker),
              alsoAnnounce,
            };
          },
        ),
      );
    },

    async archiveWorker(id) {
      return setArchived(id, true);
    },

    async restoreWorker(id) {
      return setArchived(id, false);
    },

    async listChanges(id, { page, size } = {}) {
      const shown = await readHistory(db, {
        record: "worker",
        id,
        page,
        size,
      });
      const ids = accountIdsOf(shown);
      const known =
        ids.length === 0
          ? []
          : await db
              .selectFrom("accountCopies")
              .select(["id", "name", "country", "archived"])
              .where("id", "in", ids)
              .execute();
      return {
        ...shown,
        accounts: Object.fromEntries(known.map((a) => [a.id, a])),
      };
    },

    async listNotes(id, { page = 1, size = pageSize } = {}) {
      const about = db.selectFrom("notes").where("workerId", "=", id);
      // Counted first, so a page past the end can show the last instead.
      const { count } = await about
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const notes = await about
        .select(noteColumns)
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { notes: notes.map(toNote), page: shown, pages };
    },

    async addNote(id, { text }) {
      // Its Event joins the outbox in the Note's own transaction, so it goes
      // out only once the Note is in. It's no Change: no History, no bump.
      return announcing(
        async (
          trx,
        ): Promise<Announced<Result<WorkerNote, "notFound" | "archived">>> => {
          // Shared, so an Archive waits for the Note, and the Note for it.
          const worker = await trx
            .selectFrom("workers")
            .select("archived")
            .where("id", "=", id)
            .forShare()
            .executeTakeFirst();
          if (!worker) return { result: { ok: false, failure: "notFound" } };
          if (worker.archived) {
            return { result: { ok: false, failure: "archived" } };
          }
          const note = await trx
            .insertInto("notes")
            .values({ id: newId(), workerId: id, text, author })
            .returning(noteColumns)
            .executeTakeFirstOrThrow();
          return {
            result: { ok: true, value: toNote(note) },
            announce: {
              source: workerSource,
              detailType: noteDetailTypes.workerNoteAdded,
              detail: { id: note.id, by: author, worker: id },
            },
          };
        },
      );
    },
  };

  /** Archives or restores the Worker with `id`, writing only a change. */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<Worker, "notFound">> {
    return announcing(
      async (trx): Promise<Announced<Result<Worker, "notFound">>> => {
        const current = await trx
          .selectFrom("workers")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: { ok: false, failure: "notFound" } };
        if (current.archived === archived) {
          return { result: { ok: true, value: current } };
        }

        const worker = await trx
          .updateTable("workers")
          .set({ archived, ...changeBy(author) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        const kind = archived ? "archived" : "restored";
        return {
          result: { ok: true, value: toWorker(worker) },
          announce: announcementBy(author, kind, worker),
          change: newChange(author, kind, current, worker),
        };
      },
    );
  }
}

/**
 * Moves every Worker whose email, trimmed and lowercased, is `from` to `to`,
 * for Settings' `Email changed` (ADR 0031). Each move is Worker's normal
 * write, by System: in its own transaction it bumps the Worker's `version`,
 * adds an `edited` Change by System, its `reason` the Email change, to the
 * History, and `Worker changed` to the outbox, then drains it to
 * `publisher`. Archived Workers move too, and stay Archived.
 *
 * A Worker no longer on `from` when its turn comes is left alone, so a
 * duplicate or stale Event changes nothing.
 *
 * Each move drains the tuple outbox its trigger filled to `writer` (ADR
 * 0034) before publishing its Event, logging a failure.
 *
 * Where another Worker already has `to` (one whose User Access never made,
 * which the User now takes over: ADR 0031's consequences), the Worker stays
 * on `from`, since two Workers can't share an email (`workers_email_key`)
 * and no retry would change that. It logs a warning naming both, for an
 * Administrator to settle, and the Event succeeds.
 */
export async function moveWorkerEmail(
  db: Kysely<DB>,
  publisher: Publisher,
  writer: TupleWriter,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
): Promise<void> {
  if (from === to) return;
  const matching = await db
    .selectFrom("workers")
    .select("id")
    .where(sql<string>`lower(trim(email))`, "=", from)
    .orderBy("id")
    .execute();
  for (const { id } of matching) {
    await writeAndAnnounce(
      db,
      publisher,
      async (trx): Promise<Announced<void>> => {
        const current = await trx
          .selectFrom("workers")
          .select(columns)
          .where("id", "=", id)
          .where(sql<string>`lower(trim(email))`, "=", from)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: undefined };
        const holder = await trx
          .selectFrom("workers")
          .select("id")
          .where(sql<string>`lower(email)`, "=", to)
          .where("id", "!=", id)
          .executeTakeFirst();
        if (holder) {
          console.warn(
            `Left Worker ${id} on its old email for an Email change: Worker ${holder.id} already has the new one`,
          );
          return { result: undefined };
        }
        const worker = await trx
          .updateTable("workers")
          .set({ email: to, ...changeBy(SYSTEM) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        return {
          result: undefined,
          announce: announcementBy(SYSTEM, "changed", worker),
          change: {
            ...newChange(SYSTEM, "edited", current, worker),
            reason: emailChangeReason,
          },
        };
      },
      {
        beforePublishing: () => drainTuplesAfterWrite(db, writer, workerTuples),
      },
    );
  }
}

/** The columns a Note is read with. */
const noteColumns = ["id", "text", "author", "at"] as const;

/** A Note as the pages show it, from its row. */
function toNote({
  author,
  ...note
}: Pick<Selectable<Notes>, (typeof noteColumns)[number]>): WorkerNote {
  return { ...note, by: authorOf(author) };
}

/** What every real change by `author` sets besides its fields. */
function changeBy(author: Author) {
  return {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };
}

/** The Event of `kind` by `author` announcing `worker`, as the write left it. */
function announcementBy(
  author: Author,
  kind: EventKind,
  worker: WrittenWorker,
): WorkerEvent {
  return {
    source: workerSource,
    detailType: workerDetailTypes[kind],
    detail: { id: newId(), by: author, worker: toWorkerRecord(worker) },
  };
}

/**
 * `Email change requested` (ADR 0042), by `author`, for the Owner of
 * `worker` to move to `newEmail`.
 */
function emailChangeRequest(
  author: Author,
  worker: Worker,
  newEmail: string,
): EmailChangeRequestedEvent {
  return {
    source: workerSource,
    detailType: emailChangeRequestDetailTypes.emailChangeRequested,
    detail: {
      id: newId(),
      record: { kind: "worker", id: worker.id },
      oldEmail: worker.email,
      newEmail,
      by: author,
    },
  };
}

/**
 * The Change of `kind` to `worker` by `author`, for `writeAndAnnounce` to
 * add to its History: `before` is the Worker as it was, `null` for one just
 * added.
 */
function newChange(
  author: Author,
  kind: ChangeKind,
  before: Worker | null,
  worker: WrittenWorker,
): NewChange {
  return { record: "worker", kind, by: author, before, after: worker };
}

/** A Worker's Account from the Copy, or `null` if it doesn't know it. */
function account(eb: ExpressionBuilder<DB, "workers">) {
  return jsonObjectFrom(
    eb
      .selectFrom("accountCopies")
      .select(["id", "name", "country", "archived"])
      .whereRef("accountCopies.id", "=", "workers.accountId"),
  ).as("account");
}

/** A Worker as a page shows it, from the row a write returned. */
function toWorker(worker: WrittenWorker): Worker {
  return Object.fromEntries(
    columns.map((column) => [column, worker[column]]),
  ) as Worker;
}

/** A Worker as its Events carry it. */
function toWorkerRecord({ updatedAt, ...worker }: WrittenWorker): WorkerRecord {
  return { ...worker, updatedAt: updatedAt.toISOString() };
}

/**
 * Whether a Worker may be assigned to the Account with `accountId`: none, the
 * one it has already (though Archived or unknown since), or one in the Copy
 * that isn't Archived.
 */
async function mayWorkFor(
  trx: Transaction<DB>,
  accountId: string | null,
  current?: Worker,
) {
  if (accountId === null || accountId === current?.accountId) return true;
  const account = await trx
    .selectFrom("accountCopies")
    .select("id")
    .where("id", "=", accountId)
    .where("archived", "=", false)
    .executeTakeFirst();
  return account !== undefined;
}

/** Whether `input` would leave every field of `worker` as it is. */
function sameFields(worker: Worker, input: WorkerInput) {
  return (Object.keys(input) as (keyof WorkerInput)[]).every(
    (field) => worker[field] === input[field],
  );
}

/**
 * Runs `write`, turning a clash on `workers_email_key`, the unique index on
 * `lower(email)`, into `emailTaken`. The index decides, so two Users saving
 * the same email at once can't both have it.
 */
async function emailUnique<T>(
  write: () => Promise<T>,
): Promise<T | { ok: false; failure: "emailTaken" }> {
  try {
    return await write();
  } catch (error) {
    if (isEmailTaken(error)) return { ok: false, failure: "emailTaken" };
    throw error;
  }
}

function isEmailTaken(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === "workers_email_key"
  );
}

/**
 * The request's `WorkerData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const workerDataContext = createContext<WorkerData>();
