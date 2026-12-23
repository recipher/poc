// A Pay run's Notes (`pay_run_notes`): read newest first, and added, each
// announced once it commits. Who may read or add one is
// `createTrackData`'s to decide: these only read and write.
import { type Author, newId } from "@poc/db";
import type { TrackEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import type { Kysely, Selectable } from "kysely";

import type { DB, PayRunNotes } from "../../db/types.ts";
import { announceNoteAdded } from "./track-events.server.ts";

/** A Note an Administrator keeps on a Pay run: never changed or removed. */
export interface PayRunNote {
  id: string;
  /** Plain text, trimmed, its line breaks kept. */
  text: string;
  /** Who wrote it, as they were then. */
  by: Author;
  /** When it was written. */
  at: Date;
}

/** What adding a Note did: added it, or why not. */
export type AddedNote =
  | { ok: true; note: PayRunNote }
  | { ok: false; failure: "notPermitted" | "notFound" };

/** The Notes on the Pay run `id`, newest first, or `undefined` for none. */
export async function listNotes(
  db: Kysely<DB>,
  id: string,
): Promise<PayRunNote[] | undefined> {
  if (!(await holdsPayRun(db, id))) return undefined;
  const notes = await db
    .selectFrom("payRunNotes")
    .select(noteColumns)
    .where("payRunId", "=", id)
    .orderBy("at", "desc")
    .orderBy("id", "desc")
    .execute();
  return notes.map(toNote);
}

/**
 * Adds a Note of `text` to the Pay run `id` as `author`, then drains its
 * Event to `publisher`.
 */
export async function addNote(
  db: Kysely<DB>,
  { author, publisher }: { author: Author; publisher: Publisher<TrackEvent> },
  id: string,
  text: string,
): Promise<AddedNote> {
  if (!(await holdsPayRun(db, id))) return { ok: false, failure: "notFound" };
  const note = await db.transaction().execute(async (trx) => {
    const note = await trx
      .insertInto("payRunNotes")
      .values({ id: newId(), payRunId: id, text, author })
      .returning(noteColumns)
      .executeTakeFirstOrThrow();
    await announceNoteAdded(trx, { id: note.id, by: author, payRunId: id });
    return note;
  });
  await drainAfterWrite(db, publisher);
  return { ok: true, note: toNote(note) };
}

async function holdsPayRun(db: Kysely<DB>, id: string): Promise<boolean> {
  const payRun = await db
    .selectFrom("payRuns")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  return payRun !== undefined;
}

const noteColumns = ["id", "text", "author", "at"] as const;

/** A Note as the pages show it, from its row. */
function toNote({
  author,
  ...note
}: Pick<Selectable<PayRunNotes>, (typeof noteColumns)[number]>): PayRunNote {
  return { ...note, by: author };
}
