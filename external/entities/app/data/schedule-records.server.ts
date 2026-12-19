// Schedules as `schedules` and `schedule_dates` hold them (ADRs 0057 and
// 0059), and their History, record kind `schedule`, one record for each
// Pay group's Pay period.
import { newId, type Author } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ScheduleState } from "../lib/schedules/generations.ts";
import type { PayPeriod } from "../lib/schedules/pay-periods.ts";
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
 * The Pay group `payGroupId`'s Schedules in `state` for the periods whose
 * first days are from `from` to `to`, by first day.
 */
export async function storedSchedules(
  db: Kysely<DB>,
  payGroupId: string,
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
    .where("payGroupId", "=", payGroupId)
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

/** The Pay group `payGroupId`'s Drafts, by period. */
export async function listDraftsIn(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<DraftListing[]> {
  const drafts = await storedSchedules(db, payGroupId, "draft", {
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
 * The Pay group `payGroupId`'s Schedules, Drafts, Live and Superseded,
 * gathered by period, by first day: only the periods that have any.
 */
export async function listSchedulesIn(
  db: Kysely<DB>,
  payGroupId: string,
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
    .where("schedules.payGroupId", "=", payGroupId)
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
 * The Schedules `ids`, of any Pay group and in any state, as the grid
 * shows each: for explaining their moves.
 */
export async function listSchedulesById(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<ListedSchedule[]> {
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
    ])
    .where("schedules.id", "in", ids)
    .execute();
  const dates = await datesOf(db, ids);
  return rows.map((row) => ({
    id: row.id,
    dates: dates.get(row.id) ?? [],
    milestoneSetVersion: row.milestoneSetVersion,
    inputs: {
      milestoneSetVersionId: row.milestoneSetVersionId,
      ...row.structure,
      parties: row.parties,
      workingWeeks: row.workingWeeks,
    },
  }));
}

/**
 * Adds `schedule`, made from `input`, as the Pay group `payGroupId`'s
 * Draft for its period, in the Generation `generationId`. Its id.
 */
export async function insertDraft(
  trx: Transaction<DB>,
  payGroupId: string,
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
      payGroupId,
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

/** Why a Pay group's Schedules can't be approved or discarded now. */
export type PayGroupLockRefusal =
  "notFound" | "payGroupArchived" | "legalEntityArchived";

/**
 * Takes the Pay group `payGroupId`'s row lock in `trx`, which every write
 * of its Schedules holds, so they run one after the other: a refusal for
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
 * Pay group or Legal Entity archived; or its Pay frequency or Period
 * start changed (ADR 0060).
 */
export const discardReasons = {
  discarded: "Discarded",
  matchedLive: "Matched Live",
  payGroupArchived: "Pay group archived",
  legalEntityArchived: "Legal entity archived",
  structureChanged: "Pay frequency or period start changed",
} as const;
export type DiscardReason =
  (typeof discardReasons)[keyof typeof discardReasons];

/**
 * Deletes every Draft of the Pay group `payGroupId`, by `author`, in
 * `trx`, which must hold its row lock, as `discardDrafts` does.
 */
export async function discardEveryDraft(
  trx: Transaction<DB>,
  author: Author,
  payGroupId: string,
  reason: DiscardReason,
) {
  const drafts = (await listSchedulesIn(trx, payGroupId)).flatMap(
    ({ first, draft }) => (draft ? [{ first, ...draft }] : []),
  );
  await discardDrafts(trx, author, payGroupId, drafts, reason);
}

/**
 * Deletes the Pay group `payGroupId`'s Drafts `drafts`, by `author`, in
 * `trx`, which must hold its row lock (`lockPayGroupSchedules`), each
 * with a `discarded` Change from its dates to none, giving `reason`.
 */
export async function discardDrafts(
  trx: Transaction<DB>,
  author: Author,
  payGroupId: string,
  drafts: readonly { id: string; first: string; dates: StoredDate[] }[],
  reason: DiscardReason,
) {
  for (const { id, first, dates } of drafts) {
    await trx.deleteFrom("schedules").where("id", "=", id).execute();
    await addScheduleChange(trx, {
      payGroupId,
      first,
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
 * Adds a Change to the History of the Pay group `payGroupId`'s Schedules
 * for the period starting `first`, record id `<payGroupId>/<first>`, a
 * version on from its last, in `trx`: `before` holds the dates it had,
 * `after` the dates it has, none for a Draft that's gone, each with its
 * version `number` should it be Live or Superseded (none for a Draft's).
 * Its Pay group's lock keeps its versions in order. Announces nothing.
 */
export async function addScheduleChange(
  trx: Transaction<DB>,
  {
    payGroupId,
    first,
    kind,
    by,
    reason,
    before,
    after,
    numbers = {},
  }: {
    payGroupId: string;
    first: string;
    kind: ScheduleChangeKind;
    by: Author;
    reason?: string;
    before: StoredDate[] | null;
    after: StoredDate[] | null;
    /** The version numbers `before` and `after` are, should they be any. */
    numbers?: { before?: number; after?: number };
  },
) {
  const recordId = `${payGroupId}/${first}`;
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
