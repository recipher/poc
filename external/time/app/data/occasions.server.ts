/**
 * A Worker's Occasions (ADR 0103): made in the same write as their first
 * Time off, each with its whole setting fixed, and read with what they
 * count. No Event ever names one, nor does its Time off's History.
 */
import { newId, type Author, type Result } from "@poc/db";
import { addChange, readHistory } from "@poc/history";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import { type Kysely, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { OccasionChange } from "../lib/occasion-history.ts";
import type {
  FixedOccasionSetting,
  OccasionAdjustment,
  OccasionShown,
} from "../lib/occasions.ts";
import { casesOf, listsCases } from "../lib/cases.ts";
import {
  columnsCountedIn,
  dayCountColumns,
  type DayCountColumns,
  dayCountField,
  dayCountOf,
} from "../lib/day-counts.ts";
import { type DeadlineKind, deadlineFrom } from "../lib/deadlines.ts";
import type {
  Counting,
  OccasionSetting,
  WindowCloseUnit,
} from "../lib/policies.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import { fullTimeWeekOf } from "../lib/pro-rating.ts";
import {
  type CountedDay,
  standingStates,
  type TimeOffState,
} from "../lib/time-off.ts";
import type { StepPass } from "../lib/approval-steps.ts";
import { countsEveryDay, heldInMinutes } from "../lib/unit-facts.ts";

export const occasionRecord = "occasion";

export interface OccasionChoice {
  occasionId?: string;
  newOccasion?: { date: string; caseName?: string };
}

export type OccasionFailure =
  | "occasionNeeded"
  | "notPerOccasion"
  | "occasionNotFound"
  | "caseNeeded"
  | "caseNotFound";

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
  "version",
  "typeId",
  "date",
  "unit",
  "dayCount",
  "restDay",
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
const settingOf = (
  row: {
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
  } & DayCountColumns,
): FixedOccasionSetting => ({
  ...(row.caseName !== null && { caseName: row.caseName }),
  ...columnsCountedIn(row),
  proRate: row.proRate,
  gives: {
    allowance: heldInMinutes(row.unit)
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

export function settingsToFix(
  { unit, dayCount, proRate, gives }: OccasionSetting,
  { fullTimeWeek, standardDay }: EffectivePolicy,
  workingWeek: readonly IsoWeekday[],
): FixedOccasionSetting[] {
  const shared = {
    unit,
    ...dayCountField(dayCountOf({ unit, dayCount })),
    proRate: proRate && !countsEveryDay(unit),
    fullTimeWeek: fullTimeWeekOf(
      fullTimeWeek.fullTimeWeek,
      workingWeek,
      standardDay.minutes,
    ),
  };
  return listsCases(gives)
    ? gives.cases.map(({ name, ...amount }) => ({
        caseName: name,
        ...shared,
        gives: amount,
      }))
    : [{ ...shared, gives }];
}

export interface LockedOccasion {
  id: string;
  version: number;
  typeId: string;
  date: string;
  setting: FixedOccasionSetting;
}

const lockedOf = (
  row: Parameters<typeof settingOf>[0] & Omit<LockedOccasion, "setting">,
): LockedOccasion => ({
  id: row.id,
  version: row.version,
  typeId: row.typeId,
  date: row.date,
  setting: settingOf(row),
});

export async function lockedOccasion(
  trx: Transaction<DB>,
  { id, workerId }: { id: string; workerId: string },
): Promise<LockedOccasion | undefined> {
  const row = await trx
    .selectFrom("occasions")
    .select(occasionColumns)
    .where("id", "=", id)
    .where("workerId", "=", workerId)
    .forUpdate()
    .executeTakeFirst();
  return row && lockedOf(row);
}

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

export async function settingFor(
  trx: Transaction<DB>,
  { workerId, typeId }: { workerId: string; typeId: string },
  { occasionId, newOccasion }: OccasionChoice,
  counting: Counting,
  policy: EffectivePolicy,
  workingWeek: readonly IsoWeekday[],
): Promise<Result<FixedOccasionSetting | undefined, "occasionNotFound">> {
  if (counting.per !== "occasion") return { ok: true, value: undefined };
  let setting: FixedOccasionSetting | undefined;
  if (occasionId === undefined) {
    setting = settingsToFix(counting, policy, workingWeek).find(
      ({ caseName }) => caseName === newOccasion?.caseName,
    );
  } else {
    const its = await lockedOccasion(trx, { id: occasionId, workerId });
    setting = its?.typeId === typeId ? its.setting : undefined;
  }
  return setting
    ? { ok: true, value: setting }
    : { ok: false, failure: "occasionNotFound" };
}

const settingColumns = ({
  unit,
  dayCount,
  proRate,
  gives,
  fullTimeWeek,
  caseName,
}: FixedOccasionSetting) => ({
  unit,
  ...dayCountColumns(dayCountOf({ unit, dayCount })),
  allowance:
    heldInMinutes(unit) || gives.allowance === null
      ? null
      : String(gives.allowance),
  allowanceMinutes: heldInMinutes(unit) ? gives.allowance : null,
  proRate,
  fullTimeWeekDays: fullTimeWeek.days,
  fullTimeWeekMinutes: fullTimeWeek.minutes,
  deadlineBy: gives.deadline?.by ?? null,
  deadlineCount: gives.deadline?.count ?? null,
  deadlineUnit: gives.deadline?.unit ?? null,
  mostBlocks: gives.mostBlocks,
  caseName: caseName ?? null,
});

export async function occasionFor(
  trx: Transaction<DB>,
  author: Author,
  workerId: string,
  { typeId, occasionId, newOccasion }: OccasionChoice & { typeId: string },
  setting: FixedOccasionSetting,
): Promise<string> {
  if (occasionId !== undefined) return occasionId;
  const { date } = newOccasion!;
  const row = await trx
    .insertInto("occasions")
    .values({
      id: newId(),
      workerId,
      typeId,
      date,
      ...settingColumns(setting),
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

export async function writeOccasionEdit(
  trx: Transaction<DB>,
  author: Author,
  workerId: string,
  current: LockedOccasion,
  { date, setting }: { date: string; setting?: FixedOccasionSetting },
): Promise<LockedOccasion> {
  const row = await trx
    .updateTable("occasions")
    .set({
      date,
      ...(setting && settingColumns(setting)),
      version: current.version + 1,
      updatedAt: sql<Date>`now()`,
      updatedBy: author,
    })
    .where("id", "=", current.id)
    .returning(occasionColumns)
    .executeTakeFirstOrThrow();
  const after = lockedOf(row);
  await addChange(trx, {
    record: occasionRecord,
    kind: "edited",
    by: author,
    before: { ...current, workerId },
    after: { ...after, workerId },
  });
  return after;
}

export interface OpenDays {
  open: { id: string; occasionId: string | null };
  days: readonly CountedDay[];
}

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
        "stepPasses",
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
            : date < today
              ? "taken"
              : "booked";
        totals[as] += heldInMinutes(setting.unit) ? minutes : amount;
      }
    }
    return {
      id: row.id,
      version: row.version,
      typeId: row.typeId,
      date: row.date,
      setting,
      adjustments: adjustments
        .filter(({ occasionId }) => occasionId === row.id)
        .map(occasionAdjustmentOf),
      ...totals,
      passedAStep: its.some(hasPassedAStep),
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

/** Whether Time off has passed an Approval step, or is Approved without one. */
export const hasPassedAStep = ({
  state,
  stepPasses,
}: {
  state: TimeOffState;
  stepPasses: readonly StepPass[];
}) => state === "approved" || (state === "requested" && stepPasses.length > 0);
