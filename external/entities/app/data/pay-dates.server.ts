// The coming Pay dates of Live Schedules, across Pay groups and their
// Cycles and Off-cycles: what the Assistant's `find_pay_dates` reads. A
// Schedule's page reads one Cycle's Schedules whole (`listSchedulesIn`),
// or one Off-cycle's (`listOffCycleSchedulesIn`).
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import type { PayPeriod } from "../lib/schedules/pay-periods.ts";
import type { MoveReason } from "../lib/schedules/schedule.ts";

import { movesIn } from "./schedule-moves.server.ts";
import { listSchedulesById } from "./schedule-records.server.ts";
import { paysWorkersOf } from "./workers.server.ts";

/**
 * Whose Pay dates are asked for: the Pay groups `payGroupIds`, Archived or
 * not, or those an Account is paid through, which are its Legal Entities'
 * open Pay groups and the open Pay groups of Internal Legal Entities that
 * Entities' Copy of Workers shows have one of its Workers, not Archived:
 * its Employer of record's (ADR 0064), as the Schedules list shows them to
 * its Owner and Payroll managers.
 */
export type PaidThrough =
  { payGroupIds: readonly string[] } | { accountId: string };

/**
 * What a Pay date is of: one Pay period of its Pay group's Regular cycle
 * or of one of its Supplementary cycles, at that Cycle's Pay frequency, or
 * one Off-cycle, which has no Pay period.
 */
export type PayDateOf =
  | { kind: "regular"; period: PayPeriod }
  | {
      kind: "supplementary";
      id: string;
      name: string;
      frequency: PayFrequency;
      period: PayPeriod;
    }
  | { kind: "off-cycle"; id: string; name: string };

/** One Pay period's Pay date, or one Off-cycle's, from its Live Schedule. */
export interface ComingPayDate {
  /** The day it landed on, ISO. */
  payDate: string;
  /** Where its rule alone put it, ISO: `payDate`, unless it moved. */
  gapAlone: string;
  /** Why it moved, as the Copy of Holidays says now: none if it didn't. */
  moved: MoveReason[];
  of: PayDateOf;
  payGroup: { id: string; name: string; frequency: PayFrequency };
  legalEntity: { id: string; legalName: string };
}

/** A page of coming Pay dates. */
export interface PayDatesPage {
  /** At most a page's size, soonest first, then by Pay group. */
  payDates: ComingPayDate[];
  /** How many there are, on every page together. */
  total: number;
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages they fill: at least 1, even when there are none. */
  pages: number;
}

/**
 * Page `page` (1 by default) of the Pay dates on or after `from` that the
 * Live Schedules of the Pay groups `paidThrough` names give, of their
 * Regular cycles, Supplementary cycles and Off-cycles, soonest first, then
 * by the Pay group's name and id, the Regular cycle's before the others,
 * by name, `size` (`pageSize` by default) to a page, each with why it
 * moved (`movesIn`). A period with only a Draft has none. An Archived
 * Supplementary cycle's or Off-cycle's (a called-off one) are left out,
 * whatever the Pay group. A page past the end is the last.
 */
export async function comingPayDatesIn(
  db: Kysely<DB>,
  paidThrough: PaidThrough,
  {
    from,
    page = 1,
    size = pageSize,
  }: { from: string; page?: number; size?: number },
): Promise<PayDatesPage> {
  const matching = db
    .selectFrom("schedules")
    .innerJoin("scheduleDates", "scheduleDates.scheduleId", "schedules.id")
    .innerJoin("payGroups", "payGroups.id", "schedules.payGroupId")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin(
      "supplementaryCycles",
      "supplementaryCycles.id",
      "schedules.supplementaryCycleId",
    )
    .leftJoin("offCycles", "offCycles.id", "schedules.offCycleId")
    .where("schedules.state", "=", "live")
    .where((eb) =>
      eb.and([
        eb.or([
          eb("schedules.supplementaryCycleId", "is", null),
          eb("supplementaryCycles.archived", "=", false),
        ]),
        eb.or([
          eb("schedules.offCycleId", "is", null),
          eb("offCycles.archived", "=", false),
        ]),
      ]),
    )
    .where("scheduleDates.side", "=", "pay-date")
    .where("scheduleDates.landed", ">=", from)
    .where((eb) =>
      "payGroupIds" in paidThrough
        ? eb(
            "payGroups.id",
            "=",
            sql<string>`any(${paidThrough.payGroupIds}::text[])`,
          )
        : eb.and([
            eb("payGroups.archived", "=", false),
            eb.or([
              eb("legalEntities.accountId", "=", paidThrough.accountId),
              eb.and([
                eb("legalEntities.accountId", "is", null),
                paysWorkersOf([paidThrough.accountId]),
              ]),
            ]),
          ]),
    );
  // Counted first, so a page past the end can show the last instead.
  const { count } = await matching
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow();
  const total = Number(count);
  const pages = pagesOf(total, size);
  const shownAt = shownPage(page, pages);
  const rows = await matching
    .select([
      "schedules.id as scheduleId",
      "schedules.periodFirstDay",
      "schedules.periodLastDay",
      "scheduleDates.position",
      "scheduleDates.gapAlone",
      "scheduleDates.landed",
      "payGroups.id as payGroupId",
      "payGroups.name as payGroupName",
      "payGroups.frequency",
      "legalEntities.id as legalEntityId",
      "legalEntities.legalName",
      "supplementaryCycles.id as supplementaryCycleId",
      "supplementaryCycles.name as supplementaryCycleName",
      "supplementaryCycles.frequency as supplementaryCycleFrequency",
      "offCycles.id as offCycleId",
      "offCycles.name as offCycleName",
    ])
    .orderBy("scheduleDates.landed")
    .orderBy(sql`lower(pay_groups.name)`)
    .orderBy("payGroups.id")
    .orderBy(
      sql`lower(coalesce(supplementary_cycles.name, off_cycles.name)) nulls first`,
    )
    .orderBy("schedules.id")
    .limit(size)
    .offset(offsetOf(shownAt, size))
    .execute();
  const moves = await movesIn(
    db,
    await listSchedulesById(
      db,
      rows.flatMap((row) =>
        row.gapAlone === row.landed ? [] : [row.scheduleId],
      ),
    ),
  );
  return {
    payDates: rows.map((row) => ({
      payDate: row.landed,
      gapAlone: row.gapAlone,
      // A Schedule's dates are in their positions' order.
      moved: moves.get(row.scheduleId)?.[row.position] ?? [],
      of: payDateOf(row),
      payGroup: {
        id: row.payGroupId,
        name: row.payGroupName,
        frequency: row.frequency,
      },
      legalEntity: { id: row.legalEntityId, legalName: row.legalName },
    })),
    total,
    page: shownAt,
    pages,
  };
}

/** What a row of `comingPayDatesIn`'s is the Pay date of. */
function payDateOf(row: {
  periodFirstDay: string | null;
  periodLastDay: string | null;
  supplementaryCycleId: string | null;
  supplementaryCycleName: string | null;
  supplementaryCycleFrequency: PayFrequency | null;
  offCycleId: string | null;
  offCycleName: string | null;
}): PayDateOf {
  if (row.offCycleId !== null) {
    return { kind: "off-cycle", id: row.offCycleId, name: row.offCycleName! };
  }
  // A Cycle's rows have their periods.
  const period = { first: row.periodFirstDay!, last: row.periodLastDay! };
  if (row.supplementaryCycleId === null) return { kind: "regular", period };
  return {
    kind: "supplementary",
    id: row.supplementaryCycleId,
    name: row.supplementaryCycleName!,
    frequency: row.supplementaryCycleFrequency!,
    period,
  };
}
