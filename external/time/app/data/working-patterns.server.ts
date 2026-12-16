/**
 * A Worker's Working patterns (ADR 0066, 0086): an Approver adds, edits and
 * removes them, each a Change in the pattern's History, and each change
 * Recounts the Worker's counted days from the earliest date it affects,
 * days gone included, in its own transaction (ADR 0066), which also
 * announces `Working pattern added`, `changed` or `removed` by the
 * Approver for the Inbox to tell the Worker (the Recount's own `Time off
 * changed` stay System's). Who may change a Worker's patterns is the
 * caller's to ask first: never their own.
 */
import { newId, type Author, type Result } from "@poc/db";
import {
  type TimeEvent,
  timeSource,
  type WorkingPatternDetail,
  workingPatternDetailTypes,
  type WorkingPatternEvent,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { addChange, type Change, readHistory } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  byDate,
  type PatternProblem,
  patternProblems,
  type WorkingPattern,
} from "../lib/working-patterns.ts";
import { violates } from "./constraints.server.ts";
import { type HeldPattern, workingPatternsOf } from "./held-patterns.server.ts";
import { recountPatternSpan } from "./recount.server.ts";
import { writeOpenAbsence } from "./open-absence.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import {
  type PatternEffectResult,
  type ProposedPatternChange,
  previewPatternChange,
} from "./working-pattern-preview.server.ts";

/** The kind of record a Working pattern's History is of. */
export const workingPatternRecord = "working-pattern";

/** A pattern to add to a Worker's: from a date, its cycle's weeks and lengths. */
export interface NewWorkingPattern {
  workerId: string;
  from: string;
  weeks: number;
  minutes: number[];
}

/** A Worker's pattern with `id` as it's to be after an edit. */
export interface WorkingPatternEdit extends NewWorkingPattern {
  id: string;
}

/**
 * Why a change to a Worker's patterns was refused: Time doesn't hold the
 * Worker (`workerNotFound`), they're Archived (`workerArchived`), they
 * have no such pattern (`notFound`), or the pattern can't be saved
 * (`PatternProblem`).
 */
export type WorkingPatternFailure =
  | "workerNotFound"
  | "workerArchived"
  | "notFound"
  | Exclude<PatternProblem, "noDate">;

/**
 * What a change to a Worker's patterns did: the pattern as it was saved
 * (as it was, for a removal), and how many Time off it Recounted.
 */
export type WorkingPatternResult = Result<
  { pattern: HeldPattern; recounted: number },
  WorkingPatternFailure
>;

/** What Team's Working pattern tab reads and writes of a Worker's patterns. */
export interface WorkingPatternsData {
  /** The Worker's patterns, earliest first. */
  patternsOf(workerId: string): Promise<HeldPattern[]>;
  /** The History of each pattern of `ids`, newest first, by id. */
  historiesOf(ids: readonly string[]): Promise<Record<string, Change[]>>;
  /**
   * Adds a pattern to the Worker's on `today`, by the User, with its
   * Added Change, and Recounts every counted day from its date to the
   * next pattern's. Refused as `WorkingPatternResult` says. Takes the
   * Worker's lock.
   */
  addPattern(
    input: NewWorkingPattern,
    today: string,
  ): Promise<WorkingPatternResult>;
  /**
   * Changes a pattern's date or days on `today`, by the User, with its
   * Edited Change, and Recounts every counted day from the earlier of its
   * old and new dates to the next pattern's after the later.
   */
  editPattern(
    input: WorkingPatternEdit,
    today: string,
  ): Promise<WorkingPatternResult>;
  /**
   * Removes a pattern on `today`, by the User, keeping its History with
   * an Edited Change marking it removed, and Recounts every counted day
   * from its date to the next pattern's under the one before it, or the
   * Working week.
   */
  removePattern(
    input: { id: string; workerId: string },
    today: string,
  ): Promise<WorkingPatternResult>;
  /**
   * What `change` would do on `today`, at `now`, worked out as saving it
   * would and saved nowhere (`previewPatternChange`): refused as saving
   * it would be.
   */
  previewChange(
    change: ProposedPatternChange,
    today: string,
    now?: Date,
  ): Promise<PatternEffectResult>;
}

/** Each route's `WorkingPatternsData`, which the root middleware sets. */
export const workingPatternsDataContext = createContext<WorkingPatternsData>();

/** A pattern's fields as its Changes hold them. */
const changeFields = (pattern: HeldPattern) => ({
  id: pattern.id,
  version: pattern.version,
  workerId: pattern.workerId,
  from: pattern.from,
  weeks: pattern.weeks,
  minutes: pattern.minutes,
});

/** A pattern as its Events carry it. */
const recordOf = ({ id, workerId, from, weeks, minutes }: HeldPattern) => ({
  id,
  workerId,
  from,
  weeks,
  minutes,
});

/**
 * Puts the Event of a change to a pattern in the outbox, in the change's
 * own transaction, after its Recount's: by `author`, with the pattern (as
 * it was, when removed), `before` where the change had one, and how many
 * Time off it Recounted, none included.
 */
const announce = (
  trx: Transaction<DB>,
  kind: keyof typeof workingPatternDetailTypes,
  author: Author,
  detail: Pick<WorkingPatternDetail, "before" | "recounted"> & {
    pattern: HeldPattern;
  },
) =>
  addToOutbox(trx, {
    source: timeSource,
    detailType: workingPatternDetailTypes[kind],
    detail: {
      id: newId(),
      by: author,
      workingPattern: recordOf(detail.pattern),
      ...(detail.before && { before: detail.before }),
      recounted: detail.recounted,
    },
  } satisfies WorkingPatternEvent);

/** The columns a write gives back, as a `HeldPattern`. */
const returned = [
  "id",
  "workerId",
  "fromDate as from",
  "weeks",
  "minutes",
  "version",
] as const;

/**
 * The Worker with `workerId` as a change to their patterns needs them,
 * with their patterns, under their lock, their Open Absence written up to
 * `today` by the calendar as it was; or why it's refused.
 */
async function lockedWorker(
  trx: Transaction<DB>,
  workerId: string,
  today: string,
) {
  await lockWorker(trx, workerId);
  const worker = await trx
    .selectFrom("workerCopies")
    .select(["startDate", "archived"])
    .where("id", "=", workerId)
    .executeTakeFirst();
  if (!worker) return { ok: false, failure: "workerNotFound" } as const;
  if (worker.archived) return { ok: false, failure: "workerArchived" } as const;
  // Before the calendar changes, as for any change to it (ADR 0066).
  await writeOpenAbsence(trx, workerId, today);
  return {
    ok: true,
    startDate: worker.startDate,
    patterns: await workingPatternsOf(trx, workerId),
  } as const;
}

/**
 * What's wrong with `pattern` among `others`, as a failure, if anything:
 * the first problem `patternProblems` finds.
 */
export function problemOf(
  pattern: Pick<WorkingPattern, "from" | "weeks" | "minutes">,
  startDate: string,
  others: readonly HeldPattern[],
) {
  const [problem] = patternProblems(pattern, {
    startDate,
    takenDates: others.map(({ from }) => from),
  });
  if (problem === undefined) return undefined;
  // A date is always given: the action refuses a form without one.
  return {
    ok: false,
    failure: problem === "noDate" ? "beforeStartDate" : problem,
  } as const;
}

/**
 * The first date after `after` another of `others` comes into force:
 * where a Recount from a change at or before `after` stops, if anywhere.
 */
export const nextDate = (others: readonly HeldPattern[], after: string) =>
  byDate(others).find(({ from }) => from > after)?.from ?? null;

/**
 * Time's Working patterns, read and written as `author`, each write
 * draining the outbox to `publisher` once it commits.
 */
export function createWorkingPatternsData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): WorkingPatternsData {
  /** Runs `write` in a transaction, then drains, mapping a taken date. */
  const writing = async (
    write: (trx: Transaction<DB>) => Promise<WorkingPatternResult>,
  ): Promise<WorkingPatternResult> => {
    let result: WorkingPatternResult;
    try {
      result = await db.transaction().execute(write);
    } catch (error) {
      if (violates(error, "working_patterns_worker_id_from_date_key")) {
        return { ok: false, failure: "dateTaken" };
      }
      throw error;
    }
    // Every change announces itself, a Recount of nothing included.
    if (result.ok) await drainAfterWrite(db, publisher);
    return result;
  };

  return {
    patternsOf: (workerId) => workingPatternsOf(db, workerId),

    previewChange: (change, today, now) =>
      previewPatternChange(db, change, today, now),

    async historiesOf(ids) {
      const histories = await Promise.all(
        ids.map(
          async (id) =>
            [
              id,
              (await readHistory(db, { record: workingPatternRecord, id }))
                .changes,
            ] as const,
        ),
      );
      return Object.fromEntries(histories);
    },

    addPattern(input, today) {
      return writing(async (trx) => {
        const worker = await lockedWorker(trx, input.workerId, today);
        if (!worker.ok) return worker;
        const refused = problemOf(input, worker.startDate, worker.patterns);
        if (refused) return refused;
        const pattern = await trx
          .insertInto("workingPatterns")
          .values({
            id: newId(),
            workerId: input.workerId,
            fromDate: input.from,
            weeks: input.weeks,
            minutes: input.minutes,
            createdBy: author,
            updatedBy: author,
          })
          .returning(returned)
          .executeTakeFirstOrThrow();
        await addChange(trx, {
          record: workingPatternRecord,
          kind: "added",
          by: author,
          before: null,
          after: changeFields(pattern),
        });
        const recounted = await recountPatternSpan(trx, {
          workerId: input.workerId,
          from: input.from,
          to: nextDate(worker.patterns, input.from),
          today,
        });
        await announce(trx, "added", author, { pattern, recounted });
        return { ok: true, value: { pattern, recounted } };
      });
    },

    editPattern(input, today) {
      return writing(async (trx) => {
        const worker = await lockedWorker(trx, input.workerId, today);
        if (!worker.ok) return worker;
        const before = worker.patterns.find(({ id }) => id === input.id);
        if (!before) return { ok: false, failure: "notFound" };
        const others = worker.patterns.filter(({ id }) => id !== input.id);
        const refused = problemOf(input, worker.startDate, others);
        if (refused) return refused;
        const pattern = await trx
          .updateTable("workingPatterns")
          .set({
            fromDate: input.from,
            weeks: input.weeks,
            minutes: input.minutes,
            version: sql<number>`version + 1`,
            updatedAt: sql<Date>`now()`,
            updatedBy: author,
          })
          .where("id", "=", input.id)
          .returning(returned)
          .executeTakeFirstOrThrow();
        const changed = await addChange(trx, {
          record: workingPatternRecord,
          kind: "edited",
          by: author,
          before: changeFields(before),
          after: changeFields(pattern),
        });
        const [earlier, later] = [before.from, pattern.from].sort() as [
          string,
          string,
        ];
        const recounted = await recountPatternSpan(trx, {
          workerId: input.workerId,
          from: earlier,
          to: nextDate(others, later),
          today,
        });
        await announce(trx, "changed", author, {
          pattern,
          ...(changed && { before: changed }),
          recounted,
        });
        return { ok: true, value: { pattern, recounted } };
      });
    },

    removePattern({ id, workerId }, today) {
      return writing(async (trx) => {
        const worker = await lockedWorker(trx, workerId, today);
        if (!worker.ok) return worker;
        const pattern = worker.patterns.find((held) => held.id === id);
        if (!pattern) return { ok: false, failure: "notFound" };
        await trx.deleteFrom("workingPatterns").where("id", "=", id).execute();
        // The record is gone; its History keeps every field, and that it
        // was removed, at the version after its last.
        await addChange(trx, {
          record: workingPatternRecord,
          kind: "edited",
          by: author,
          whole: true,
          before: { ...changeFields(pattern), removed: false },
          after: {
            ...changeFields({ ...pattern, version: pattern.version + 1 }),
            removed: true,
          },
        });
        const others = worker.patterns.filter((held) => held.id !== id);
        const recounted = await recountPatternSpan(trx, {
          workerId,
          from: pattern.from,
          to: nextDate(others, pattern.from),
          today,
        });
        // Every field was the removal's to change: `before` holds them all.
        await announce(trx, "removed", author, {
          pattern,
          before: recordOf(pattern),
          recounted,
        });
        return { ok: true, value: { pattern, recounted } };
      });
    },
  };
}
