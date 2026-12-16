/**
 * A Worker's Arrivals (ADR 0083): read with the setting each fixed for a
 * Type, made in the same write as their first Time off, and each Type's
 * setting fixed at its first Time off against one. No Event ever names
 * one.
 */
import { newId, type Author } from "@poc/db";
import { addChange } from "@poc/history";
import { type Kysely, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  adjustedOf,
  type ArrivalAdjustment,
  type ArrivalFacts,
  type ArrivalKind,
  type ArrivalShown,
} from "../lib/arrivals.ts";
import type { ArrivalSetting } from "../lib/policies.ts";
import { standingStates } from "../lib/time-off.ts";
import { standardDayMinutes } from "../lib/working-days.ts";
import { standardDaysOf } from "./workers.server.ts";

/** The record kind of an Arrival's History. */
export const arrivalRecord = "arrival";

/** A new Arrival, as the form gives it with its first Time off. */
export type NewArrival = Omit<ArrivalFacts, "actualDate">;

/** A Worker's Arrival, with its Worker and `version`. */
export interface Arrival extends ArrivalShown {
  workerId: string;
  version: number;
}

type ArrivalTypeRow = {
  typeId: string;
  unit: ArrivalSetting["unit"];
  allowance: string | null;
  allowanceMinutes: number | null;
  allowanceSeveral: string | null;
  allowanceSeveralMinutes: number | null;
  windowOpensWeeks: number;
  windowCloses: number;
  windowClosesUnit: ArrivalSetting["window"]["closes"]["unit"];
  mostBlocks: number | null;
};

/** The setting an Arrival fixed, its amounts in minutes in hours. */
const settingOf = (row: ArrivalTypeRow): ArrivalSetting => ({
  unit: row.unit,
  allowance:
    row.unit === "hours"
      ? row.allowanceMinutes
      : row.allowance === null
        ? null
        : Number(row.allowance),
  allowanceForSeveral:
    row.unit === "hours"
      ? row.allowanceSeveralMinutes
      : row.allowanceSeveral === null
        ? null
        : Number(row.allowanceSeveral),
  window: {
    opensWeeksBefore: row.windowOpensWeeks,
    closes: { count: row.windowCloses, unit: row.windowClosesUnit },
  },
  mostBlocks: row.mostBlocks,
});

const typeColumns = [
  "arrivalTypes.typeId",
  "arrivalTypes.unit",
  "arrivalTypes.allowance",
  "arrivalTypes.allowanceMinutes",
  "arrivalTypes.allowanceSeveral",
  "arrivalTypes.allowanceSeveralMinutes",
  "arrivalTypes.windowOpensWeeks",
  "arrivalTypes.windowCloses",
  "arrivalTypes.windowClosesUnit",
  "arrivalTypes.mostBlocks",
] as const;

/**
 * The Worker with `workerId`'s Arrivals, oldest first, each with the
 * settings it fixed and what its Standing Time off of each Type counts,
 * split by `today` (ISO) into taken, booked and awaiting a decision, with
 * that Time off's days: those no longer shown too, for "Which Arrival?".
 */
export async function readArrivals(
  on: Kysely<DB>,
  workerId: string,
  today: string,
): Promise<Arrival[]> {
  const rows = await on
    .selectFrom("arrivals")
    .select((eb) => [
      "arrivals.id",
      "arrivals.workerId",
      "arrivals.kind",
      "arrivals.children",
      "arrivals.expectedDate",
      "arrivals.actualDate",
      "arrivals.version",
      eb
        .exists(
          eb
            .selectFrom("timeOff")
            .select("timeOff.id")
            .whereRef("timeOff.arrivalId", "=", "arrivals.id")
            .where("timeOff.state", "in", standingStates),
        )
        .as("shown"),
    ])
    .where("arrivals.workerId", "=", workerId)
    .orderBy("arrivals.createdAt")
    .orderBy("arrivals.id")
    .execute();
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);
  const standardDay =
    (await standardDaysOf(on, [workerId])).get(workerId) ?? standardDayMinutes;
  const [types, standing, sums, adjustments] = await Promise.all([
    on
      .selectFrom("arrivalTypes")
      .select(["arrivalTypes.arrivalId", ...typeColumns])
      .where("arrivalTypes.arrivalId", "in", ids)
      .orderBy("arrivalTypes.fixedAt")
      .execute(),
    on
      .selectFrom("timeOff")
      .select([
        "timeOff.arrivalId",
        "timeOff.typeId",
        "timeOff.firstDay",
        "timeOff.lastDay",
      ])
      .where("timeOff.arrivalId", "in", ids)
      .where("timeOff.state", "in", standingStates)
      .orderBy("timeOff.firstDay")
      .orderBy("timeOff.id")
      .execute(),
    on
      .selectFrom("timeOffDays")
      .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
      .select((eb) => [
        "timeOff.arrivalId",
        "timeOff.typeId",
        "timeOff.state",
        eb("timeOffDays.date", "<", today).as("gone"),
        eb.fn.sum<string>("timeOffDays.amount").as("amount"),
        // A row the server a deploy behind wrote has none: the Worker's
        // Standard day's, as the backfill gives it.
        eb.fn
          .sum<string>(
            eb.fn.coalesce(
              "timeOffDays.minutes",
              sql<number>`round(time_off_days.amount * ${standardDay})`,
            ),
          )
          .as("minutes"),
      ])
      .where("timeOff.arrivalId", "in", ids)
      .where("timeOff.state", "in", standingStates)
      .groupBy(["timeOff.arrivalId", "timeOff.typeId", "timeOff.state", "gone"])
      .execute(),
    readArrivalAdjustments(on, ids),
  ]);
  const ofType =
    (arrivalId: string, typeId: string) =>
    (row: { arrivalId: string | null; typeId: string }) =>
      row.arrivalId === arrivalId && row.typeId === typeId;
  return rows.map((row) => ({
    ...row,
    shown: Boolean(row.shown),
    types: types
      .filter(({ arrivalId }) => arrivalId === row.id)
      .map((type) => {
        const its = ofType(row.id, type.typeId);
        let taken = 0;
        let booked = 0;
        let awaiting = 0;
        // In hours, what its days count is their minutes.
        const inHours = type.unit === "hours";
        for (const sum of sums.filter(its)) {
          const amount = Number(inHours ? sum.minutes : sum.amount);
          if (sum.state === "requested") awaiting += amount;
          else if (sum.gone) taken += amount;
          else booked += amount;
        }
        return {
          typeId: type.typeId,
          setting: settingOf(type),
          counted: taken + booked + awaiting,
          taken,
          booked,
          awaiting,
          standing: standing.filter(its).map(({ firstDay, lastDay }) => ({
            firstDay,
            // Leave for an Arrival is never Open.
            lastDay: lastDay ?? firstDay,
          })),
          adjustments: adjustments
            .filter(its)
            .map(({ adjustment }) => adjustment),
        };
      }),
  }));
}

/** The columns an Adjustment to an Arrival is read with. */
export const arrivalAdjustmentColumns = [
  "arrivalAdjustments.id",
  "arrivalAdjustments.arrivalId",
  "arrivalAdjustments.typeId",
  "arrivalAdjustments.amount",
  "arrivalAdjustments.amountMinutes",
  "arrivalAdjustments.extensionDays",
  "arrivalAdjustments.reason",
  "arrivalAdjustments.madeAt",
  "arrivalAdjustments.madeBy",
] as const;

/**
 * An Adjustment to an Arrival from its row, its amount in the unit the
 * Arrival fixed: in hours, its minutes.
 */
export const arrivalAdjustmentOf = (row: {
  id: string;
  amount: string | null;
  amountMinutes: number | null;
  extensionDays: number | null;
  reason: string;
  madeAt: Date;
  madeBy: Author;
}): ArrivalAdjustment => ({
  id: row.id,
  amount: row.amount === null ? row.amountMinutes : Number(row.amount),
  extension: row.extensionDays,
  reason: row.reason,
  madeAt: row.madeAt.toISOString(),
  madeBy: row.madeBy,
});

/** Every Adjustment to the Arrivals with `arrivalIds`, oldest first. */
async function readArrivalAdjustments(
  on: Kysely<DB>,
  arrivalIds: readonly string[],
) {
  const rows = await on
    .selectFrom("arrivalAdjustments")
    .select(arrivalAdjustmentColumns)
    .where("arrivalAdjustments.arrivalId", "in", [...arrivalIds])
    .orderBy("arrivalAdjustments.madeAt")
    .orderBy("arrivalAdjustments.id")
    .execute();
  return rows.map((row) => ({
    arrivalId: row.arrivalId,
    typeId: row.typeId,
    adjustment: arrivalAdjustmentOf(row),
  }));
}

/**
 * The Worker's Arrival with `id` and the setting it fixed for `typeId`,
 * if it has, with the days its Adjustments add to that Type's Window's
 * close (`extension`), locked in `trx`; none when they have no such
 * Arrival.
 */
export async function lockedArrival(
  trx: Transaction<DB>,
  { id, workerId, typeId }: { id: string; workerId: string; typeId: string },
) {
  const arrival = await trx
    .selectFrom("arrivals")
    .select(["id", "version", "kind", "children", "expectedDate", "actualDate"])
    .where("id", "=", id)
    .where("workerId", "=", workerId)
    .forUpdate()
    .executeTakeFirst();
  if (!arrival) return undefined;
  const type = await trx
    .selectFrom("arrivalTypes")
    .select(typeColumns)
    .where("arrivalId", "=", id)
    .where("typeId", "=", typeId)
    .executeTakeFirst();
  const adjustments = type
    ? (await readArrivalAdjustments(trx, [id]))
        .filter((made) => made.typeId === typeId)
        .map(({ adjustment }) => adjustment)
    : [];
  return {
    arrival,
    fixed: type && settingOf(type),
    adjustments,
    extension: adjustedOf(adjustments).extension,
  };
}

/** Makes a new Arrival of `workerId`'s, by `author`, with its Added Change. */
export async function makeArrival(
  trx: Transaction<DB>,
  author: Author,
  workerId: string,
  arrival: NewArrival,
): Promise<string> {
  const row = await trx
    .insertInto("arrivals")
    .values({
      id: newId(),
      workerId,
      kind: arrival.kind,
      children: arrival.children,
      expectedDate: arrival.expectedDate,
      createdBy: author,
      updatedBy: author,
    })
    .returning([
      "id",
      "version",
      "kind",
      "children",
      "expectedDate",
      "actualDate",
    ])
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: arrivalRecord,
    kind: "added",
    by: author,
    before: null,
    after: { ...row, workerId },
  });
  return row.id;
}

/**
 * Fixes `setting` as the Arrival with `arrivalId`'s for `typeId`: written
 * once, at the Type's first Time off against it, and never changed. It has
 * no Change of its own (ADR 0083).
 */
export async function fixSetting(
  trx: Transaction<DB>,
  arrivalId: string,
  typeId: string,
  setting: ArrivalSetting,
): Promise<void> {
  await trx
    .insertInto("arrivalTypes")
    .values({
      arrivalId,
      typeId,
      unit: setting.unit,
      ...(setting.unit === "hours"
        ? {
            allowanceMinutes: setting.allowance,
            allowanceSeveralMinutes: setting.allowanceForSeveral,
          }
        : {
            allowance:
              setting.allowance === null ? null : String(setting.allowance),
            allowanceSeveral:
              setting.allowanceForSeveral === null
                ? null
                : String(setting.allowanceForSeveral),
          }),
      windowOpensWeeks: setting.window.opensWeeksBefore,
      windowCloses: setting.window.closes.count,
      windowClosesUnit: setting.window.closes.unit,
      mostBlocks: setting.mostBlocks,
    })
    .execute();
}

/** An Arrival as it's locked to be edited: its facts and `version`. */
export interface LockedArrival extends ArrivalFacts {
  id: string;
  version: number;
  kind: ArrivalKind;
}

/**
 * Makes `next` of the Worker with `workerId`'s Arrival `current`, locked
 * in `trx`, by `author`: one Edited Change on its History, keeping what
 * it was, an actual date taken away included. Announces nothing (ADR
 * 0083). Who may is the caller's to ask.
 */
export async function writeArrivalEdit(
  trx: Transaction<DB>,
  author: Author,
  workerId: string,
  current: LockedArrival,
  next: ArrivalFacts,
) {
  const row = await trx
    .updateTable("arrivals")
    .set({
      kind: next.kind,
      children: next.children,
      expectedDate: next.expectedDate,
      actualDate: next.actualDate,
      version: current.version + 1,
      updatedAt: sql<Date>`now()`,
      updatedBy: author,
    })
    .where("id", "=", current.id)
    .returning([
      "id",
      "version",
      "kind",
      "children",
      "expectedDate",
      "actualDate",
    ])
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: arrivalRecord,
    kind: "edited",
    by: author,
    before: { ...current, workerId },
    after: { ...row, workerId },
  });
  return row;
}
