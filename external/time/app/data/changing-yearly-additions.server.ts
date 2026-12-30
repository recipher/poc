import type { Author, Result } from "@poc/db";
import { writeThenDrain } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Kysely, Selectable, Transaction } from "kysely";

import type { DB, YearlyAdditions } from "../../db/types.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import {
  isYearlyAmount,
  type YearlyChangePreview,
} from "../lib/yearly-additions.ts";
import { ulid } from "../lib/ulid.ts";
import {
  entitledNow,
  type NewYearlyAddition,
  startsALeaveYear,
  type YearlyAdditionFailure,
} from "./making-yearly-additions.server.ts";
import { rolledBack } from "./switch-effects.server.ts";
import {
  isYearClosed,
  lockedWorkerPolicy,
} from "./types-per-leave-year.server.ts";
import {
  updateYearlyAddition,
  yearlyAdditionOf,
  yearlyAdditionRecord,
  type YearlyAdditionTerms,
} from "./yearly-additions.server.ts";

/** Which Yearly addition, as whoever asks last read it. */
export interface ReadYearlyAddition {
  id: string;
  /** Refused where it has changed since. */
  version: number;
}

/**
 * What to change one to, `amount` in the unit it was made in, which it keeps,
 * as it does its Type and Country: so one may be ended while its Type doesn't
 * count for the Worker, or they're in another Country.
 */
export type YearlyAdditionChange = ReadYearlyAddition &
  Pick<
    NewYearlyAddition,
    "amount" | "firstYearStart" | "lastYearStart" | "reason"
  >;

export type ChangeYearlyAdditionFailure =
  | Exclude<
      YearlyAdditionFailure,
      "countryMoved" | "typeNotCounted" | "wrongUnit"
    >
  | "lastYearEnded"
  | "notFound"
  | "changed";

export type ChangeYearlyAdditionResult = Result<
  void,
  ChangeYearlyAdditionFailure
>;

/** Null where its Type doesn't count per Leave year for the Worker. */
export type PreviewYearlyAdditionChangeResult = Result<
  YearlyChangePreview | null,
  ChangeYearlyAdditionFailure
>;

type Row = Selectable<YearlyAdditions>;

/** The one `asked` for, to change it: under its Worker's lock, for one in use, as last read. */
async function lockedAddition(
  trx: Transaction<DB>,
  { id, version }: ReadYearlyAddition,
) {
  const read = () =>
    trx
      .selectFrom("yearlyAdditions")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirst();
  const found = ulid.test(id) ? await read() : undefined;
  if (!found) return { ok: false, failure: "notFound" } as const;
  const worker = await lockedWorkerPolicy(trx, found.workerId);
  if (!worker) return { ok: false, failure: "workerNotFound" } as const;
  // As it is now that nothing else can be changing it.
  const row = (await read())!;
  return row.version === version
    ? ({ ok: true, value: { row, worker } } as const)
    : ({ ok: false, failure: "changed" } as const);
}

async function change(
  trx: Transaction<DB>,
  author: Author,
  input: YearlyAdditionChange,
  today: string,
): Promise<Result<Row, ChangeYearlyAdditionFailure>> {
  const { amount, firstYearStart, lastYearStart } = input;
  const reason = input.reason.trim();
  if (reason === "") return { ok: false, failure: "noReason" };
  if (lastYearStart === undefined) {
    return { ok: false, failure: "endNotChosen" };
  }
  const found = await lockedAddition(trx, input);
  if (!found.ok) return found;
  const { row, worker } = found.value;
  if (!isYearlyAmount(row.unit, amount)) {
    return { ok: false, failure: "amount" };
  }
  const leaveYears = await worker.leaveYears();
  const startOf = (day: string) =>
    leaveYearHolding(leaveYears, day).bounds.start;
  // One chosen as it was keeps the day it's held by, even one that has ended.
  const keepsFirst = firstYearStart === startOf(row.firstYearStart);
  const keepsLast =
    lastYearStart ===
    (row.lastYearStart === null ? null : startOf(row.lastYearStart));
  if (
    (!keepsFirst && !startsALeaveYear(leaveYears, firstYearStart, today)) ||
    (!keepsLast &&
      lastYearStart !== null &&
      !startsALeaveYear(leaveYears, lastYearStart, today))
  ) {
    return { ok: false, failure: "notALeaveYear" };
  }
  if (lastYearStart !== null && lastYearStart < firstYearStart) {
    return { ok: false, failure: "lastBeforeFirst" };
  }
  const thisYear = startOf(today);
  if (
    !keepsFirst &&
    (firstYearStart < thisYear ||
      (await isYearClosed(trx, row, firstYearStart)))
  ) {
    return { ok: false, failure: "yearEnded" };
  }
  if (!keepsLast && lastYearStart !== null && lastYearStart < thisYear) {
    return { ok: false, failure: "lastYearEnded" };
  }
  const first = keepsFirst ? row.firstYearStart : firstYearStart;
  const last = keepsLast ? row.lastYearStart : lastYearStart;
  await updateYearlyAddition(
    trx,
    row,
    {
      days: amount,
      firstYearStart: first,
      // The first may be held by a day after its Leave year's start: one
      // chosen to end with that Leave year is held by the same day.
      lastYearStart: last !== null && last < first ? first : last,
      reason,
      stopped: false,
    },
    author,
    today,
  );
  return { ok: true, value: row };
}

async function stop(
  trx: Transaction<DB>,
  author: Author,
  asked: ReadYearlyAddition,
  today: string,
): Promise<Result<Row, ChangeYearlyAdditionFailure>> {
  const found = await lockedAddition(trx, asked);
  if (!found.ok) return found;
  const { row } = found.value;
  const { days, firstYearStart, lastYearStart, reason } = yearlyAdditionOf(row);
  const terms: YearlyAdditionTerms = {
    days,
    firstYearStart,
    lastYearStart,
    reason,
    stopped: true,
  };
  await updateYearlyAddition(trx, row, terms, author, today);
  return { ok: true, value: row };
}

type Write = (
  trx: Transaction<DB>,
) => Promise<Result<Row, ChangeYearlyAdditionFailure>>;

const saved = async (
  db: Kysely<DB>,
  write: Write,
): Promise<ChangeYearlyAdditionResult> => {
  const written = await writeThenDrain(db, undefined, write);
  return written.ok ? { ok: true, value: undefined } : written;
};

/** What `write` would bring the Entitlement to, by making it and rolling it back. */
const previewed = (
  db: Kysely<DB>,
  id: string,
  write: Write,
  today: string,
): Promise<PreviewYearlyAdditionChangeResult> =>
  rolledBack(db, async (trx) => {
    const whose = ulid.test(id)
      ? await trx
          .selectFrom("yearlyAdditions")
          .innerJoin(
            "workerCopies",
            "workerCopies.id",
            "yearlyAdditions.workerId",
          )
          .select(["workerId", "typeId"])
          .where("yearlyAdditions.id", "=", id)
          .where("workerCopies.archived", "=", false)
          .executeTakeFirst()
      : undefined;
    const was = whose && (await entitledNow(trx, whose, today));
    const written = await write(trx);
    if (!written.ok) return written;
    const now = await entitledNow(trx, written.value, today);
    return {
      ok: true,
      value:
        was && now
          ? { unit: now.unit, was: was.figures, now: now.figures }
          : null,
    };
  });

/**
 * Changes a Yearly addition (ADR 0124) as `author`, with its Edited Change. It
 * reaches every Leave year that hasn't ended by `today`, and none that has. One
 * that was stopped counts again.
 */
export const changeYearlyAddition = (
  db: Kysely<DB>,
  author: Author,
  input: YearlyAdditionChange,
  today: string,
) => saved(db, (trx) => change(trx, author, input, today));

/** What `changeYearlyAddition` would come to, this Leave year and next. */
export const previewYearlyAdditionChange = (
  db: Kysely<DB>,
  author: Author,
  input: Omit<YearlyAdditionChange, "reason">,
  today: string,
) =>
  previewed(
    db,
    input.id,
    (trx) => change(trx, author, { ...input, reason: "A preview" }, today),
    today,
  );

/** Stops a Yearly addition counting in every Leave year that hasn't ended by `today`, this one too. */
export const stopYearlyAddition = (
  db: Kysely<DB>,
  author: Author,
  asked: ReadYearlyAddition,
  today: string,
) => saved(db, (trx) => stop(trx, author, asked, today));

/** What `stopYearlyAddition` would come to, this Leave year and next. */
export const previewStoppingYearlyAddition = (
  db: Kysely<DB>,
  author: Author,
  asked: ReadYearlyAddition,
  today: string,
) => previewed(db, asked.id, (trx) => stop(trx, author, asked, today), today);

/** A page of the History of the one with `id`, and whose it is, if there's one. */
export async function yearlyAdditionHistory(
  db: Kysely<DB>,
  id: string,
  page?: number,
) {
  const found = await db
    .selectFrom("yearlyAdditions")
    .innerJoin("types", "types.id", "yearlyAdditions.typeId")
    .innerJoin("workerCopies", "workerCopies.id", "yearlyAdditions.workerId")
    .select([
      "yearlyAdditions.workerId",
      "yearlyAdditions.unit",
      "workerCopies.name as workerName",
      "types.name as typeName",
    ])
    .where("yearlyAdditions.id", "=", id)
    .executeTakeFirst();
  if (!found) return undefined;
  const history = await readHistory(db, {
    record: yearlyAdditionRecord,
    id,
    ...(page !== undefined && { page }),
  });
  return { ...found, ...history };
}
