import {
  contains,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
} from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Viewable } from "@poc/fga";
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
import type { PayGroupMilestoneSetData } from "./pay-group-milestone-sets.server.ts";
import { payGroupColumns, payGroupOf } from "./pay-groups.server.ts";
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
import {
  hasPayGroupRunBy,
  payGroupRunBy,
} from "./payroll-provider-use.server.ts";
import { legalEntityViewable, paysWorkersOf } from "./workers.server.ts";

/** A Legal Entity, as the Schedules section names it. */
export interface ScheduleLegalEntity {
  id: string;
  legalName: string;
  /** For its flag. */
  country: Country;
}

/** A Legal Entity in the Schedules list, with its Pay groups beneath it. */
export interface ScheduleListing extends ScheduleLegalEntity {
  /**
   * Its Pay groups, open ones first, then Archived ones, each by name,
   * ignoring case, then id, each with whether it's Archived, the last day
   * of its last Live Schedule's period: how far its Live Schedules run,
   * `null` for none (its Regular cycle's), and its Drafts awaiting
   * approval, of every Cycle and Off-cycle, and how many of them are Out of
   * date.
   */
  payGroups: {
    id: string;
    name: string;
    archived: boolean;
    liveTo: string | null;
    drafts: number;
    outOfDate: number;
  }[];
}

/** A page of the Schedules list. */
export interface SchedulesPage {
  /** At most a page's size of Legal Entities, by legal name, then id. */
  legalEntities: ScheduleListing[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * A Pay group, as its Schedules page shows it, with its Legal Entity and
 * the Milestone set it uses now, at its latest version: `undefined` only
 * should it follow a default there's none of.
 */
export interface SchedulePayGroup {
  payGroup: PayGroup;
  /** With the Account it belongs to, `null` for an Internal one. */
  legalEntity: ScheduleLegalEntity & {
    archived: boolean;
    accountId: string | null;
  };
  milestoneSet: MilestoneSetWithVersion | undefined;
}

/**
 * An open Legal Entity, Internal or an Account's, with its open Pay
 * groups, as the Generate form offers them.
 */
export interface GeneratableLegalEntity {
  id: string;
  legalName: string;
  /** By name, ignoring case, then id: at least one. */
  payGroups: { id: string; name: string }[];
}

/** How many Drafts await approval, and how many of them are Out of date. */
export interface DraftReview {
  drafts: number;
  outOfDate: number;
}

/** What the Schedules section reads. */
export interface SchedulesData {
  /**
   * Page `page` (1 by default) of the open Legal Entities, or with
   * `archived` the Archived ones, whose legal name contains `query`,
   * ignoring case, by legal name, then id, `size` (`pageSize` by default)
   * to a page, each with its Pay groups. Every one for a blank query. Only
   * those of the Accounts `viewable` names, if it names any (ADR 0062), and
   * the Internal ones whose Pay groups Entities' Copy of Workers shows have
   * one of those Accounts' Workers, not Archived: their EOR workers'
   * Employer of record, with only those Pay groups, counting no Drafts (ADR
   * 0064). `all` by default. And, whoever they belong to, those with a Pay
   * group one of the Payroll providers `payrollProviders` runs now, with
   * only those Pay groups, counting no Drafts (ADR 0110): none by default.
   * A page past the end is the last.
   */
  searchSchedules(
    query: string,
    options?: {
      archived?: boolean;
      page?: number;
      size?: number;
      viewable?: Viewable;
      payrollProviders?: readonly string[];
    },
  ): Promise<SchedulesPage>;
  /**
   * The Pay group with `id`, Archived or not, with its Legal Entity and
   * its effective Milestone set's latest version: `undefined` for an
   * unknown or malformed id.
   */
  findSchedulePayGroup(
    id: string | undefined,
  ): Promise<SchedulePayGroup | undefined>;
  /**
   * Every open Legal Entity, Internal and Accounts', that has at least one
   * open Pay group, by legal name, then id, each with its open Pay groups:
   * what the Generate form offers, an Administrator's read alone.
   */
  listGeneratableLegalEntities(): Promise<GeneratableLegalEntity[]>;
  /**
   * Generates the Cycle `cycle`'s Schedules for the Pay periods whose
   * first days are `from` to `to`, by the User, as `generateSchedules`
   * says.
   */
  generateSchedules(
    cycle: CycleKey,
    range: { from: string; to: string },
  ): Promise<GenerateSchedulesResult>;
  /**
   * The Pay periods a Generation of the Cycle `cycle` would skip now,
   * with why, as `unmadePeriods` says: the Generate form's pre-check.
   */
  unmadePeriods(cycle: CycleKey): Promise<UnmadePeriod[]>;
  /**
   * The Pay group `payGroupId`'s Generations, newest first, as
   * `listGenerationsIn` says: none for an unknown id.
   */
  listGenerations(payGroupId: string): Promise<GenerationListing[]>;
  /** The Pay group `payGroupId`'s Drafts, by period: none for an unknown id. */
  listDrafts(payGroupId: string): Promise<DraftListing[]>;
  /**
   * The Pay group `payGroupId`'s Regular cycle's Schedules, by period,
   * each period's Draft and its versions, newest first: only the periods
   * that have any, none for an unknown id. Each Draft is recalculated,
   * saying whether it's Out of date.
   */
  listSchedules(payGroupId: string): Promise<ReviewedPeriod[]>;
  /**
   * The Cycle `cycle`'s Schedules, as `listSchedules` gives the Regular
   * cycle's: none for an unknown Pay group or cycle.
   */
  listCycleSchedules(cycle: CycleKey): Promise<ReviewedPeriod[]>;
  /**
   * The Off-cycle `offCycle`'s Schedules: its Draft, recalculated, saying
   * whether it's Out of date, and its versions, newest first. None for an
   * unknown Pay group or Off-cycle.
   */
  listOffCycleSchedules(offCycle: OffCycleKey): Promise<ReviewedOffCycle>;
  /**
   * Page `page` (1 by default) of the coming Pay dates of the Pay groups
   * `paidThrough` names, `size` (`pageSize` by default) to a page, as
   * `comingPayDatesIn` says, from `from`, an ISO date (today in UTC by
   * default).
   */
  searchPayDates(
    paidThrough: PaidThrough,
    options?: { from?: string; page?: number; size?: number },
  ): Promise<PayDatesPage>;
  /**
   * Why each of `schedules`' dates moved, by Schedule id, worked out
   * again from the Copy as it is now, as `movesIn` says.
   */
  explainMoves(
    schedules: readonly ListedSchedule<
      ScheduleInputs | OffCycleScheduleInputs
    >[],
  ): Promise<Map<string, MoveReason[][]>>;
  /**
   * The Pay group `payGroupId`'s Parties and their calendar for the
   * years `from` to `to`, as `scheduleCalendarOf` says: `undefined`
   * for an unknown or malformed id.
   */
  findScheduleCalendar(
    payGroupId: string,
    years: { from: number; to: number },
  ): Promise<ScheduleCalendar | undefined>;
  /**
   * Approves the Pay group `payGroupId`'s Drafts `draftIds` together, by
   * the User, as `approveSchedules` says.
   */
  approveSchedules(
    payGroupId: string,
    draftIds: readonly string[],
  ): Promise<ApproveSchedulesResult>;
  /**
   * Discards the Pay group `payGroupId`'s Drafts `draftIds` together, by
   * the User, as `discardSchedules` says.
   */
  discardSchedules(
    payGroupId: string,
    draftIds: readonly string[],
  ): Promise<DiscardSchedulesResult>;
  /**
   * How many Drafts await approval, of every Pay group, Cycle and Off-cycle,
   * and how many of them are Out of date, leaving out those that can only be
   * discarded: an Administrator's read alone.
   */
  countAllDrafts(): Promise<DraftReview>;
  /**
   * How many Drafts each of the Legal Entity `legalEntityId`'s Pay groups
   * has, and across how many of its Cycles, by the Pay group's id, only
   * those with any: what Archiving it, or them, would discard. None for an
   * unknown id.
   */
  countDrafts(legalEntityId: string): Promise<Record<string, DraftCount>>;
  /**
   * How many Drafts each of the Legal Entity `legalEntityId`'s
   * Supplementary cycles has, by the cycle's id, only those with any: what
   * Archiving it would discard. None for an unknown id.
   */
  countCycleDrafts(legalEntityId: string): Promise<Record<string, number>>;
  /**
   * Page `page` (1 by default) of the History of the Pay group
   * `payGroupId`'s Schedules, every Cycle's period's and Off-cycle's as
   * one, with its Off-cycles' own (record kind `off-cycle`), newest first,
   * `size` (`pageSize` by default) to a page: each Schedule Change's
   * `recordId` is `scheduleRecordIdOf` its key. None for an unknown id. A
   * page past the end is the last.
   */
  listScheduleChanges(
    payGroupId: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
}

/**
 * The Pay group `payGroupId`'s Schedules, by period, each Draft
 * recalculated: its Regular cycle's.
 */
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

/**
 * The Schedules section's reads and writes, in `db`, by `author`, finding
 * a Pay group's Milestone set with `milestoneSets`. Approvals announce
 * their Live Schedules to `publisher`, through the outbox.
 */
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
        page = 1,
        size = pageSize,
        viewable = "all",
        payrollProviders = [],
      } = {},
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("legalEntities")
        .where("archived", "=", archived)
        .where((eb) =>
          eb.or([
            legalEntityViewable(viewable),
            hasPayGroupRunBy(payrollProviders),
          ]),
        )
        .$if(pattern !== undefined, (qb) =>
          qb.where("legalName", "ilike", pattern!),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shownAt = shownPage(page, pages);
      const legalEntities = await matching
        .select(["id", "legalName", "country", "accountId"])
        .orderBy("legalName")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shownAt, size))
        .execute();
      // Those they see whole: the others' Pay groups are only the ones their
      // EOR workers are in, or their Payroll providers run, and those
      // Drafts are never theirs (ADRs 0064, 0110).
      const whole = legalEntities.flatMap(({ id, accountId }) =>
        viewable === "all" ||
        (accountId !== null && viewable.includes(accountId))
          ? [id]
          : [],
      );
      const payGroups =
        legalEntities.length === 0
          ? []
          : await db
              .selectFrom("payGroups")
              .innerJoin(
                "legalEntities",
                "legalEntities.id",
                "payGroups.legalEntityId",
              )
              .select([
                "payGroups.id",
                "payGroups.name",
                "payGroups.archived",
                "payGroups.legalEntityId",
              ])
              .select((eb) =>
                eb
                  .selectFrom("schedules")
                  .select((sb) =>
                    sb.fn.max("schedules.periodLastDay").as("liveTo"),
                  )
                  .whereRef("schedules.payGroupId", "=", "payGroups.id")
                  // Its Regular cycle's.
                  .where("schedules.supplementaryCycleId", "is", null)
                  .where("schedules.offCycleId", "is", null)
                  .where("schedules.state", "=", "live")
                  .as("liveTo"),
              )
              .where(
                "payGroups.legalEntityId",
                "in",
                legalEntities.map(({ id }) => id),
              )
              .where((eb) =>
                eb.or([
                  eb(
                    "payGroups.legalEntityId",
                    "=",
                    sql<string>`any(${whole}::text[])`,
                  ),
                  // Only an Internal one is an Employer of record: another
                  // Account's isn't theirs to see for a Misassigned Worker.
                  eb.and([
                    eb("legalEntities.accountId", "is", null),
                    paysWorkersOf(viewable),
                  ]),
                  payGroupRunBy(payrollProviders),
                ]),
              )
              .orderBy("payGroups.archived")
              .orderBy(sql`lower(pay_groups.name)`)
              .orderBy("payGroups.id")
              .execute();
      const counts = await Promise.all(
        payGroups.map(({ id, legalEntityId }) =>
          whole.includes(legalEntityId)
            ? awaitingApprovalCounts(db, id)
            : { drafts: 0, outOfDate: 0 },
        ),
      );
      return {
        legalEntities: legalEntities.map(({ id, legalName, country }) => ({
          id,
          legalName,
          country,
          payGroups: payGroups.flatMap(
            ({ legalEntityId, liveTo, ...payGroup }, index) =>
              legalEntityId === id
                ? [{ ...payGroup, liveTo: liveTo ?? null, ...counts[index]! }]
                : [],
          ),
        })),
        page: shownAt,
        pages,
      };
    },

    async listGeneratableLegalEntities() {
      const rows = await db
        .selectFrom("payGroups")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .select([
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
          "payGroups.id",
          "payGroups.name",
        ])
        .where("legalEntities.archived", "=", false)
        .where("payGroups.archived", "=", false)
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
