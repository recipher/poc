import { contains, type Author } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { readHistory, type RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { MilestoneSetWithVersion } from "../lib/milestone-sets.ts";
import type { PayGroup } from "../lib/pay-groups.ts";
import { todayInUtc } from "../lib/schedules/pay-periods.ts";
import {
  regularCycleOf,
  type CycleKey,
  type OffCycleKey,
} from "../lib/schedules/schedule-keys.ts";
import type {
  MoveReason,
  OffCycleScheduleInputs,
  ScheduleInputs,
} from "../lib/schedules/schedule.ts";
import { ulid } from "../lib/ulid.ts";

import type { MilestoneSetsData } from "./milestone-sets.server.ts";
import { pageOfMatches, type Paged } from "./paging.server.ts";
import type { PayGroupMilestoneSetData } from "./pay-group-milestone-sets.server.ts";
import { payGroupColumns, payGroupOf } from "./pay-groups.server.ts";
import { generatablePayGroups } from "./bulk-generation-scope.server.ts";
import {
  generateSchedules,
  unmadePeriods,
  type GenerateSchedulesResult,
  type UnmadePeriod,
} from "./schedule-generation.server.ts";
import {
  approveSchedules,
  discardSchedules,
  type ApproveSchedulesResult,
  type DiscardSchedulesResult,
} from "./schedule-approval.server.ts";
import {
  cycleDraftCountsOf,
  draftCountsOf,
  type DraftCount,
} from "./schedule-archive.server.ts";
import {
  scheduleCalendarOf,
  type ScheduleCalendar,
} from "./schedule-calendar.server.ts";
import { movesIn } from "./schedule-moves.server.ts";
import {
  comingPayDatesIn,
  type PaidThrough,
  type PayDatesPage,
} from "./pay-dates.server.ts";
import {
  listGenerationsIn,
  type GenerationListing,
} from "./schedule-generations.server.ts";
import {
  recalculateDrafts,
  offCycleLandingOf,
  recalculateOffCycleDraft,
  type ReviewedOffCycle,
  type ReviewedPeriod,
} from "./schedule-recalculation.server.ts";
import {
  cyclesOfPayGroup,
  listDraftsIn,
  listOffCycleSchedulesIn,
  landedPayDateOf,
  listSchedulesIn,
  offCyclesOfPayGroup,
  type DraftListing,
  type ListedSchedule,
} from "./schedule-records.server.ts";
import { payGroupRunBy } from "./payroll-provider-use.server.ts";
import type { ListFilter, ManagedTeams } from "./legal-entity-access.server.ts";
import { legalEntityOperatedBy } from "./operations-teams.server.ts";
import { paysWorkersOf } from "./workers.server.ts";

export interface ScheduleLegalEntity {
  id: string;
  legalName: string;
  country: Country;
}

export interface ScheduleListing extends ScheduleLegalEntity {
  payGroups: {
    id: string;
    name: string;
    archived: boolean;
    liveTo: string | null;
    drafts: number;
    outOfDate: number;
  }[];
}

/** A page of Pay groups, which `total` counts too, under their Legal Entities. */
export interface SchedulesPage extends Paged {
  legalEntities: ScheduleListing[];
}

export interface SchedulePayGroup {
  payGroup: PayGroup;
  legalEntity: ScheduleLegalEntity & {
    archived: boolean;
    accountId: string | null;
  };
  milestoneSet: MilestoneSetWithVersion | undefined;
}

export interface GeneratableLegalEntity {
  id: string;
  legalName: string;
  payGroups: { id: string; name: string }[];
}

export interface DraftReview {
  drafts: number;
  outOfDate: number;
}

export interface SchedulesData {
  searchSchedules(
    query: string,
    options?: {
      archived?: boolean;
      page?: number;
      size?: number;
    } & Partial<ListFilter>,
  ): Promise<SchedulesPage>;
  findSchedulePayGroup(
    id: string | undefined,
  ): Promise<SchedulePayGroup | undefined>;
  listGeneratableLegalEntities(
    teams: ManagedTeams,
  ): Promise<GeneratableLegalEntity[]>;
  generateSchedules(
    cycle: CycleKey,
    range: { from: string; to: string },
  ): Promise<GenerateSchedulesResult>;
  unmadePeriods(cycle: CycleKey): Promise<UnmadePeriod[]>;
  listGenerations(payGroupId: string): Promise<GenerationListing[]>;
  listDrafts(payGroupId: string): Promise<DraftListing[]>;
  listSchedules(payGroupId: string): Promise<ReviewedPeriod[]>;
  listCycleSchedules(cycle: CycleKey): Promise<ReviewedPeriod[]>;
  listOffCycleSchedules(offCycle: OffCycleKey): Promise<ReviewedOffCycle>;
  searchPayDates(
    paidThrough: PaidThrough,
    options?: { from?: string; page?: number; size?: number },
  ): Promise<PayDatesPage>;
  explainMoves(
    schedules: readonly ListedSchedule<
      ScheduleInputs | OffCycleScheduleInputs
    >[],
  ): Promise<Map<string, MoveReason[][]>>;
  findScheduleCalendar(
    payGroupId: string,
    years: { from: number; to: number },
  ): Promise<ScheduleCalendar | undefined>;
  approveSchedules(
    payGroupId: string,
    draftIds: readonly string[],
  ): Promise<ApproveSchedulesResult>;
  discardSchedules(
    payGroupId: string,
    draftIds: readonly string[],
  ): Promise<DiscardSchedulesResult>;
  countAllDrafts(): Promise<DraftReview>;
  countDrafts(legalEntityId: string): Promise<Record<string, DraftCount>>;
  countCycleDrafts(legalEntityId: string): Promise<Record<string, number>>;
  listScheduleChanges(
    payGroupId: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
}

async function reviewedSchedulesOf(db: Kysely<DB>, payGroupId: string) {
  const cycle = regularCycleOf(payGroupId);
  return recalculateDrafts(db, cycle, await listSchedulesIn(db, cycle));
}

/**
 * How many Drafts the Pay group `payGroupId` has awaiting approval, of
 * every Cycle and Off-cycle, and how many are Out of date. One that can
 * only be discarded isn't counted: approving refuses one whose Pay period
 * is wholly past (UTC), or an Off-cycle's whose Pay date, as moved, is
 * (`approveSchedules`), and generating that one again won't help unless its
 * picked date now lands later. Change one rule, change the other.
 */
async function awaitingApprovalCounts(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<DraftReview> {
  const today = todayInUtc();
  const drafts = [];
  for (const { key } of await cyclesOfPayGroup(db, payGroupId)) {
    const periods = await recalculateDrafts(
      db,
      key,
      (await listSchedulesIn(db, key)).filter(({ last }) => last >= today),
    );
    drafts.push(...periods.flatMap(({ draft }) => (draft ? [draft] : [])));
  }
  for (const { key } of await offCyclesOfPayGroup(db, payGroupId)) {
    const { draft } = await recalculateOffCycleDraft(
      db,
      key,
      await listOffCycleSchedulesIn(db, key),
    );
    if (!draft) continue;
    const awaitsApproval =
      (await landedPayDateOf(db, draft.id)) >= today ||
      // Generating it again makes it one that does, as after a re-date.
      ((await offCycleLandingOf(db, key)) ?? "") >= today;
    if (awaitsApproval) drafts.push(draft);
  }
  return {
    drafts: drafts.length,
    outOfDate: drafts.filter(({ outOfDate }) => outOfDate).length,
  };
}

export function createSchedulesData(
  db: Kysely<DB>,
  author: Author,
  milestoneSets: Pick<MilestoneSetsData, "findMilestoneSet"> &
    Pick<PayGroupMilestoneSetData, "findEffectiveMilestoneSet">,
  publisher: Publisher<EntitiesEvent>,
): SchedulesData {
  return {
    generateSchedules: (cycle, range) =>
      generateSchedules(db, author, cycle, range),

    unmadePeriods: (cycle) => unmadePeriods(db, cycle),

    async listGenerations(payGroupId) {
      if (!ulid.test(payGroupId)) return [];
      return listGenerationsIn(db, payGroupId);
    },

    async listDrafts(payGroupId) {
      if (!ulid.test(payGroupId)) return [];
      return listDraftsIn(db, regularCycleOf(payGroupId));
    },

    async listSchedules(payGroupId) {
      if (!ulid.test(payGroupId)) return [];
      return reviewedSchedulesOf(db, payGroupId);
    },

    async listCycleSchedules(cycle) {
      if (
        !ulid.test(cycle.payGroupId) ||
        (cycle.kind === "supplementary" &&
          !ulid.test(cycle.supplementaryCycleId))
      ) {
        return [];
      }
      return recalculateDrafts(db, cycle, await listSchedulesIn(db, cycle));
    },

    async listOffCycleSchedules(offCycle) {
      if (!ulid.test(offCycle.payGroupId) || !ulid.test(offCycle.offCycleId)) {
        return { draft: undefined, versions: [] };
      }
      return recalculateOffCycleDraft(
        db,
        offCycle,
        await listOffCycleSchedulesIn(db, offCycle),
      );
    },

    searchPayDates: (paidThrough, { from = todayInUtc(), ...options } = {}) =>
      comingPayDatesIn(db, paidThrough, { ...options, from }),

    explainMoves: (schedules) => movesIn(db, schedules),

    async findScheduleCalendar(payGroupId, years) {
      if (!ulid.test(payGroupId)) return undefined;
      return scheduleCalendarOf(db, payGroupId, years);
    },

    approveSchedules: (payGroupId, draftIds) =>
      approveSchedules(db, author, payGroupId, draftIds, publisher),

    discardSchedules: (payGroupId, draftIds) =>
      discardSchedules(db, author, payGroupId, draftIds),

    async countAllDrafts() {
      // Only the Pay groups with a Draft, as each is recalculated.
      const drafted = await db
        .selectFrom("schedules")
        .select("payGroupId")
        .distinct()
        .where("state", "=", "draft")
        .execute();
      const counts = await Promise.all(
        drafted.map(({ payGroupId }) => awaitingApprovalCounts(db, payGroupId)),
      );
      return {
        drafts: counts.reduce((sum, { drafts }) => sum + drafts, 0),
        outOfDate: counts.reduce((sum, { outOfDate }) => sum + outOfDate, 0),
      };
    },

    async countDrafts(legalEntityId) {
      if (!ulid.test(legalEntityId)) return {};
      return draftCountsOf(db, legalEntityId);
    },

    async countCycleDrafts(legalEntityId) {
      if (!ulid.test(legalEntityId)) return {};
      return cycleDraftCountsOf(db, legalEntityId);
    },

    async listScheduleChanges(payGroupId, { page, size } = {}) {
      // A period's History outlives its Schedules, so the History itself
      // says which periods have one. A ULID holds no `%` or `_`.
      const periods = ulid.test(payGroupId)
        ? await db
            .selectFrom("history")
            .select("recordId")
            .distinct()
            .where("recordKind", "=", "schedule")
            .where("recordId", "like", `${payGroupId}/%`)
            .execute()
        : [];
      const offCycles = ulid.test(payGroupId)
        ? await db
            .selectFrom("offCycles")
            .select("id")
            .where("payGroupId", "=", payGroupId)
            .execute()
        : [];
      return readHistory(db, {
        records: [
          ...periods.map(({ recordId }) => ({
            record: "schedule",
            id: recordId,
          })),
          // An Off-cycle's own Changes are read here, not on its Legal
          // Entity's (ADR 0089).
          ...offCycles.map(({ id }) => ({ record: "off-cycle", id })),
        ],
        page,
        size,
      });
    },

    async searchSchedules(
      query,
      {
        archived = false,
        page,
        size,
        viewable = "all",
        payrollProviders = [],
        operationsTeams = [],
      } = {},
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("payGroups")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        // An Archived Legal Entity's count as Archived, whichever they are.
        .where((eb) => {
          const countsAsArchived = eb.or([
            eb("payGroups.archived", "=", true),
            eb("legalEntities.archived", "=", true),
          ]);
          return archived ? countsAsArchived : eb.not(countsAsArchived);
        })
        // Of a Legal Entity they don't see whole, only the Pay groups their
        // EOR workers are in, or their Payroll providers run (ADRs 0064, 0110).
        .where((eb) =>
          eb.or([
            viewable === "all"
              ? eb.lit(true)
              : eb(
                  "legalEntities.accountId",
                  "=",
                  sql<string>`any(${viewable}::text[])`,
                ),
            legalEntityOperatedBy(operationsTeams),
            // Only an Internal one is an Employer of record: another
            // Account's isn't theirs to see for a Misassigned Worker.
            eb.and([
              eb("legalEntities.accountId", "is", null),
              paysWorkersOf(viewable),
            ]),
            payGroupRunBy(payrollProviders),
          ]),
        )
        .$if(pattern !== undefined, (qb) =>
          qb.where("legalEntities.legalName", "ilike", pattern!),
        );
      const { paged, limit, offset } = await pageOfMatches(matching, {
        page,
        size,
      });
      const payGroups = await matching
        .select([
          "payGroups.id",
          "payGroups.name",
          "payGroups.archived",
          "payGroups.legalEntityId",
          "legalEntities.legalName",
          "legalEntities.country",
          "legalEntities.accountId",
          "legalEntities.operationsTeamId",
        ])
        .select((eb) =>
          eb
            .selectFrom("schedules")
            .select((sb) => sb.fn.max("schedules.periodLastDay").as("liveTo"))
            .whereRef("schedules.payGroupId", "=", "payGroups.id")
            // Its Regular cycle's.
            .where("schedules.supplementaryCycleId", "is", null)
            .where("schedules.offCycleId", "is", null)
            .where("schedules.state", "=", "live")
            .as("liveTo"),
        )
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .orderBy("payGroups.archived")
        .orderBy(sql`lower(pay_groups.name)`)
        .orderBy("payGroups.id")
        .limit(limit)
        .offset(offset)
        .execute();
      const counts = await Promise.all(
        payGroups.map(({ id, accountId, operationsTeamId }) =>
          // Drafts are only for who sees the Legal Entity whole.
          viewable === "all" ||
          (accountId !== null && viewable.includes(accountId)) ||
          (operationsTeamId !== null &&
            operationsTeams.includes(operationsTeamId))
            ? awaitingApprovalCounts(db, id)
            : { drafts: 0, outOfDate: 0 },
        ),
      );
      const legalEntities: ScheduleListing[] = [];
      for (const [
        index,
        { id, name, archived, liveTo, legalEntityId, legalName, country },
      ] of payGroups.entries()) {
        const payGroup = { id, name, archived, liveTo, ...counts[index]! };
        const last = legalEntities.at(-1);
        if (last?.id === legalEntityId) last.payGroups.push(payGroup);
        else
          legalEntities.push({
            id: legalEntityId,
            legalName,
            country,
            payGroups: [payGroup],
          });
      }
      return { legalEntities, ...paged };
    },

    async listGeneratableLegalEntities(teams) {
      const rows = await generatablePayGroups(db, teams)
        .select([
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
          "payGroups.id",
          "payGroups.name",
        ])
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .orderBy(sql`lower(pay_groups.name)`)
        .orderBy("payGroups.id")
        .execute();
      const legalEntities: GeneratableLegalEntity[] = [];
      for (const { legalEntityId, legalName, id, name } of rows) {
        const last = legalEntities.at(-1);
        if (last?.id === legalEntityId) last.payGroups.push({ id, name });
        else
          legalEntities.push({
            id: legalEntityId,
            legalName,
            payGroups: [{ id, name }],
          });
      }
      return legalEntities;
    },

    async findSchedulePayGroup(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      const row = await db
        .selectFrom("payGroups")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .select(payGroupColumns.map((column) => `payGroups.${column}` as const))
        .select([
          "legalEntities.legalName",
          "legalEntities.country as legalEntityCountry",
          "legalEntities.archived as legalEntityArchived",
          "legalEntities.accountId as legalEntityAccountId",
        ])
        .where("payGroups.id", "=", id)
        .executeTakeFirst();
      if (!row) return undefined;
      const {
        legalName,
        legalEntityCountry,
        legalEntityArchived,
        legalEntityAccountId,
        ...payGroup
      } = row;
      const effective = await milestoneSets.findEffectiveMilestoneSet(
        payGroup.legalEntityId,
        payGroup.id,
      );
      return {
        payGroup: payGroupOf(payGroup),
        milestoneSet:
          effective && (await milestoneSets.findMilestoneSet(effective.id)),
        legalEntity: {
          id: payGroup.legalEntityId,
          legalName,
          country: legalEntityCountry,
          archived: legalEntityArchived,
          accountId: legalEntityAccountId,
        },
      };
    },
  };
}
