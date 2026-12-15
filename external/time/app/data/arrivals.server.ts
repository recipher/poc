/**
 * A Worker's Arrivals (ADR 0083): read with the setting each fixed for a
 * Type, made in the same write as their first Time off, and each Type's
 * setting fixed at its first Time off against one. No Event ever names
 * one.
 */
import { newId, type Author } from "@poc/db";
import { addChange } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ArrivalFacts, ArrivalShown } from "../lib/arrivals.ts";
import type { ArrivalSetting } from "../lib/policies.ts";
import { standingStates } from "../lib/time-off.ts";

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
  allowanceSeveral: string | null;
  windowOpensWeeks: number;
  windowCloses: number;
  windowClosesUnit: ArrivalSetting["window"]["closes"]["unit"];
  mostBlocks: number | null;
};

const settingOf = (row: ArrivalTypeRow): ArrivalSetting => ({
  unit: row.unit,
  allowance: row.allowance === null ? null : Number(row.allowance),
  allowanceForSeveral:
    row.allowanceSeveral === null ? null : Number(row.allowanceSeveral),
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
  "arrivalTypes.allowanceSeveral",
  "arrivalTypes.windowOpensWeeks",
  "arrivalTypes.windowCloses",
  "arrivalTypes.windowClosesUnit",
  "arrivalTypes.mostBlocks",
] as const;

/**
 * The Worker with `workerId`'s Arrivals, oldest first, each with the
 * settings it fixed: those no longer shown too, for "Which arrival?".
 */
export async function readArrivals(
  on: Kysely<DB>,
  workerId: string,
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
  const types = await on
    .selectFrom("arrivalTypes")
    .select((eb) => [
      "arrivalTypes.arrivalId",
      ...typeColumns,
      eb
        .selectFrom("timeOffDays")
        .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
        .select((days) => days.fn.sum<string>("timeOffDays.amount").as("n"))
        .whereRef("timeOff.arrivalId", "=", "arrivalTypes.arrivalId")
        .whereRef("timeOff.typeId", "=", "arrivalTypes.typeId")
        .where("timeOff.state", "in", standingStates)
        .as("counted"),
    ])
    .where(
      "arrivalTypes.arrivalId",
      "in",
      rows.map(({ id }) => id),
    )
    .orderBy("arrivalTypes.fixedAt")
    .execute();
  return rows.map((row) => ({
    ...row,
    shown: Boolean(row.shown),
    types: types
      .filter(({ arrivalId }) => arrivalId === row.id)
      .map((type) => ({
        typeId: type.typeId,
        setting: settingOf(type),
        counted: Number(type.counted ?? 0),
      })),
  }));
}

/**
 * The Worker's Arrival with `id` and the setting it fixed for `typeId`,
 * if it has, locked in `trx`; none when they have no such Arrival.
 */
export async function lockedArrival(
  trx: Transaction<DB>,
  { id, workerId, typeId }: { id: string; workerId: string; typeId: string },
) {
  const arrival = await trx
    .selectFrom("arrivals")
    .select(["id", "kind", "children", "expectedDate", "actualDate"])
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
  return { arrival, fixed: type && settingOf(type) };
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
      allowance: setting.allowance === null ? null : String(setting.allowance),
      allowanceSeveral:
        setting.allowanceForSeveral === null
          ? null
          : String(setting.allowanceForSeveral),
      windowOpensWeeks: setting.window.opensWeeksBefore,
      windowCloses: setting.window.closes.count,
      windowClosesUnit: setting.window.closes.unit,
      mostBlocks: setting.mostBlocks,
    })
    .execute();
}
