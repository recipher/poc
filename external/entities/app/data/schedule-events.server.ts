// What Entities announces of its Live Schedules, for Track:
// `Schedule approved` from an approval, through the outbox (ADR 0044),
// and `Schedule announced` from `npm run announce` (ADR 0045). A Draft is
// never announced, nor is a Superseded one, nor supersession itself: the
// next version's `Schedule approved` names the one it supersedes.
import { newId, type Author } from "@poc/db";
import {
  entitiesSource,
  scheduleDetailTypes,
  type ScheduleEvent,
  type ScheduleRecord,
} from "@poc/events";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { partyKinds } from "../lib/milestone-sets.ts";

/**
 * The Live Schedules of `db` as their Events carry them, by id: those
 * `ids`, if given, and those whose Pay date, as it landed, is on or after
 * `payDatesFrom`, if given. Each names the Schedule it superseded, the
 * one of its key a version before it, and has its Milestones in order,
 * each planned where it landed, with its Parties in `partyKinds`' order.
 */
export async function liveScheduleRecords(
  db: Kysely<DB>,
  { ids, payDatesFrom }: { ids?: readonly string[]; payDatesFrom?: string },
): Promise<ScheduleRecord[]> {
  if (ids?.length === 0) return [];
  const sameKey = (column: string) =>
    sql<boolean>`${sql.ref(`earlier.${column}`)} is not distinct from ${sql.ref(`schedules.${column}`)}`;
  const schedules = await db
    .selectFrom("schedules")
    .innerJoin("scheduleDates as payDate", (join) =>
      join
        .onRef("payDate.scheduleId", "=", "schedules.id")
        .on("payDate.side", "=", "pay-date"),
    )
    .leftJoin("schedules as earlier", (join) =>
      join
        .onRef("earlier.payGroupId", "=", "schedules.payGroupId")
        .on(sameKey("supplementaryCycleId"))
        .on(sameKey("offCycleId"))
        .on(sameKey("periodFirstDay"))
        .on(
          sql<boolean>`${sql.ref("earlier.number")} = ${sql.ref("schedules.number")} - 1`,
        ),
    )
    .select([
      "schedules.id",
      "schedules.payGroupId",
      "schedules.supplementaryCycleId",
      "schedules.offCycleId",
      "schedules.periodFirstDay",
      "schedules.periodLastDay",
      "payDate.landed as payDate",
      "schedules.number",
      "earlier.id as supersededScheduleId",
      "schedules.milestoneSetVersionId",
      "schedules.approvedAt",
      "schedules.approvedBy",
    ])
    .where("schedules.state", "=", "live")
    .$if(ids !== undefined, (qb) => qb.where("schedules.id", "in", ids!))
    .$if(payDatesFrom !== undefined, (qb) =>
      qb.where("payDate.landed", ">=", payDatesFrom!),
    )
    .orderBy("schedules.id")
    .execute();
  if (schedules.length === 0) return [];
  const milestones = await db
    .selectFrom("scheduleDates")
    .innerJoin("schedules", "schedules.id", "scheduleDates.scheduleId")
    .innerJoin("milestones", (join) =>
      join
        .onRef("milestones.versionId", "=", "schedules.milestoneSetVersionId")
        .onRef("milestones.position", "=", "scheduleDates.position"),
    )
    .select([
      "scheduleDates.scheduleId",
      "scheduleDates.position",
      "milestones.name",
      "milestones.side",
      "scheduleDates.landed",
      "milestones.role",
      ...partyKinds.map((party) => `milestones.${party}` as const),
    ])
    .where(
      "scheduleDates.scheduleId",
      "in",
      schedules.map(({ id }) => id),
    )
    .orderBy("scheduleDates.scheduleId")
    .orderBy("scheduleDates.position")
    .execute();
  return schedules.map(
    ({ approvedAt, approvedBy, number, supersededScheduleId, ...row }) => ({
      ...row,
      // A Live Schedule has its number and approval.
      number: number!,
      supersededScheduleId: supersededScheduleId ?? null,
      approvedAt: approvedAt!.toISOString(),
      approvedBy: approvedBy!,
      milestones: milestones
        .filter(({ scheduleId }) => scheduleId === row.id)
        .map(({ position, name, side, landed, role, ...parties }) => ({
          position,
          name,
          side,
          plannedDate: landed,
          role,
          parties: partyKinds.filter((party) => parties[party]),
        })),
    }),
  );
}

/** The Event announcing the Live Schedule `schedule`, by `by`. */
export function scheduleEventOf(
  kind: keyof typeof scheduleDetailTypes,
  by: Author,
  schedule: ScheduleRecord,
): ScheduleEvent {
  return {
    source: entitiesSource,
    detailType: scheduleDetailTypes[kind],
    detail: { id: newId(), by, schedule },
  };
}
