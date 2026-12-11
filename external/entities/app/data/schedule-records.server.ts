// Schedules as `schedules` and `schedule_dates` hold them (ADRs 0057 and
// 0059), and their History, record kind `schedule`, one record for each
// Pay group's Pay period.
import { newId, type Author } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ScheduleState } from "../lib/schedules/generations.ts";
import type { PayPeriod } from "../lib/schedules/pay-periods.ts";
import type { Schedule, ScheduleInput } from "../lib/schedules/schedule.ts";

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
 * `after` the dates it has, none for a Draft that's gone. Its Pay group's
 * lock keeps its versions in order. Announces nothing.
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
  }: {
    payGroupId: string;
    first: string;
    kind: ScheduleChangeKind;
    by: Author;
    reason?: string;
    before: StoredDate[] | null;
    after: StoredDate[] | null;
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
      before: before ? JSON.stringify({ dates: before }) : null,
      after: JSON.stringify(after ? { dates: after } : {}),
      reason: reason ?? null,
    })
    .execute();
}
