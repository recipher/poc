// A Pay run as every list shows it, worked out as it's read: its row, with
// the names Track's Copies give it, and its live Milestones, from which its
// status, Overdue and next Milestone are derived. `track.server.ts` narrows
// and orders these; the visibility of each is its `listedFor`'s.
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { partiesOf, type Party, type PartyNames } from "../lib/parties.ts";
import {
  type CycleKind,
  isOpen,
  isOverdue,
  type PayRunStatus,
  payRunStatusOf,
} from "../lib/pay-runs.ts";

/** A record a Pay run names, by Entities' or Account's id and its name. */
export interface Named {
  id: string;
  /** Its id, while Track's Copy doesn't hold it. */
  name: string;
}

/** A Pay run as the Pay runs list shows it. */
export interface PayRunListing {
  /** Track's own id, the same across Schedule versions. */
  id: string;
  cycleKind: CycleKind;
  payDate: string;
  payGroup: Named;
  /** Its Pay group's, or `null` while Track's Copies don't say which. */
  legalEntity: Named | null;
  /** Its Legal Entity's, or `null` when Internal or not yet known. */
  account: Named | null;
  /**
   * Its effective Operations team, its Legal Entity's, as Track's Copies
   * say now, or `null` when it has none or they don't say.
   */
  operationsTeam: Named | null;
  /**
   * Its effective Payroll provider, its Pay group's, or else its Legal
   * Entity's, as Track's Copies say now, or `null` when neither says.
   */
  payrollProvider: Named | null;
  /** Its Pay run status, derived from its live Milestones. */
  status: PayRunStatus;
  /** Whether any of its Milestones is Overdue, by today's UTC date. */
  overdue: boolean;
  /**
   * Its open Milestone planned first, and of those on a day the first in
   * order, or `null` once none is open. Home names it by the same rule
   * (`active` in its `app/data/pay-runs.server.ts`): change one, change the
   * other.
   */
  nextMilestone: {
    name: string;
    plannedDate: string;
    /** Its Parties, in order, or `null` while Track doesn't know them. */
    parties: Party[] | null;
  } | null;
  /**
   * Whether any of its parents, its Account, Legal Entity, Pay group,
   * Supplementary cycle or Off-cycle, is Archived, as Track's Copies say.
   */
  archived: boolean;
}

/** The live Milestones of the Pay runs `ids`, in order. */
export const liveMilestones = (db: Kysely<DB>, ids: string[]) =>
  ids.length === 0
    ? Promise.resolve([])
    : db
        .selectFrom("payRunMilestones")
        .select([
          "id",
          "payRunId",
          "position",
          "name",
          "side",
          "role",
          "plannedDate",
          "parties",
          "state",
          "reason",
          "completedAt",
          "completedBy",
        ])
        .where("payRunId", "in", ids)
        .where("removed", "=", false)
        .orderBy("payRunId")
        .orderBy("position")
        .execute();

/** One live Milestone, as `liveMilestones` reads it. */
export type MilestoneRow = Awaited<ReturnType<typeof liveMilestones>>[number];

/**
 * The open one of a Pay run's live `milestones`, in order, planned first, and
 * of those on a day the first in order.
 */
export const nextOf = <T extends Pick<MilestoneRow, "state" | "plannedDate">>(
  milestones: readonly T[],
) =>
  milestones
    .filter(({ state }) => isOpen(state))
    .reduce<T | undefined>(
      (first, milestone) =>
        first && first.plannedDate <= milestone.plannedDate ? first : milestone,
      undefined,
    );

/**
 * What a Pay run's live Milestones, in order, say of it today, `cancelled`
 * when its Off-cycle is Archived: a Cancelled one is never Overdue.
 * `partyNames` names its next Milestone's Parties.
 */
function progressOf(
  milestones: MilestoneRow[],
  today: string,
  cancelled: boolean,
  partyNames: PartyNames,
) {
  const next = nextOf(milestones);
  const status = payRunStatusOf(
    milestones.map(({ state }) => state),
    { cancelled },
  );
  return {
    status,
    overdue:
      status !== "cancelled" &&
      milestones.some((milestone) => isOverdue(milestone, today)),
    nextMilestone: next
      ? {
          name: next.name,
          plannedDate: next.plannedDate,
          parties: partiesOf(next.parties, partyNames),
        }
      : null,
  };
}

/** Pay runs with the names their Copies give them. */
export const payRunRows = (db: Kysely<DB>) =>
  db
    .selectFrom("payRuns")
    .leftJoin("payGroupCopies", "payGroupCopies.id", "payRuns.payGroupId")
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
    .leftJoin(
      "supplementaryCycleCopies",
      "supplementaryCycleCopies.id",
      "payRuns.supplementaryCycleId",
    )
    .leftJoin("offCycleCopies", "offCycleCopies.id", "payRuns.offCycleId")
    // Worked out as it's read, never kept: a reassignment shows at once.
    .leftJoin(
      "operationsTeamCopies",
      "operationsTeamCopies.id",
      "legalEntityCopies.operationsTeamId",
    )
    .leftJoin("payrollProviderCopies", (join) =>
      join.onRef(
        "payrollProviderCopies.id",
        "=",
        sql`coalesce(${sql.ref("payGroupCopies.payrollProviderId")}, ${sql.ref("legalEntityCopies.payrollProviderId")})`,
      ),
    )
    .select((eb) => [
      "legalEntityCopies.operationsTeamId",
      "operationsTeamCopies.name as operationsTeamName",
      eb.fn
        .coalesce(
          "payGroupCopies.payrollProviderId",
          "legalEntityCopies.payrollProviderId",
        )
        .as("payrollProviderId"),
      "payrollProviderCopies.name as payrollProviderName",
    ])
    .select([
      "payRuns.id",
      "payRuns.cycleKind",
      "payRuns.payDate",
      "payRuns.payGroupId",
      "payGroupCopies.name as payGroupName",
      "legalEntityCopies.id as legalEntityId",
      "legalEntityCopies.legalName as legalEntityName",
      "legalEntityCopies.accountId",
      "accountCopies.name as accountName",
      "payRuns.scheduleId",
      "payRuns.scheduleNumber",
      "payRuns.periodFirstDay",
      "payRuns.periodLastDay",
      // Whether each parent is Archived, `null` while its Copy is missing.
      "accountCopies.archived as accountArchived",
      "legalEntityCopies.archived as legalEntityArchived",
      "payGroupCopies.archived as payGroupArchived",
      "supplementaryCycleCopies.archived as supplementaryCycleArchived",
      "offCycleCopies.archived as offCycleArchived",
    ]);

/** One Pay run, as `payRunRows` reads it. */
export type PayRunRow = Awaited<
  ReturnType<ReturnType<typeof payRunRows>["executeTakeFirstOrThrow"]>
>;

/** What the Pay run `row`'s Copies name each kind of Party now. */
export const partyNamesOf = (row: PayRunRow): PartyNames => ({
  account: row.accountName,
  legalEntity: row.legalEntityName,
  payrollProvider: row.payrollProviderName,
  operationsTeam: row.operationsTeamName,
});

/** The record `id` names, by its Copy's `name` or else its id, if any. */
export const namedOf = (
  id: string | null,
  name: string | null,
): Named | null => (id === null ? null : { id, name: name ?? id });

/** The Pay run `row` as a list shows it, with its live `milestones`, today. */
export const listingOf = (
  row: PayRunRow,
  milestones: MilestoneRow[],
  today: string,
): PayRunListing => ({
  ...progressOf(
    milestones,
    today,
    row.offCycleArchived === true,
    partyNamesOf(row),
  ),
  id: row.id,
  cycleKind: row.cycleKind,
  payDate: row.payDate,
  payGroup: { id: row.payGroupId, name: row.payGroupName ?? row.payGroupId },
  legalEntity: namedOf(row.legalEntityId, row.legalEntityName),
  account: namedOf(row.accountId, row.accountName),
  archived: [
    row.accountArchived,
    row.legalEntityArchived,
    row.payGroupArchived,
    row.supplementaryCycleArchived,
    row.offCycleArchived,
  ].includes(true),
  operationsTeam: namedOf(row.operationsTeamId, row.operationsTeamName),
  payrollProvider: namedOf(row.payrollProviderId, row.payrollProviderName),
});
