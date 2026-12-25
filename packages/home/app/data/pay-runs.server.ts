// Pay runs from Home's Copies: the active ones, as Track's own Active list
// counts them, with what Home works out as it reads them.
import type { PayRunMilestone } from "@poc/events";
import type { Viewable } from "@poc/fga";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { closedStates, historicalStatuses } from "../lib/pay-runs.ts";
import {
  belongsTo,
  type BelongsTo,
  mostListed,
  payGroupVisible,
} from "./visible.server.ts";

/** An active Pay run as Home lists it. */
export interface ActivePayRun {
  id: string;
  /** Its name, or its id while Home's Copy doesn't hold it. */
  payGroupName: string;
  /** Its legal name, or `null` while Home's Copies don't say which. */
  legalEntity: string | null;
  belongsTo: BelongsTo | null;
  cycleKind: string;
  payDate: string;
  /** Track's Pay run status. */
  status: string;
  /** Whether any of its open Milestones was planned before today, in UTC. */
  overdue: boolean;
  /** The open Milestone planned first, or `null` when it has none. */
  nextMilestone: { name: string; plannedDate: string } | null;
  /**
   * Whether any of its parents is Archived: its Pay group, Legal Entity or
   * Account, as Home's Copies say, or its Supplementary cycle, as Track does.
   */
  archived: boolean;
}

/** How many Pay runs are active, and of them Overdue, and Blocked. */
export interface PayRunCounts {
  active: number;
  overdue: number;
  blocked: number;
}

/** How many days ahead a Not started Pay run is listed. */
const lookahead = 60;

/**
 * Every active Pay run a Payroll manager of `accounts` sees, or an
 * Administrator for `"all"`, with its parents and its next open Milestone
 * (`next`): the open one planned first, and of those on a day, the first in
 * order, as Track names it (`progressOf` in its
 * `app/data/pay-run-listings.server.ts`). So a Pay run is Overdue exactly
 * when `next` was planned before today, by Track's own rule (`isOverdue` in
 * its `app/lib/pay-runs.ts`). Change one rule, change the other.
 */
const active = (db: Kysely<DB>, accounts: Viewable) =>
  db
    .selectFrom("payRunCopies")
    .leftJoin("payGroupCopies", "payGroupCopies.id", "payRunCopies.payGroupId")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    )
    .leftJoin(
      "accountCopies",
      "accountCopies.id",
      "legalEntityCopies.accountId",
    )
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom(
            sql<{
              milestone: PayRunMilestone;
            }>`jsonb_array_elements(${eb.ref("payRunCopies.milestones")})`.as<"each">(
              sql`each(milestone)`,
            ),
          )
          .select([
            sql<string>`milestone->>'name'`.as("name"),
            sql<string>`(milestone->>'plannedDate')::date`.as("plannedDate"),
          ])
          .where(sql<string>`milestone->>'state'`, "not in", closedStates)
          .orderBy(sql`(milestone->>'plannedDate')::date`)
          .orderBy(sql`(milestone->>'position')::integer`)
          .limit(1)
          .as("next"),
      (join) => join.onTrue(),
    )
    .where("payRunCopies.status", "not in", historicalStatuses)
    .where(payGroupVisible(accounts));

/** Whether one of `active` is Overdue on `today`: never null. */
const isOverdue = (today: string) =>
  sql<boolean>`coalesce(${sql.ref("next.plannedDate")} < ${today}::date, false)`;

/**
 * Counts every active Pay run of `accounts` on `today`, whether or not its
 * parents are Archived.
 */
export async function countPayRuns(
  db: Kysely<DB>,
  accounts: Viewable,
  today: string,
): Promise<PayRunCounts> {
  const counts = await active(db, accounts)
    .select((eb) => [
      eb.fn.countAll<string>().as("active"),
      eb.fn.countAll<string>().filterWhere(isOverdue(today)).as("overdue"),
      eb.fn
        .countAll<string>()
        .filterWhere("payRunCopies.status", "=", "blocked")
        .as("blocked"),
    ])
    .executeTakeFirstOrThrow();
  return {
    active: Number(counts.active),
    overdue: Number(counts.overdue),
    blocked: Number(counts.blocked),
  };
}

/**
 * The first active Pay runs of `accounts` to look at on `today`: the Overdue and the
 * Blocked, then the rest, each by Pay date. One that's Not started and not
 * Overdue is left out until its Pay date or next open Milestone is within
 * `lookahead` days.
 */
export async function listActivePayRuns(
  db: Kysely<DB>,
  accounts: Viewable,
  today: string,
): Promise<ActivePayRun[]> {
  const horizon = sql<string>`${today}::date + ${sql.lit(lookahead)}`;
  const rows = await active(db, accounts)
    .select((eb) => [
      "payRunCopies.id",
      eb.fn
        .coalesce("payGroupCopies.name", "payRunCopies.payGroupId")
        .as("payGroupName"),
      "legalEntityCopies.legalName",
      "legalEntityCopies.accountId",
      "accountCopies.name as accountName",
      "payRunCopies.cycleKind",
      "payRunCopies.payDate",
      "payRunCopies.status",
      "payRunCopies.cycleArchived",
      isOverdue(today).as("overdue"),
      "next.name as milestone",
      "next.plannedDate",
      "payGroupCopies.archived as payGroupArchived",
      "legalEntityCopies.archived as legalEntityArchived",
      "accountCopies.archived as accountArchived",
    ])
    .where((eb) =>
      eb.or([
        // Overdue too, as `next` was planned before the horizon.
        eb("payRunCopies.status", "<>", "not-started"),
        eb("payRunCopies.payDate", "<=", horizon),
        eb("next.plannedDate", "<=", horizon),
      ]),
    )
    .orderBy(
      (eb) =>
        eb.or([isOverdue(today), eb("payRunCopies.status", "=", "blocked")]),
      "desc",
    )
    .orderBy("payRunCopies.payDate")
    .orderBy("payRunCopies.id")
    .limit(mostListed)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    payGroupName: row.payGroupName,
    legalEntity: row.legalName,
    belongsTo: row.legalName === null ? null : belongsTo(accounts, row),
    cycleKind: row.cycleKind,
    payDate: row.payDate,
    status: row.status,
    overdue: row.overdue,
    nextMilestone:
      row.milestone !== null && row.plannedDate !== null
        ? { name: row.milestone, plannedDate: row.plannedDate }
        : null,
    archived: [
      row.payGroupArchived,
      row.legalEntityArchived,
      row.accountArchived,
      row.cycleArchived,
    ].includes(true),
  }));
}
