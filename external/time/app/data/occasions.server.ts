/**
 * A Worker's Occasions (ADR 0103): made in the same write as their first
 * Time off, each with its whole setting fixed, and read with what they
 * count. No Event ever names one, nor does its Time off's History.
 */
import { newId, type Author } from "@poc/db";
import { addChange, readHistory } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { OccasionChange } from "../lib/occasion-history.ts";
import type {
  FixedOccasionSetting,
  OccasionAdjustment,
  OccasionShown,
} from "../lib/occasions.ts";
import { casesOf } from "../lib/cases.ts";
import { type DeadlineKind, deadlineFrom } from "../lib/deadlines.ts";
import {
  type Counting,
  countsEveryDay,
  type OccasionSetting,
  type WindowCloseUnit,
} from "../lib/policies.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import type { IsoWeekday } from "../lib/days.ts";
import { fullTimeWeekOf } from "../lib/pro-rating.ts";
import { type CountedDay, standingStates } from "../lib/time-off.ts";

/** The record kind of an Occasion's History. */
export const occasionRecord = "occasion";

/**
 * What new Time off of a Type counted per Occasion is for: one of its
 * Worker's Occasions of that Type, or a new one, made with it.
 */
export interface OccasionChoice {
  occasionId?: string;
  /** With its Case's name, where the Worker's Policy lists any for the Type. */
  newOccasion?: { date: string; caseName?: string };
}

/**
 * Why Time off is refused by what it's for: its Type counts per Occasion
 * and none is given (`occasionNeeded`), or doesn't and one is
 * (`notPerOccasion`), as an Occasion takes no more once its Type counts
 * another way; the Worker has no such Occasion of that Type
 * (`occasionNotFound`); or a new one says no Case where the Policy lists
 * them (`caseNeeded`), or one it doesn't list, or no longer does
 * (`caseNotFound`).
 */
export type OccasionFailure =
  | "occasionNeeded"
  | "notPerOccasion"
  | "occasionNotFound"
  | "caseNeeded"
  | "caseNotFound";

/** Why `choice` doesn't fit a Type counted as `counting`, or nothing. */
export function occasionProblem(
  counting: Counting,
  { occasionId, newOccasion }: OccasionChoice,
): Exclude<OccasionFailure, "occasionNotFound"> | undefined {
  const given = occasionId !== undefined || newOccasion !== undefined;
  if (counting.per !== "occasion") return given ? "notPerOccasion" : undefined;
  if (!given) return "occasionNeeded";
  if (occasionId !== undefined) return undefined;
  const caseName = newOccasion?.caseName;
  const cases = casesOf(counting.gives);
  if (cases && caseName === undefined) return "caseNeeded";
  return caseName === undefined || cases?.some(({ name }) => name === caseName)
    ? undefined
    : "caseNotFound";
}

const occasionColumns = [
  "id",
  "typeId",
  "date",
  "unit",
  "allowance",
  "allowanceMinutes",
  "proRate",
  "fullTimeWeekDays",
  "fullTimeWeekMinutes",
  "deadlineBy",
  "deadlineCount",
  "deadlineUnit",
  "mostBlocks",
  "caseName",
] as const;

/** The setting an Occasion fixed, its Allowance in hours in minutes. */
const settingOf = (row: {
  unit: FixedOccasionSetting["unit"];
  allowance: string | null;
  allowanceMinutes: number | null;
  proRate: boolean;
  fullTimeWeekDays: number;
  fullTimeWeekMinutes: number;
  deadlineBy: DeadlineKind | null;
  deadlineCount: number | null;
  deadlineUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
  caseName: string | null;
}): FixedOccasionSetting => ({
  ...(row.caseName !== null && { caseName: row.caseName }),
  unit: row.unit,
  proRate: row.proRate,
  gives: {
    allowance:
      row.unit === "hours"
        ? row.allowanceMinutes
        : row.allowance === null
          ? null
          : Number(row.allowance),
    deadline: deadlineFrom(row.deadlineBy, row.deadlineCount, row.deadlineUnit),
    mostBlocks: row.mostBlocks,
  },
  fullTimeWeek: {
    days: row.fullTimeWeekDays,
    minutes: row.fullTimeWeekMinutes,
  },
});

/**
 * The settings a new Occasion may fix: for each of its Type's Cases, in
 * order, or its one amount alone, as `counting` has them in `policy`, the
 * Worker's Effective Policy, today, never pro-rated in weeks or calendar
 * days, and the Policy's Full-time week, or where it sets none the Worker's
 * `workingWeek` at its Standard day.
 */
export function settingsToFix(
  { unit, proRate, gives }: OccasionSetting,
  { fullTimeWeek, standardDay }: EffectivePolicy,
  workingWeek: readonly IsoWeekday[],
): FixedOccasionSetting[] {
  const shared = {
    unit,
    proRate: proRate && !countsEveryDay(unit),
    fullTimeWeek: fullTimeWeekOf(
      fullTimeWeek.fullTimeWeek,
      workingWeek,
      standardDay.minutes,
    ),
  };
  return "cases" in gives
    ? gives.cases.map(({ name, ...amount }) => ({
        caseName: name,
        ...shared,
        gives: amount,
      }))
    : [{ ...shared, gives }];
}

/**
 * The setting the Worker with `workerId`'s Occasion with `id` fixed, locked
 * in `trx`; none when they have no such Occasion.
 */
export async function lockedOccasionSetting(
  trx: Transaction<DB>,
  { id, workerId }: { id: string; workerId: string },
): Promise<FixedOccasionSetting | undefined> {
  const row = await trx
    .selectFrom("occasions")
    .select(occasionColumns)
    .where("id", "=", id)
    .where("workerId", "=", workerId)
    .forUpdate()
    .executeTakeFirst();
  return row && settingOf(row);
}

/** What `occasionAdjustmentOf` reads. */
export const occasionAdjustmentColumns = [
  "occasionAdjustments.id",
  "occasionAdjustments.occasionId",
  "occasionAdjustments.amount",
  "occasionAdjustments.amountMinutes",
  "occasionAdjustments.reason",
  "occasionAdjustments.madeAt",
  "occasionAdjustments.madeBy",
] as const;

/** An Adjustment to an Occasion from its row, in hours in minutes. */
export const occasionAdjustmentOf = (row: {
  id: string;
  amount: string | null;
  amountMinutes: number | null;
  reason: string;
  madeAt: Date;
  madeBy: Author;
}): OccasionAdjustment => ({
  id: row.id,
  amount: row.amountMinutes ?? Number(row.amount),
  reason: row.reason,
  madeAt: row.madeAt.toISOString(),
  madeBy: row.madeBy,
});

/**
 * The setting of the Occasion Time off of the Worker with `workerId` and
 * the Type with `typeId` is for, in `trx`: the one it fixed, locked, for
 * `occasionId`; for a new one, that of `fresh`, today's, its Case is; none
 * when they have no such Occasion of that Type.
 */
export async function settingFor(
  trx: Transaction<DB>,
  { workerId, typeId }: { workerId: string; typeId: string },
  { occasionId, newOccasion }: OccasionChoice,
  fresh: readonly FixedOccasionSetting[],
): Promise<FixedOccasionSetting | undefined> {
  if (occasionId === undefined) {
    return fresh.find(({ caseName }) => caseName === newOccasion?.caseName);
  }
  const row = await trx
    .selectFrom("occasions")
    .select(occasionColumns)
    .where("id", "=", occasionId)
    .where("workerId", "=", workerId)
    .where("typeId", "=", typeId)
    .forUpdate()
    .executeTakeFirst();
  return row && settingOf(row);
}

/**
 * The id of the Occasion the Worker with `workerId`'s new Time off is for:
 * the one it gives, or a new one made by `author` with `setting` as its
 * own and its Added Change. Call it in the write that adds the Time off,
 * once nothing refuses it, so none is ever made alone.
 */
export async function occasionFor(
  trx: Transaction<DB>,
  author: Author,
  workerId: string,
  { typeId, occasionId, newOccasion }: OccasionChoice & { typeId: string },
  setting: FixedOccasionSetting,
): Promise<string> {
  if (occasionId !== undefined) return occasionId;
  const { date } = newOccasion!;
  const { unit, proRate, gives, fullTimeWeek, caseName = null } = setting;
  const row = await trx
    .insertInto("occasions")
    .values({
      id: newId(),
      workerId,
      typeId,
      date,
      unit,
      ...(unit === "hours"
        ? { allowanceMinutes: gives.allowance }
        : {
            allowance:
              gives.allowance === null ? null : String(gives.allowance),
          }),
      proRate,
      fullTimeWeekDays: fullTimeWeek.days,
      fullTimeWeekMinutes: fullTimeWeek.minutes,
      deadlineBy: gives.deadline?.by ?? null,
      deadlineCount: gives.deadline?.count ?? null,
      deadlineUnit: gives.deadline?.unit ?? null,
      mostBlocks: gives.mostBlocks,
      caseName,
      createdBy: author,
      updatedBy: author,
    })
    .returning(["id", "version", "date"])
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: occasionRecord,
    kind: "added",
    by: author,
    before: null,
    after: { ...row, workerId, typeId, setting },
  });
  return row.id;
}

/**
 * The days of a Worker's Open Absence since its last write, which no row
 * holds yet (`openSince`), and the Time off they're of.
 */
export interface OpenDays {
  open: { id: string; occasionId: string | null };
  days: readonly CountedDay[];
}

/**
 * The Worker with `workerId`'s Occasions, by date, each with the setting it
 * fixed, its Adjustments and what its Standing Time off counts, in its own unit, split by
 * `today` (ISO) into taken, booked and awaiting a decision: `since`, their
 * Open Absence's days no row holds yet, among them. Those whose Time off
 * is all Declined or Cancelled too, for the form.
 */
export async function readOccasions(
  on: Kysely<DB>,
  workerId: string,
  today: string,
  since: OpenDays | undefined,
): Promise<OccasionShown[]> {
  const rows = await on
    .selectFrom("occasions")
    .select(occasionColumns)
    .where("workerId", "=", workerId)
    .orderBy("date")
    .orderBy("id")
    .execute();
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);
  const [standing, days, adjustments] = await Promise.all([
    on
      .selectFrom("timeOff")
      .select([
        "id",
        "occasionId",
        "state",
        "firstDay",
        "lastDay",
        "startsAfternoon",
        "endsMorning",
      ])
      .where("occasionId", "in", ids)
      .where("state", "in", standingStates)
      .orderBy("firstDay")
      .orderBy("id")
      .execute(),
    on
      .selectFrom("timeOffDays")
      .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
      .select([
        "timeOff.id",
        "timeOffDays.date",
        "timeOffDays.amount",
        "timeOffDays.minutes",
      ])
      .where("timeOff.occasionId", "in", ids)
      .where("timeOff.state", "in", standingStates)
      .execute(),
    on
      .selectFrom("occasionAdjustments")
      .select(occasionAdjustmentColumns)
      .where("occasionId", "in", ids)
      .orderBy("madeAt")
      .orderBy("id")
      .execute(),
  ]);
  return rows.map((row) => {
    const setting = settingOf(row);
    const its = standing.filter(({ occasionId }) => occasionId === row.id);
    const totals = { taken: 0, booked: 0, awaiting: 0 };
    const counted: CountedDay[] = [];
    for (const piece of its) {
      const pieceDays: CountedDay[] = [
        ...days
          .filter(({ id }) => id === piece.id)
          .map(({ date, amount, minutes }) => ({
            date,
            amount: Number(amount),
            minutes,
          })),
        ...(since?.open.id === piece.id ? since.days : []),
      ];
      counted.push(...pieceDays);
      for (const { date, amount, minutes } of pieceDays) {
        const as =
          piece.state === "requested"
            ? "awaiting"
            : // Open Absence counts only days it has reached.
              date < today || piece.lastDay === null
              ? "taken"
              : "booked";
        totals[as] += setting.unit === "hours" ? minutes : amount;
      }
    }
    return {
      id: row.id,
      typeId: row.typeId,
      date: row.date,
      setting,
      adjustments: adjustments
        .filter(({ occasionId }) => occasionId === row.id)
        .map(occasionAdjustmentOf),
      ...totals,
      standing: its.map(
        ({ firstDay, lastDay, startsAfternoon, endsMorning }) => ({
          firstDay,
          lastDay: lastDay ?? (today > firstDay ? today : firstDay),
          startsAfternoon,
          endsMorning,
        }),
      ),
      counted: counted.sort((a, b) => (a.date < b.date ? -1 : 1)),
    };
  });
}

/** The History of the Occasion with `id`, newest first. */
export async function occasionHistory(
  on: Kysely<DB>,
  id: string,
): Promise<OccasionChange[]> {
  const { changes } = await readHistory(on, {
    record: occasionRecord,
    id,
    size: 100,
  });
  return changes.map((change) => ({
    id: change.id,
    kind: change.kind,
    by: change.by,
    at: change.at.toISOString(),
    before: change.before,
    after: change.after,
  }));
}
