import {
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
} from "@poc/db";
import {
  sql,
  type ColumnType,
  type Kysely,
  type SelectQueryBuilder,
} from "kysely";

/**
 * What a Change did to its record (ADR 0018): `edited`, never an Event's
 * `changed`. `started` is the start of a History, for a record that existed
 * before History was kept. `removed` is a record a write took out but kept,
 * marked so and never deleted, such as a Milestone a later Schedule version
 * drops from Track's Pay run.
 */
export type ChangeKind =
  "added" | "edited" | "archived" | "restored" | "removed" | "started";

/**
 * The kind of record a History holds Changes to, a name the App chooses
 * (Worker's `worker`, Account's `account`, Holidays' `holiday`) and keeps:
 * its Changes are read back by it (ADR 0027).
 */
export type RecordKind = string;

/** A record's fields as a Change holds them, keyed as the record's fields. */
export type ChangeFields = Record<string, unknown>;

/** One Change in a record's History, as `readHistory` gives it. */
export interface Change {
  /** The Change's own id, a ULID. */
  id: string;
  kind: ChangeKind;
  /** The record's `version` after the write. */
  version: number;
  by: Author;
  /** The write's transaction's time. */
  at: Date;
  /** The changed fields before the write: `null` for `added` and `started`. */
  before: ChangeFields | null;
  /** The changed fields after the write: every field for `added` and `started`. */
  after: ChangeFields;
  /**
   * Why the Change was made, when its Author alone doesn't say, such as
   * `Email change` for an Owner email System moved (ADR 0031). Absent for
   * most Changes.
   */
  reason?: string;
}

/** A page of a record's History. */
export interface ChangesPage {
  /** At most a page's size of Changes, newest first. */
  changes: Change[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the History fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * An App's `history` table, as `historyMigration` creates it: one row per
 * Change, insert-only.
 */
export interface HistoryTable {
  id: string;
  /** The kind of record, such as `worker`. */
  recordKind: RecordKind;
  recordId: string;
  version: number;
  kind: string;
  author: ColumnType<Author, string, never>;
  at: ColumnType<Date, Date | string | undefined, never>;
  before: ColumnType<ChangeFields | null, string | null, never>;
  after: ColumnType<ChangeFields, string, never>;
  /**
   * Why, if the Change says: from `historyReasonMigration`, so absent from
   * a History made before it.
   */
  reason?: ColumnType<string | null, string | null | undefined, never>;
}

interface HistoryDatabase {
  history: HistoryTable;
}

/**
 * An App's database, or a transaction on it, with a `history` table whatever
 * else it holds. Kysely can't infer a generic database type through a
 * `Transaction`, so it takes any and the table is typed inside.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WithHistory = Kysely<any>;

/** A record as a write leaves it: its id and `version`, and its fields. */
export type WrittenRecord = { id: string; version: number } & ChangeFields;

export interface NewChange {
  /** The kind of record, such as `worker`. */
  record: RecordKind;
  kind: ChangeKind;
  by: Author;
  /**
   * Why, when the Author alone doesn't say: `Email change` for an Owner
   * email System moved, say. Only an App whose History has the `reason`
   * column (`historyReasonMigration`) may give one.
   */
  reason?: string;
  /**
   * Whether the Change keeps every field of `after` before and after, not
   * only those whose values differ: for a record whose whole state is the
   * evidence, such as a Timesheet day's (ADR 0080). Only `after`'s fields
   * are kept, so `before` and `after` may give just those.
   */
  whole?: boolean;
  /**
   * The record before the write, every field of it, or `null` for one the
   * write added. Bookkeeping fields are ignored.
   */
  before: ChangeFields | null;
  /**
   * The record as the write left it, every field of it: its `id` and
   * `version` say which record and version the Change is to.
   */
  after: WrittenRecord;
}

/**
 * Fields that are the Change's own, never among what it changed: the
 * record's id, `version` and audit columns.
 */
const isBookkeeping = (field: string) =>
  field === "id" ||
  field === "version" ||
  field.startsWith("created") ||
  field.startsWith("updated");

/**
 * Adds the Change a write made to its record's History, in the write's own
 * transaction `trx`, so it commits with the write or not at all. Call it
 * only for a write that changed something, beside the Event it announces.
 *
 * It works out what changed from the whole record before and after: only
 * the fields whose values differ go in `before` and `after`, and with no
 * `before` (an `added` or `started` Change) every field goes in `after`.
 * Bookkeeping fields (`id`, `version`, `created_*`, `updated_*`) never do.
 * With `whole`, every field of `after` goes in both, changed or not.
 * The Change's time is the transaction's, as the record's `updated_at`.
 *
 * Resolves to the Change's `before`, as it holds it (`null` with no
 * `before`), for the write's Event to carry (ADR 0019).
 */
export async function addChange(
  trx: WithHistory,
  { record, kind, by, reason, whole = false, before, after }: NewChange,
): Promise<ChangeFields | null> {
  const fields = Object.keys(after).filter((field) => !isBookkeeping(field));
  const changed =
    before && !whole
      ? fields.filter(
          (field) =>
            JSON.stringify(before[field]) !== JSON.stringify(after[field]),
        )
      : fields;
  const pick = (from: ChangeFields) =>
    Object.fromEntries(changed.map((field) => [field, from[field] ?? null]));

  // As the jsonb column holds it, so the Event's matches it exactly.
  const changedBefore: ChangeFields | null = before
    ? JSON.parse(JSON.stringify(pick(before)))
    : null;

  await history(trx)
    .insertInto("history")
    .values({
      id: newId(),
      recordKind: record,
      recordId: after.id,
      version: after.version,
      kind,
      author: JSON.stringify({ id: by.id, name: by.name, email: by.email }),
      before: changedBefore ? JSON.stringify(changedBefore) : null,
      after: JSON.stringify(pick(after)),
      ...(reason === undefined ? {} : { reason }),
    })
    .execute();
  return changedBefore;
}

/** Which record a History is of: its kind and its id. */
export interface RecordKey {
  record: RecordKind;
  id: string;
}

/** A Change read from several records' Histories: it says which it's to. */
export interface RecordChange extends Change {
  /** The kind of record the Change is to, such as `pay-group`. */
  record: RecordKind;
  /** The id of the record the Change is to. */
  recordId: string;
}

/** A page of several records' Histories, read as one. */
export interface RecordChangesPage extends Omit<ChangesPage, "changes"> {
  /** At most a page's size of Changes, newest first across the records. */
  changes: RecordChange[];
}

interface Paging {
  page?: number;
  size?: number;
}

/**
 * Page `page` (1 by default) of the History of the `record` with `id`,
 * newest first, `size` (`pageSize` by default) to a page. A page past the
 * end is the last, as the lists' are.
 *
 * Given `records` instead, it reads those records' Histories as one page,
 * such as a record's and those of the records that hang from it: newest
 * first by time, then by Change id, so the Changes one transaction made
 * come newest first too. Each Change says which record it's to.
 */
export function readHistory(
  db: WithHistory,
  options: RecordKey & Paging,
): Promise<ChangesPage>;
export function readHistory(
  db: WithHistory,
  options: { records: RecordKey[] } & Paging,
): Promise<RecordChangesPage>;
export async function readHistory(
  db: WithHistory,
  options: (RecordKey | { records: RecordKey[] }) & Paging,
): Promise<ChangesPage | RecordChangesPage> {
  return "records" in options
    ? readSeveralHistories(db, options)
    : readOneHistory(db, options);
}

/** One record's History, newest first by `version`, as `readHistory` says. */
async function readOneHistory(
  db: WithHistory,
  { record, id, ...paging }: RecordKey & Paging,
): Promise<ChangesPage> {
  const { rows, page, pages } = await readPage(
    db,
    [{ record, id }],
    paging,
    (changes) => changes.orderBy("version", "desc"),
  );
  return {
    changes: rows.map(changeOf),
    page,
    pages,
  };
}

/**
 * Several records' Histories as one, newest first by time and then by
 * Change id, each Change saying which record it's to, as `readHistory`
 * says.
 */
async function readSeveralHistories(
  db: WithHistory,
  { records, ...paging }: { records: RecordKey[] } & Paging,
): Promise<RecordChangesPage> {
  const { rows, page, pages } = await readPage(db, records, paging, (changes) =>
    changes.orderBy("at", "desc").orderBy("id", "desc"),
  );
  return {
    changes: rows.map((row) => ({
      ...changeOf(row),
      record: row.recordKind,
      recordId: row.recordId,
    })),
    page,
    pages,
  };
}

/** The Changes to some records, as `readPage` selects them, to order. */
type HistoryQuery = SelectQueryBuilder<HistoryDatabase, "history", object>;

/**
 * Page `page` (1 by default) of the Changes to `records`, `size`
 * (`pageSize` by default) to a page, in the order `order` gives them: the
 * rows, the page shown, the last for one past the end, and how many pages
 * they fill.
 */
async function readPage(
  db: WithHistory,
  records: RecordKey[],
  { page = 1, size = pageSize }: Paging,
  order: (changes: HistoryQuery) => HistoryQuery,
) {
  const changes = history(db)
    .selectFrom("history")
    .where((eb) =>
      eb.or(
        records.map(({ record, id }) =>
          eb.and([eb("recordKind", "=", record), eb("recordId", "=", id)]),
        ),
      ),
    );
  // Counted first, so a page past the end can show the last instead.
  const { count } = await changes
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow();
  const pages = pagesOf(Number(count), size);
  const shown = shownPage(page, pages);
  const rows = await order(changes)
    .select([
      "id",
      "recordKind",
      "recordId",
      "kind",
      "version",
      "author",
      "at",
      "before",
      "after",
    ])
    // Read through the row as JSON, so a History without the column, made
    // before `historyReasonMigration`, reads as having no reasons.
    .select(sql<string | null>`to_jsonb(history) ->> 'reason'`.as("reason"))
    .limit(size)
    .offset(offsetOf(shown, size))
    .execute();
  return { rows, page: shown, pages };
}

/** A row as `readPage` reads it. */
type HistoryRow = Awaited<ReturnType<typeof readPage>>["rows"][number];

/** The Change a row `readPage` read holds, without which record it's to. */
function changeOf({
  id,
  kind,
  version,
  author,
  at,
  before,
  after,
  reason,
}: HistoryRow): Change {
  return {
    id,
    version,
    at,
    before,
    after,
    kind: kind as ChangeKind,
    by: author,
    ...(reason === null ? {} : { reason }),
  };
}

/** The History, typed whatever else the App's database holds. */
function history(db: WithHistory): Kysely<HistoryDatabase> {
  return db;
}
