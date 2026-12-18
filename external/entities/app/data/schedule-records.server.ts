// Schedules as `schedules` and `schedule_dates` hold them (ADRs 0057 and
// 0059), and their History, record kind `schedule`, one record for each
// Schedule key (ADR 0089): a Cycle's Pay period.
import { newId, type Author } from "@poc/db";
import { sql, type Kysely, type SqlBool, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ScheduleState } from "../lib/schedules/generations.ts";
import type { PayPeriod } from "../lib/schedules/pay-periods.ts";
import {
  regularCycleOf,
  scheduleRecordIdOf,
  supplementaryCycleIdOf,
  supplementaryCycleKeyOf,
  type CycleKey,
  type ScheduleKey,
} from "../lib/schedules/schedule-keys.ts";
import type {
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
export interface StoredSchedule {
  id: string;
  schedule: Schedule;
}

/**
 * Whether a row of `table` (`schedules` or `generations`) is the Cycle
 * `cycle`'s: its Pay group's, and its Supplementary cycle's, none for the
 * Regular cycle.
 */
export function ofCycle(table: "schedules" | "generations", cycle: CycleKey) {
  const cycleId = supplementaryCycleIdOf(cycle);
  return sql<SqlBool>`${sql.ref(`${table}.payGroupId`)} = ${cycle.payGroupId} and ${sql.ref(`${table}.supplementaryCycleId`)} ${cycleId === null ? sql`is null` : sql`= ${cycleId}`}`;
}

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
  return new Map(
    rows.map((row) => [
      row.periodFirstDay,
      {
        id: row.id,
        schedule: {
          period: { first: row.periodFirstDay, last: row.periodLastDay },
          dates: (dates.get(row.id) ?? []).map((date) => ({
            ...date,
            movedBecause: [],
          })),
          inputs: {
            milestoneSetVersionId: row.milestoneSetVersionId,
            ...row.structure,
            parties: row.parties,
            workingWeeks: row.workingWeeks,
          },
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
export interface ListedSchedule {
  id: string;
  dates: StoredDate[];
  milestoneSetVersion: number;
  inputs: ScheduleInputs;
}

/** A Live or Superseded Schedule: a version of its period's dates. */
export interface ListedVersion extends ListedSchedule {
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
 * The Cycle `cycle`'s Schedules, Drafts, Live and Superseded, gathered by
 * period, by first day: only the periods that have any.
 */
export async function listSchedulesIn(
  db: Kysely<DB>,
  cycle: CycleKey,
): Promise<PeriodSchedules[]> {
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
    .where(ofCycle("schedules", cycle))
    .orderBy("schedules.periodFirstDay")
    .orderBy("schedules.number", (ob) => ob.desc().nullsFirst())
    .execute();
  const dates = await datesOf(
    db,
    rows.map(({ id }) => id),
  );
  const periods = new Map<string, PeriodSchedules>();
  for (const row of rows) {
    const period = periods.get(row.periodFirstDay) ?? {
      first: row.periodFirstDay,
      last: row.periodLastDay,
      draft: undefined,
      versions: [],
    };
    periods.set(row.periodFirstDay, period);
    const listed: ListedSchedule = {
      id: row.id,
      dates: dates.get(row.id) ?? [],
      milestoneSetVersion: row.milestoneSetVersion,
      inputs: {
        milestoneSetVersionId: row.milestoneSetVersionId,
        ...row.structure,
        parties: row.parties,
        workingWeeks: row.workingWeeks,
      },
    };
    if (row.state === "draft") {
      period.draft = listed;
    } else {
      period.versions.push({
        ...listed,
        number: row.number!,
        state: row.state,
        approvedAt: row.approvedAt!,
        approvedBy: row.approvedBy!,
      });
    }
  }
  return [...periods.values()];
}

/**
 * Adds `schedule`, made from `input`, as the Cycle `cycle`'s Draft for its
 * period, in the Generation `generationId`. Its id.
 */
export async function insertDraft(
  trx: Transaction<DB>,
  cycle: CycleKey,
  generationId: string,
  input: ScheduleInput,
  schedule: Schedule,
) {
  const id = newId();
  const { milestoneSetVersionId, frequency, periodStart, rule, ...inputs } =
    schedule.inputs;
  await trx
    .insertInto("schedules")
    .values({
      id,
      payGroupId: cycle.payGroupId,
      supplementaryCycleId: supplementaryCycleIdOf(cycle),
      periodFirstDay: schedule.period.first,
      periodLastDay: schedule.period.last,
      state: "draft",
      generationId,
      milestoneSetVersionId,
      structure: { frequency, periodStart, rule },
      parties: inputs.parties,
      workingWeeks: JSON.stringify(inputs.workingWeeks),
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
  const rows = await db
    .selectFrom("supplementaryCycles")
    .select(["id", "archived"])
    .where("payGroupId", "=", payGroupId)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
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
 * Pay group or Legal Entity archived; its Supplementary cycle archived;
 * or its Pay frequency or Period start changed (ADR 0060).
 */
export const discardReasons = {
  discarded: "Discarded",
  matchedLive: "Matched Live",
  payGroupArchived: "Pay group archived",
  legalEntityArchived: "Legal entity archived",
  supplementaryCycleArchived: "Supplementary cycle archived",
  structureChanged: "Pay frequency or period start changed",
} as const;
export type DiscardReason =
  (typeof discardReasons)[keyof typeof discardReasons];

/**
 * Deletes every Draft of the Cycle `cycle`, by `author`, in `trx`, which
 * must hold its Pay group's row lock, as `discardDrafts` does.
 */
export async function discardEveryDraft(
  trx: Transaction<DB>,
  author: Author,
  cycle: CycleKey,
  reason: DiscardReason,
) {
  const drafts = (await listSchedulesIn(trx, cycle)).flatMap(
    ({ first, draft }) => (draft ? [{ key: { cycle, first }, ...draft }] : []),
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
export const changeDatesOf = ({ dates }: Schedule): StoredDate[] =>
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
