// Schedules as `schedules` and `schedule_dates` hold them (ADRs 0057 and
// 0059), and their History, record kind `schedule`, one record for each
// Schedule key (ADR 0089): a Cycle's Pay period, or an Off-cycle.
import { newId, type Author } from "@poc/db";
import { sql, type Kysely, type SqlBool, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  ScheduleState,
  StoredParties,
  StoredStructure,
  StoredWorkingWeeks,
} from "../lib/schedules/generations.ts";
import type { PayPeriod } from "../lib/schedules/pay-periods.ts";
import type { PayDateStructure } from "../lib/pay-groups.ts";
import {
  cycleScheduleKeyOf,
  offCycleKeyOf,
  offCycleScheduleKeyOf,
  ownerColumnsOf,
  regularCycleOf,
  scheduleRecordIdOf,
  supplementaryCycleKeyOf,
  type CycleKey,
  type CycleOrOffCycle,
  type OffCycleKey,
  type ScheduleKey,
} from "../lib/schedules/schedule-keys.ts";
import type {
  OffCycleSchedule,
  OffCycleScheduleInputs,
  Schedule,
  ScheduleInput,
  ScheduleInputs,
} from "../lib/schedules/schedule.ts";

/** One Milestone's stored dates: where its gap alone put it and where it landed. */
export interface StoredDate {
  milestone: string;
  gapAlone: string;
  landed: string;
}

/** A stored Schedule, by its id, as the calculation compares one. */
export interface StoredSchedule<Stored = Schedule> {
  id: string;
  schedule: Stored;
}

/**
 * Whether a row of `table` (`schedules` or `generations`) is `of`'s: its
 * Pay group's, and its Supplementary cycle's (none for the Regular cycle)
 * and none of its Off-cycles', or the Off-cycle `of`'s.
 */
export function ofCycle(
  table: "schedules" | "generations",
  of: CycleOrOffCycle,
) {
  const is = (column: string, value: string | null) =>
    sql<SqlBool>`${sql.ref(`${table}.${column}`)} ${value === null ? sql`is null` : sql`= ${value}`}`;
  const { supplementaryCycleId, offCycleId } = ownerColumnsOf(of);
  return sql<SqlBool>`${is("payGroupId", of.payGroupId)} and ${is("offCycleId", offCycleId)} and ${is("supplementaryCycleId", supplementaryCycleId)}`;
}

/**
 * The Off-cycle `offCycle`'s Schedule in `state`, if it has one, as the
 * calculation compares one.
 */
export async function storedOffCycleSchedule(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
  state: ScheduleState,
): Promise<StoredSchedule<OffCycleSchedule> | undefined> {
  const row = await db
    .selectFrom("schedules")
    .select([
      "id",
      "milestoneSetVersionId",
      "structure",
      "parties",
      "workingWeeks",
    ])
    .where(ofCycle("schedules", offCycle))
    .where("state", "=", state)
    .executeTakeFirst();
  if (!row) return undefined;
  const dates = await datesOf(db, [row.id]);
  return {
    id: row.id,
    schedule: {
      dates: (dates.get(row.id) ?? []).map((date) => ({
        ...date,
        movedBecause: [],
      })),
      inputs: offCycleInputsOf(row),
    },
  };
}

/** What a Cycle's stored Schedule was built from, as its row holds it. */
const cycleInputsOf = (row: {
  milestoneSetVersionId: string;
  structure: StoredStructure;
  parties: StoredParties;
  workingWeeks: StoredWorkingWeeks;
}): ScheduleInputs => ({
  milestoneSetVersionId: row.milestoneSetVersionId,
  // A Cycle's row holds its Pay date structure.
  ...(row.structure as PayDateStructure),
  parties: row.parties,
  workingWeeks: row.workingWeeks,
});

/** What an Off-cycle's stored Schedule was built from, as its row holds it. */
const offCycleInputsOf = (row: {
  milestoneSetVersionId: string;
  structure: StoredStructure;
  parties: StoredParties;
  workingWeeks: StoredWorkingWeeks;
}): OffCycleScheduleInputs => ({
  milestoneSetVersionId: row.milestoneSetVersionId,
  // An Off-cycle's row holds its picked Pay date.
  payDate: (row.structure as { payDate: string }).payDate,
  parties: row.parties,
  workingWeeks: row.workingWeeks,
});

/**
 * The Cycle `cycle`'s Schedules in `state` for the periods whose first
 * days are from `from` to `to`, by first day.
 */
export async function storedSchedules(
  db: Kysely<DB>,
  cycle: CycleKey,
  state: ScheduleState,
  { from, to }: { from: string; to: string },
): Promise<Map<string, StoredSchedule>> {
  const rows = await db
    .selectFrom("schedules")
    .select([
      "id",
      "periodFirstDay",
      "periodLastDay",
      "milestoneSetVersionId",
      "structure",
      "parties",
      "workingWeeks",
    ])
    .where(ofCycle("schedules", cycle))
    .where("state", "=", state)
    .where("periodFirstDay", ">=", from)
    .where("periodFirstDay", "<=", to)
    .orderBy("periodFirstDay")
    .execute();
  const dates = await datesOf(
    db,
    rows.map(({ id }) => id),
  );
  // A Cycle's rows have their periods.
  return new Map(
    rows.map((row) => [
      row.periodFirstDay!,
      {
        id: row.id,
        schedule: {
          period: { first: row.periodFirstDay!, last: row.periodLastDay! },
          dates: (dates.get(row.id) ?? []).map((date) => ({
            ...date,
            movedBecause: [],
          })),
          inputs: cycleInputsOf(row),
        },
      },
    ]),
  );
}

/** The dates of the Schedules `ids`, each in its Milestones' order, by id. */
async function datesOf(db: Kysely<DB>, ids: readonly string[]) {
  const byId = new Map<string, StoredDate[]>();
  if (ids.length === 0) return byId;
  const rows = await db
    .selectFrom("scheduleDates")
    .innerJoin("schedules", "schedules.id", "scheduleDates.scheduleId")
    .innerJoin("milestones", (join) =>
      join
        .onRef("milestones.versionId", "=", "schedules.milestoneSetVersionId")
        .onRef("milestones.position", "=", "scheduleDates.position"),
    )
    .select([
      "scheduleDates.scheduleId",
      "milestones.name as milestone",
      "scheduleDates.gapAlone",
      "scheduleDates.landed",
    ])
    .where("scheduleDates.scheduleId", "in", ids)
    .orderBy("scheduleDates.scheduleId")
    .orderBy("scheduleDates.position")
    .execute();
  for (const { scheduleId, ...date } of rows) {
    byId.set(scheduleId, [...(byId.get(scheduleId) ?? []), date]);
  }
  return byId;
}

/** A Draft as the grid shows it: its period and its dates. */
export interface DraftListing extends PayPeriod {
  dates: StoredDate[];
}

/** The Cycle `cycle`'s Drafts, by period. */
export async function listDraftsIn(
  db: Kysely<DB>,
  cycle: CycleKey,
): Promise<DraftListing[]> {
  const drafts = await storedSchedules(db, cycle, "draft", {
    from: "0001-01-01",
    to: "9999-12-31",
  });
  return [...drafts.values()].map(({ schedule }) => ({
    ...schedule.period,
    dates: schedule.dates.map(({ milestone, gapAlone, landed }) => ({
      milestone,
      gapAlone,
      landed,
    })),
  }));
}

/**
 * A stored Schedule as the grid shows it: its id, its dates, the number
 * of the Milestone set version it was built against, and what it was
 * built from.
 */
export interface ListedSchedule<
  Inputs extends ScheduleInputs | OffCycleScheduleInputs = ScheduleInputs,
> {
  id: string;
  dates: StoredDate[];
  milestoneSetVersion: number;
  inputs: Inputs;
}

/** A Live or Superseded Schedule: a version of its period's dates, or its Off-cycle's. */
export interface ListedVersion<
  Inputs extends ScheduleInputs | OffCycleScheduleInputs = ScheduleInputs,
> extends ListedSchedule<Inputs> {
  number: number;
  state: "live" | "superseded";
  approvedAt: Date;
  approvedBy: Author;
}

/**
 * A Pay period that has Schedules: its Draft, if it has one, and its
 * versions, newest first, the first Live should it have any.
 */
export interface PeriodSchedules extends PayPeriod {
  draft: ListedSchedule | undefined;
  versions: ListedVersion[];
}

/**
 * An Off-cycle's Schedules: its Draft, if it has one, and its versions,
 * newest first, the first Live should it have any.
 */
export interface OffCycleSchedules {
  draft: ListedSchedule<OffCycleScheduleInputs> | undefined;
  versions: ListedVersion<OffCycleScheduleInputs>[];
}

/** `of`'s Schedules' rows, by period, then newest first, with their dates. */
async function listedRowsOf(db: Kysely<DB>, of: CycleOrOffCycle) {
  const rows = await db
    .selectFrom("schedules")
    .innerJoin(
      "milestoneSetVersions",
      "milestoneSetVersions.id",
      "schedules.milestoneSetVersionId",
    )
    .select([
      "schedules.id",
      "schedules.periodFirstDay",
      "schedules.periodLastDay",
      "schedules.state",
      "schedules.number",
      "schedules.approvedAt",
      "schedules.approvedBy",
      "schedules.milestoneSetVersionId",
      "milestoneSetVersions.number as milestoneSetVersion",
      "schedules.structure",
      "schedules.parties",
      "schedules.workingWeeks",
    ])
    .where(ofCycle("schedules", of))
    .orderBy("schedules.periodFirstDay")
    .orderBy("schedules.number", (ob) => ob.desc().nullsFirst())
    .execute();
  const dates = await datesOf(
    db,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => ({ ...row, dates: dates.get(row.id) ?? [] }));
}

/**
 * Files `row` as a Draft or a version of `schedules`, its inputs as
 * `inputsOf` reads them.
 */
function file<Inputs extends ScheduleInputs | OffCycleScheduleInputs>(
  schedules: {
    draft: ListedSchedule<Inputs> | undefined;
    versions: ListedVersion<Inputs>[];
  },
  row: Awaited<ReturnType<typeof listedRowsOf>>[number],
  inputs: Inputs,
) {
  const listed: ListedSchedule<Inputs> = {
    id: row.id,
    dates: row.dates,
    milestoneSetVersion: row.milestoneSetVersion,
    inputs,
  };
  if (row.state === "draft") {
    schedules.draft = listed;
  } else {
    schedules.versions.push({
      ...listed,
      number: row.number!,
      state: row.state,
      approvedAt: row.approvedAt!,
      approvedBy: row.approvedBy!,
    });
  }
}

/**
 * The Cycle `cycle`'s Schedules, Drafts, Live and Superseded, gathered by
 * period, by first day: only the periods that have any.
 */
export async function listSchedulesIn(
  db: Kysely<DB>,
  cycle: CycleKey,
): Promise<PeriodSchedules[]> {
  const periods = new Map<string, PeriodSchedules>();
  for (const row of await listedRowsOf(db, cycle)) {
    // A Cycle's rows have their periods.
    const first = row.periodFirstDay!;
    const period = periods.get(first) ?? {
      first,
      last: row.periodLastDay!,
      draft: undefined,
      versions: [],
    };
    periods.set(first, period);
    file(period, row, cycleInputsOf(row));
  }
  return [...periods.values()];
}

/** The Off-cycle `offCycle`'s Schedules, Drafts, Live and Superseded. */
export async function listOffCycleSchedulesIn(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
): Promise<OffCycleSchedules> {
  const schedules: OffCycleSchedules = { draft: undefined, versions: [] };
  for (const row of await listedRowsOf(db, offCycle)) {
    file(schedules, row, offCycleInputsOf(row));
  }
  return schedules;
}

/**
 * The Schedules `ids`, of any Pay group, Cycle or Off-cycle and in any
 * state, as the grid shows each, each with its own shape's inputs: for
 * explaining their moves.
 */
export async function listSchedulesById(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<ListedSchedule<ScheduleInputs | OffCycleScheduleInputs>[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .selectFrom("schedules")
    .innerJoin(
      "milestoneSetVersions",
      "milestoneSetVersions.id",
      "schedules.milestoneSetVersionId",
    )
    .select([
      "schedules.id",
      "schedules.milestoneSetVersionId",
      "milestoneSetVersions.number as milestoneSetVersion",
      "schedules.structure",
      "schedules.parties",
      "schedules.workingWeeks",
      "schedules.offCycleId",
    ])
    .where("schedules.id", "in", ids)
    .execute();
  const dates = await datesOf(db, ids);
  return rows.map((row) => ({
    id: row.id,
    dates: dates.get(row.id) ?? [],
    milestoneSetVersion: row.milestoneSetVersion,
    inputs:
      row.offCycleId === null ? cycleInputsOf(row) : offCycleInputsOf(row),
  }));
}

/**
 * Adds `schedule`, made from `input`, as `of`'s Draft, a Cycle's for its
 * period, in the Generation `generationId`. Its id.
 */
export async function insertDraft(
  trx: Transaction<DB>,
  of: CycleOrOffCycle,
  generationId: string,
  input: Pick<ScheduleInput, "milestoneSetVersion">,
  schedule: Schedule | OffCycleSchedule,
) {
  const id = newId();
  const { milestoneSetVersionId, parties, workingWeeks } = schedule.inputs;
  await trx
    .insertInto("schedules")
    .values({
      id,
      payGroupId: of.payGroupId,
      ...ownerColumnsOf(of),
      periodFirstDay: "period" in schedule ? schedule.period.first : null,
      periodLastDay: "period" in schedule ? schedule.period.last : null,
      state: "draft",
      generationId,
      milestoneSetVersionId,
      structure:
        "period" in schedule
          ? {
              frequency: schedule.inputs.frequency,
              periodStart: schedule.inputs.periodStart,
              rule: schedule.inputs.rule,
            }
          : { payDate: schedule.inputs.payDate },
      parties,
      workingWeeks: JSON.stringify(workingWeeks),
    })
    .execute();
  await trx
    .insertInto("scheduleDates")
    .values(
      schedule.dates.map(({ gapAlone, landed }, position) => ({
        scheduleId: id,
        position,
        side: input.milestoneSetVersion.milestones[position]!.side,
        gapAlone,
        landed,
      })),
    )
    .execute();
  return id;
}

/**
 * The ids of the Pay group `payGroupId`'s rows of `table`, its
 * Supplementary cycles or its Off-cycles, read in `db`, each with whether
 * it's Archived, as added.
 */
function rowsOfPayGroup(
  db: Kysely<DB>,
  table: "supplementaryCycles" | "offCycles",
  payGroupId: string,
) {
  return db
    .selectFrom(table)
    .select(["id", "archived"])
    .where("payGroupId", "=", payGroupId)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
}

/** The Pay date of the Schedule `scheduleId`, where it landed. */
export async function landedPayDateOf(db: Kysely<DB>, scheduleId: string) {
  const { landed } = await db
    .selectFrom("scheduleDates")
    .select("landed")
    .where("scheduleId", "=", scheduleId)
    .where("side", "=", "pay-date")
    .executeTakeFirstOrThrow();
  return landed;
}

/** One of a Pay group's Off-cycles, and whether it's Archived. */
export interface PayGroupOffCycle {
  key: OffCycleKey;
  archived: boolean;
}

/**
 * Every Off-cycle of the Pay group `payGroupId`, read in `db`, Archived
 * or not, as added.
 */
export async function offCyclesOfPayGroup(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<PayGroupOffCycle[]> {
  const rows = await rowsOfPayGroup(db, "offCycles", payGroupId);
  return rows.map(({ id, archived }) => ({
    key: offCycleKeyOf(payGroupId, id),
    archived,
  }));
}

/** One of a Pay group's Cycles, and whether it's an Archived Supplementary cycle. */
export interface PayGroupCycle {
  key: CycleKey;
  archived: boolean;
}

/**
 * Every Cycle of the Pay group `payGroupId`, read in `db`: its Regular
 * cycle, then its Supplementary cycles, Archived or not, as added.
 */
export async function cyclesOfPayGroup(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<PayGroupCycle[]> {
  const rows = await rowsOfPayGroup(db, "supplementaryCycles", payGroupId);
  return [
    { key: regularCycleOf(payGroupId), archived: false },
    ...rows.map(({ id, archived }) => ({
      key: supplementaryCycleKeyOf(payGroupId, id),
      archived,
    })),
  ];
}

/** Why a Pay group's Schedules can't be approved or discarded now. */
export type PayGroupLockRefusal =
  "notFound" | "payGroupArchived" | "legalEntityArchived";

/**
 * Takes the Pay group `payGroupId`'s row lock in `trx`, which every write
 * of its Schedules, whatever their Cycle, holds (ADR 0089), so they run one after the other: a refusal for
 * an unknown Pay group, or one that is, or whose Legal Entity is,
 * Archived.
 */
export async function lockPayGroupSchedules(
  trx: Transaction<DB>,
  payGroupId: string,
): Promise<PayGroupLockRefusal | undefined> {
  await trx
    .selectFrom("payGroups")
    .select("id")
    .where("id", "=", payGroupId)
    .forUpdate()
    .execute();
  // Read once the lock is held, by a statement of its own, so it sees a
  // Legal Entity Archived by the archive it waited on: that leaves the
  // Pay group's row as it was, so the locking read keeps its old view.
  const locked = await trx
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .select([
      "payGroups.archived",
      "legalEntities.archived as legalEntityArchived",
    ])
    .where("payGroups.id", "=", payGroupId)
    .executeTakeFirst();
  if (!locked) return "notFound";
  if (locked.archived) return "payGroupArchived";
  if (locked.legalEntityArchived) return "legalEntityArchived";
  return undefined;
}

/**
 * Why a Draft was discarded, as its `discarded` Change says: chosen and
 * discarded, or found matching its Live Schedule by a Generation; its
 * Pay group or Legal Entity archived; its Supplementary cycle or
 * Off-cycle archived; or its Pay frequency or Period start changed (ADR
 * 0060).
 */
export const discardReasons = {
  discarded: "Discarded",
  matchedLive: "Matched Live",
  payGroupArchived: "Pay group archived",
  legalEntityArchived: "Legal entity archived",
  supplementaryCycleArchived: "Supplementary cycle archived",
  offCycleArchived: "Off-cycle archived",
  structureChanged: "Pay frequency or period start changed",
} as const;
export type DiscardReason =
  (typeof discardReasons)[keyof typeof discardReasons];

/**
 * Deletes every Draft of `of`, a Cycle or an Off-cycle, by `author`, in
 * `trx`, which must hold its Pay group's row lock, as `discardDrafts`
 * does.
 */
export async function discardEveryDraft(
  trx: Transaction<DB>,
  author: Author,
  of: CycleOrOffCycle,
  reason: DiscardReason,
) {
  const drafts =
    of.kind === "off-cycle"
      ? [(await listOffCycleSchedulesIn(trx, of)).draft].flatMap((draft) =>
          draft ? [{ key: offCycleScheduleKeyOf(of), ...draft }] : [],
        )
      : (await listSchedulesIn(trx, of)).flatMap(({ first, draft }) =>
          draft ? [{ key: cycleScheduleKeyOf(of, first), ...draft }] : [],
        );
  await discardDrafts(trx, author, drafts, reason);
}

/**
 * Deletes the Drafts `drafts`, each by its Schedule key, by `author`, in
 * `trx`, which must hold their Pay group's row lock
 * (`lockPayGroupSchedules`), each with a `discarded` Change from its
 * dates to none, giving `reason`.
 */
export async function discardDrafts(
  trx: Transaction<DB>,
  author: Author,
  drafts: readonly { id: string; key: ScheduleKey; dates: StoredDate[] }[],
  reason: DiscardReason,
) {
  for (const { id, key, dates } of drafts) {
    await trx.deleteFrom("schedules").where("id", "=", id).execute();
    await addScheduleChange(trx, {
      key,
      kind: "discarded",
      by: author,
      reason,
      before: dates,
      after: null,
    });
  }
}

/** The kinds of Change a Schedule's History holds. */
export type ScheduleChangeKind = "generated" | "approved" | "discarded";

/** A Schedule's dates as its Changes hold them. */
export const changeDatesOf = ({
  dates,
}: Schedule | OffCycleSchedule): StoredDate[] =>
  dates.map(({ milestone, gapAlone, landed }) => ({
    milestone,
    gapAlone,
    landed,
  }));

/**
 * Adds a Change to the History of the Schedules `key` names, record id
 * `scheduleRecordIdOf(key)`, a version on from its last, in `trx`: `before` holds the dates it had,
 * `after` the dates it has, none for a Draft that's gone, each with its
 * version `number` should it be Live or Superseded (none for a Draft's).
 * Its Pay group's lock keeps its versions in order. Announces nothing.
 */
export async function addScheduleChange(
  trx: Transaction<DB>,
  {
    key,
    kind,
    by,
    reason,
    before,
    after,
    numbers = {},
  }: {
    key: ScheduleKey;
    kind: ScheduleChangeKind;
    by: Author;
    reason?: string;
    before: StoredDate[] | null;
    after: StoredDate[] | null;
    /** The version numbers `before` and `after` are, should they be any. */
    numbers?: { before?: number; after?: number };
  },
) {
  const recordId = scheduleRecordIdOf(key);
  const { last } = await trx
    .selectFrom("history")
    .select((eb) => eb.fn.max("version").as("last"))
    .where("recordKind", "=", "schedule")
    .where("recordId", "=", recordId)
    .executeTakeFirstOrThrow();
  await trx
    .insertInto("history")
    .values({
      id: newId(),
      recordKind: "schedule",
      recordId,
      version: (last ?? 0) + 1,
      kind,
      author: JSON.stringify({ id: by.id, name: by.name, email: by.email }),
      before: before
        ? JSON.stringify({ number: numbers.before, dates: before })
        : null,
      after: JSON.stringify(
        after ? { number: numbers.after, dates: after } : {},
      ),
      reason: reason ?? null,
    })
    .execute();
}
