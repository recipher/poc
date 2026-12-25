/**
 * What Time's pages read of Time off: a Worker and their Effective Policy,
 * their Time off by state and day, opened Time off with its History, the
 * requests to decide and their clashes, who's off, and the Leave of the Workers a User is an Approver of.
 */
import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { offsetOf, pagesOf, shownPage } from "@poc/db/paging";
import type { Viewable } from "@poc/fga";
import { readHistory } from "@poc/history";
import { recordIdOfKey } from "@poc/tools/keys";
import { sql, type Kysely, type SelectQueryBuilder } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Adjustment, Balance, StandingDay } from "../lib/balances.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import type { ArrivalUnit, OccasionUnit } from "../lib/policies.ts";
import type { OccasionShown } from "../lib/occasions.ts";
import type { RollingAdjustment } from "../lib/rolling-adjustments.ts";
import type { OccasionChange } from "../lib/occasion-history.ts";
import type { ClashingTimeOff } from "../lib/clash.ts";
import type { HeldHolidays } from "../lib/floating-holidays.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import { leaveYearsOf, type WorkerLeaveYears } from "../lib/leave-year.ts";
import type { TimeOffChange } from "../lib/time-off-history.ts";
import {
  asTeamLeave,
  type CountedDay,
  halvesOn,
  type StandingState,
  standingState,
  standingStates,
  type TimeOffState,
} from "../lib/time-off.ts";
import { ulid } from "../lib/ulid.ts";
import { type Arrival, readArrivals } from "./arrivals.server.ts";
import { readCarryOvers } from "./carry-overs.server.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readFirstBalances } from "./first-balances.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { occasionHistory, readOccasions } from "./occasions.server.ts";
import { openSince } from "./open-absence.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { readRollingAdjustments } from "./rolling-adjustments.server.ts";
import { type DaysGiven, readDaysGiven } from "./days-given.server.ts";
import {
  countedOf,
  type TimeOff,
  type OverlappingTimeOff,
  type TimeOffWorker,
  minutesOf,
  totalOf,
  spansOf,
  timeOffQuery,
  timeOffOf,
} from "./time-off-core.server.ts";
import { requestsOfOthers } from "./workers.server.ts";
import { readClosedYears } from "./closed-years.server.ts";

/** Time off with its Type and its Worker's Copy, as a query. */
type TimeOffOfWorkers<Row> = SelectQueryBuilder<
  DB,
  "timeOff" | "types" | "workerCopies",
  Row
>;

/** `query` kept to the Workers among `managed`, every one for `"all"`. */
const among = <Row>(query: TimeOffOfWorkers<Row>, managed: Viewable) =>
  managed === "all"
    ? query
    : query.where(
        "timeOff.workerId",
        "=",
        sql<string>`any(${managed}::text[])`,
      );

/**
 * `query` kept to what who's off covers: Standing Time off of a Worker in
 * use among `managed`.
 */
const standingInUse = <Row>(query: TimeOffOfWorkers<Row>, managed: Viewable) =>
  among(query, managed)
    .where("timeOff.state", "in", standingStates)
    .where("workerCopies.archived", "=", false);

/** Open Absence as it stands today: its days so far, and what it runs into. */
export interface OpenSoFar {
  /** The Working days it counts so far, through today. */
  soFar: number;
  /** Their minutes, for a Type counted in hours. */
  soFarMinutes: number;
  /** The Standing Time off it runs into so far, whose days it doesn't count. */
  runsInto: OverlappingTimeOff[];
}

/** A Requested request, with the days it counts, for its card. */
export interface RequestToDecide extends TimeOff {
  counted: CountedDay[];
}

/**
 * The Account a Worker is on, for the clash their request makes: its name
 * ("Unknown account" when the Copy doesn't hold it), how many Workers in
 * use it has, them included, and its other Workers' Standing Time off.
 */
export interface AccountClashes {
  account: string;
  size: number;
  others: ClashingTimeOff[];
}

/** A Change in a Time off's History, `at` an ISO timestamp. */
export type TimeOffHistoryChange = TimeOffChange & { id: string };

/**
 * A Worker off on a day: a day their Standing Time off counts, and which
 * half, `null` for all day.
 */
export interface DayOff {
  date: string;
  workerId: string;
  workerName: string;
  timeOffId: string;
  typeId: string;
  typeName: string;
  state: StandingState;
  half: "morning" | "afternoon" | null;
}

/**
 * The Workers a User is an Approver of: those among `managed`, whose time
 * they may manage, other than those they own, `owned` (ADR 0071).
 */
export interface ApprovedFor {
  managed: Viewable;
  owned: readonly string[];
}

/**
 * One Worker's Leave, as the Team Tools list it: Standing, always with a
 * last day. What it's for stays in Time, so it has no `occasionId` to give
 * (ADR 0103).
 */
export interface TeamLeave extends Omit<TimeOff, "occasionId"> {
  workerName: string;
  /** Whether their Worker is Archived, as only a request's may be. */
  workerArchived: boolean;
  state: StandingState;
  lastDay: string;
  days: number;
}

/** A page of {@link TeamLeave}, and how much there is of it in all. */
export interface TeamLeavePage {
  leave: TeamLeave[];
  /** How many there are, whatever the page. */
  total: number;
  /** How many Workers they are of. */
  workers: number;
  page: number;
  pages: number;
}

/** A Worker, with what their Entitlements are worked out by. */
export interface WorkerPolicy {
  worker: TimeOffWorker;
  policy: EffectivePolicy;
  leaveYears: WorkerLeaveYears;
}

/** What Time's pages read of Time off. */
export interface TimeOffReads {
  /**
   * The Worker with `workerId`, their Effective Policy, resolved now from
   * the Policies in use, and their Leave years by it, or none when Time
   * doesn't hold them.
   */
  workerPolicy(workerId: string): Promise<WorkerPolicy | undefined>;
  /**
   * The first Balance on the cards of each Worker with `workerIds`, in the
   * Leave year `today` falls in, by Worker: of the first Type of their
   * Effective Policy counted per Leave year, and none for a Worker with no
   * such Type. All but what the year's end does to it, which isn't read.
   */
  firstBalances(
    workerIds: readonly string[],
    today: string,
  ): Promise<Map<string, Omit<Balance, "yearEnd">>>;
  /**
   * The Worker with `workerId`'s Standing Time off touching `from` to `to`,
   * by first day, with its Type: Open Absence too.
   */
  standingTimeOff(
    workerId: string,
    from: string,
    to: string,
  ): Promise<(TimeOff & { state: StandingState })[]>;
  /**
   * The runs of days given of the Time off with `ids` (ADR 0100), by
   * piece, then first day: what notice is judged from.
   */
  daysGiven(ids: readonly string[]): Promise<DaysGiven[]>;
  /**
   * The Worker with `workerId`'s Arrivals, oldest first, with the setting
   * each fixed for a Type and what it counts by `today`, those no longer
   * shown too. Only the Worker and their Approvers may read them: the
   * caller's to ask.
   */
  arrivals(workerId: string, today: string): Promise<Arrival[]>;
  /**
   * The Worker with `workerId`'s Occasions, by date, with the setting each
   * fixed and what it counts by `today`, Open Absence's days through it
   * too, and those with no Standing Time off. Only the Worker and their
   * Approvers may read them, or `occasionHistory`: the caller's to ask.
   */
  occasions(workerId: string, today: string): Promise<OccasionShown[]>;
  /**
   * The History of the Worker with `workerId`'s Occasion with `id`, newest
   * first, or none when they have no such Occasion.
   */
  occasionHistory(
    workerId: string,
    id: string,
  ): Promise<OccasionChange[] | undefined>;
  /**
   * Each counted day, from `from` to `to`, of the Worker with `workerId`'s
   * Standing Time off counted per Leave year or not at all, never for an
   * Arrival or an Occasion, so always Working days (ADR 0084), by date, with its Type and
   * state: what their Balances are worked out from (ADR 0069). Open Absence's days since its
   * last write, through `today`, are worked out now (ADR 0066).
   */
  standingDays(
    workerId: string,
    from: string,
    to: string,
    today: string,
  ): Promise<StandingDay[]>;
  /**
   * Each counted day, from `from` to `to`, of the Worker with `workerId`'s
   * Standing leave for an Arrival, by date, with its Type, state and the
   * unit its Arrival fixed: calendar days for weeks, else Working days.
   * Nothing of the Arrival itself.
   */
  arrivalDays(
    workerId: string,
    from: string,
    to: string,
  ): Promise<(StandingDay & { unit: ArrivalUnit })[]>;
  /**
   * As `arrivalDays`, for an Occasion, in the unit it fixed. Open Absence's
   * days since its last write, through `today`, are worked out now.
   */
  occasionDays(
    workerId: string,
    from: string,
    to: string,
    today: string,
  ): Promise<(StandingDay & { unit: OccasionUnit })[]>;
  /**
   * Each day from `from` to `to` that Standing Time off of a Worker in use
   * among `managed` (`"all"` for every Worker) counts, by date then the
   * Worker's name: the days it has counted, and an Open Absence's Working
   * days after those up to `today`, except a day the Worker's other Time
   * off holds.
   */
  offAmong(
    managed: Viewable,
    from: string,
    to: string,
    today: string,
  ): Promise<DayOff[]>;
  /**
   * The page `page` (the last, if past it) of `size` of the Leave of the
   * Workers a User is an Approver of, `approvedFor` (`isTeamLeave`: never
   * Absence, never Leave for an Arrival), by first day, then the Worker's
   * name: with `between`, what is Standing and touches `from` to `to`, of
   * those in use, as who's off is; with `toDecide`, what is Requested, of
   * every one of them, as Team counts the requests to decide: an Archived
   * Worker's too, though Archiving a Worker cancels theirs.
   */
  teamLeave(
    approvedFor: ApprovedFor,
    which: { between: { from: string; to: string } } | { toDecide: true },
    paging: { page: number; size: number },
  ): Promise<TeamLeavePage>;
  /**
   * Every Adjustment to the Worker with `workerId`'s Entitlements, of every
   * Type and Leave year, oldest first: what their Balances add up.
   */
  adjustments(workerId: string): Promise<Adjustment[]>;
  /**
   * Every Adjustment to the Worker with `workerId`'s Rolling periods, of
   * every Type, by date, each in the unit it was made in.
   */
  rollingAdjustments(workerId: string): Promise<RollingAdjustment[]>;
  /**
   * Every Carry-over of the Worker with `workerId`, of every Type and
   * Leave year, oldest first: what their Balances add, and what a closed
   * Leave year reads its Allowance from (ADR 0073).
   */
  carryOvers(workerId: string): Promise<CarryOver[]>;
  /**
   * What the Worker with `workerId`'s Floating Holidays are counted from
   * (ADR 0078), or none when the Copy doesn't hold them.
   */
  heldHolidays(workerId: string): Promise<HeldHolidays | undefined>;
  /**
   * The Time off the call with `key` of Time's Tool `tool` added, as it is
   * now, or none when the User has added nothing with it through that Tool
   * (`addTimeOff`'s `toolKey`): a key another User used isn't theirs to
   * read.
   */
  timeOffOfToolKey(used: {
    key: string;
    tool: string;
  }): Promise<TimeOff | undefined>;
  /**
   * Whether any User has used `key` with any of Time's Tools: once
   * `timeOffOfToolKey` finds nothing of this User's under it, another's,
   * which they can't use again (the table's key refuses it).
   */
  toolKeyTaken(key: string): Promise<boolean>;
  /**
   * The Worker with `workerId`'s Time off with `id`, in any state, with
   * its History newest first, or none when they have no such Time off.
   */
  ownTimeOff(
    workerId: string,
    id: string,
    today: string,
  ): Promise<
    | {
        timeOff: TimeOff;
        /** Its counted days, by date, each with its minutes. */
        counted: CountedDay[];
        history: TimeOffHistoryChange[];
        /** For Standing Open Absence, how it stands today. */
        open?: OpenSoFar;
      }
    | undefined
  >;
  /**
   * The Worker with `workerId`'s Declined and Cancelled Time off touching
   * `from` to `to`, by first day.
   */
  declinedAndCancelled(
    workerId: string,
    from: string,
    to: string,
  ): Promise<TimeOff[]>;
  /**
   * The Worker with `workerId`'s Requested requests, by first day, each
   * with the days it counts: the requests an Approver decides.
   */
  requestsToDecide(workerId: string): Promise<RequestToDecide[]>;
  /**
   * The Account of the Worker with `workerId`, and its other Workers in
   * use's Standing Time off counting any of `dates`, Requested included,
   * by the days it counts among them: an Open Absence counts those from
   * its first day to `today`. None for an Unallocated Worker, or one Time
   * doesn't hold.
   */
  accountClashes(
    workerId: string,
    dates: readonly string[],
    today: string,
  ): Promise<AccountClashes | undefined>;
}

/** Time's reads of Time off, the Policies read as `author`. */
export function createTimeOffReads(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): TimeOffReads {
  const policies = createPoliciesData(db, author, publisher);

  /** The Worker's Time off in `states` touching `from` to `to`. */
  const timeOffTouching = async <State extends TimeOffState>(
    workerId: string,
    from: string,
    to: string,
    states: readonly State[],
  ) => {
    const rows = await timeOffQuery(db)
      .where("timeOff.workerId", "=", workerId)
      .where("timeOff.state", "in", states)
      .where("timeOff.firstDay", "<=", to)
      .where((eb) =>
        eb.or([
          eb("timeOff.lastDay", "is", null),
          eb("timeOff.lastDay", ">=", from),
        ]),
      )
      .orderBy("timeOff.firstDay")
      .orderBy("timeOff.id")
      .execute();
    // The query keeps only rows in `states`.
    return rows.map(timeOffOf) as (TimeOff & { state: State })[];
  };

  const reads: TimeOffReads = {
    async workerPolicy(workerId) {
      if (!ulid.test(workerId)) return undefined;
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select([
          "workerCopies.id",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.archived",
          "workerCopies.startDate",
          "workerCopies.serviceDate",
          "workerCopies.leavingDate",
          "accountCopies.archived as accountArchived",
        ])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker) return undefined;
      const [inUse, types, closedYears] = await Promise.all([
        policies.policiesInUse(),
        policies.listTypes(),
        readClosedYears(db, [workerId]),
      ]);
      const { accountArchived, ...rest } = worker;
      const policy = effectivePolicy({
        policies: inUse,
        types,
        worker: rest,
        accountArchived: accountArchived ?? false,
      });
      return {
        worker: rest,
        policy,
        leaveYears: leaveYearsOf({
          leaveYear: policy.leaveYear,
          startDate: rest.startDate,
          carryOvers: closedYears.get(workerId) ?? [],
        }),
      };
    },

    firstBalances(workerIds, today) {
      return readFirstBalances(
        db,
        { policies, timeOff: reads },
        workerIds,
        today,
      );
    },

    standingTimeOff(workerId, from, to) {
      return timeOffTouching(workerId, from, to, standingStates);
    },

    daysGiven(ids) {
      return readDaysGiven(db, ids);
    },

    declinedAndCancelled(workerId, from, to) {
      return timeOffTouching(workerId, from, to, ["declined", "cancelled"]);
    },

    async toolKeyTaken(key) {
      const row = await db
        .selectFrom("toolKeys")
        .select("key")
        .where("key", "=", key)
        .executeTakeFirst();
      return row !== undefined;
    },

    async timeOffOfToolKey(used) {
      const id = await recordIdOfKey(db, { ...used, userSub: author.id });
      if (id === undefined) return undefined;
      const row = await timeOffQuery(db)
        .where("timeOff.id", "=", id)
        .executeTakeFirst();
      return row && timeOffOf(row);
    },

    async ownTimeOff(workerId, id, today) {
      if (!ulid.test(id)) return undefined;
      const row = await timeOffQuery(db)
        .where("timeOff.id", "=", id)
        .where("timeOff.workerId", "=", workerId)
        .executeTakeFirst();
      if (!row) return undefined;
      const { changes } = await readHistory(db, {
        record: "time-off",
        id,
        size: 100,
      });
      const timeOff = timeOffOf(row);
      const counted = await countedOf(db, id);
      const since =
        timeOff.lastDay === null && timeOff.state === "recorded"
          ? await openSince(db, workerId, today)
          : undefined;
      return {
        timeOff,
        counted,
        ...(since && since.open.id === id
          ? {
              open: {
                soFar: Number(row.days ?? 0) + totalOf(since.days),
                soFarMinutes: minutesOf(counted) + minutesOf(since.days),
                runsInto: since.runsInto,
              },
            }
          : {}),
        history: changes.map((change) => ({
          id: change.id,
          kind: change.kind,
          by: change.by,
          at: change.at.toISOString(),
          before: change.before,
          after: change.after,
          ...(change.reason ? { reason: change.reason } : {}),
        })),
      };
    },

    async requestsToDecide(workerId) {
      const rows = (
        await timeOffQuery(db)
          .where("timeOff.workerId", "=", workerId)
          .where("timeOff.state", "=", "requested")
          .orderBy("timeOff.firstDay")
          .orderBy("timeOff.id")
          .execute()
      ).map(timeOffOf);
      if (rows.length === 0) return [];
      const days = await db
        .selectFrom("timeOffDays")
        .select(["timeOffId", "date", "amount", "minutes"])
        .where(
          "timeOffId",
          "in",
          rows.map(({ id }) => id),
        )
        .orderBy("date")
        .execute();
      return rows.map((row) => ({
        ...row,
        counted: days
          .filter(({ timeOffId }) => timeOffId === row.id)
          .map(({ date, amount, minutes }) => ({
            date,
            amount: Number(amount),
            minutes,
          })),
      }));
    },

    async accountClashes(workerId, dates, today) {
      if (!ulid.test(workerId)) return undefined;
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select(["workerCopies.accountId", "accountCopies.name"])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker?.accountId) return undefined;
      const { accountId } = worker;
      const { size } = await db
        .selectFrom("workerCopies")
        .select((eb) => eb.fn.countAll<string>().as("size"))
        .where("accountId", "=", accountId)
        .where("archived", "=", false)
        .executeTakeFirstOrThrow();
      const account = worker.name ?? "Unknown account";
      const sorted = [...dates].sort();
      const [from, to] = [sorted[0], sorted.at(-1)];
      if (from === undefined || to === undefined) {
        return { account, size: Number(size), others: [] };
      }
      const rows = await db
        .selectFrom("timeOff")
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .innerJoin("types", "types.id", "timeOff.typeId")
        .select([
          "timeOff.id",
          "timeOff.workerId",
          "workerCopies.name as workerName",
          "types.name as typeName",
          "timeOff.state",
          "timeOff.firstDay",
          "timeOff.lastDay",
        ])
        .where("workerCopies.accountId", "=", accountId)
        .where("workerCopies.archived", "=", false)
        .where("workerCopies.id", "!=", workerId)
        .where("timeOff.state", "in", standingStates)
        .where("timeOff.firstDay", "<=", to)
        .where((eb) =>
          eb.or([
            eb("timeOff.lastDay", "is", null),
            eb("timeOff.lastDay", ">=", from),
          ]),
        )
        .orderBy("workerCopies.name")
        .orderBy("timeOff.firstDay")
        .orderBy("timeOff.id")
        .execute();
      const counted =
        rows.length === 0
          ? []
          : await db
              .selectFrom("timeOffDays")
              .select(["timeOffId", "date"])
              .where(
                "timeOffId",
                "in",
                rows.map(({ id }) => id),
              )
              .where("date", ">=", from)
              .where("date", "<=", to)
              .execute();
      const others = rows.map((row): ClashingTimeOff => {
        const theirs = new Set(
          counted
            .filter(({ timeOffId }) => timeOffId === row.id)
            .map(({ date }) => date),
        );
        // An Open Absence holds the days from its first to today.
        if (row.lastDay === null) {
          for (const date of sorted) {
            if (date >= row.firstDay && date <= today) theirs.add(date);
          }
        }
        return {
          workerId: row.workerId,
          workerName: row.workerName,
          typeName: row.typeName,
          state: row.state as ClashingTimeOff["state"],
          dates: sorted.filter((date) => theirs.has(date)),
        };
      });
      return { account, size: Number(size), others };
    },

    async standingDays(workerId, from, to, today) {
      const [rows, since] = await Promise.all([
        db
          .selectFrom("timeOffDays")
          .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
          .select([
            "timeOff.typeId",
            "timeOff.state",
            "timeOffDays.date",
            "timeOffDays.amount",
            "timeOffDays.minutes",
          ])
          .where("timeOff.workerId", "=", workerId)
          .where("timeOff.state", "in", standingStates)
          // Time off for an Arrival or an Occasion counts against it alone,
          // in its own unit.
          .where("timeOff.arrivalId", "is", null)
          .where("timeOff.occasionId", "is", null)
          .where("timeOffDays.date", ">=", from)
          .where("timeOffDays.date", "<=", to)
          .orderBy("timeOffDays.date")
          .orderBy("timeOff.id")
          .execute(),
        openSince(db, workerId, today),
      ]);
      const stored = rows.map((row) => ({
        typeId: row.typeId,
        state: row.state as StandingDay["state"],
        date: row.date,
        amount: Number(row.amount),
        minutes: row.minutes,
      }));
      if (!since || since.open.occasionId !== null) return stored;
      const workedOut = since.days
        .filter(({ date }) => date >= from && date <= to)
        .map(({ date, amount, minutes }) => ({
          typeId: since.open.typeId,
          state: "recorded" as const,
          date,
          amount,
          minutes,
        }));
      return [...stored, ...workedOut].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
    },

    async arrivalDays(workerId, from, to) {
      const rows = await db
        .selectFrom("timeOffDays")
        .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
        .innerJoin("arrivalTypes", (join) =>
          join
            .onRef("arrivalTypes.arrivalId", "=", "timeOff.arrivalId")
            .onRef("arrivalTypes.typeId", "=", "timeOff.typeId"),
        )
        .select([
          "timeOff.typeId",
          "timeOff.state",
          "timeOffDays.date",
          "timeOffDays.amount",
          "timeOffDays.minutes",
          "arrivalTypes.unit",
        ])
        .where("timeOff.workerId", "=", workerId)
        .where("timeOff.state", "in", standingStates)
        .where("timeOffDays.date", ">=", from)
        .where("timeOffDays.date", "<=", to)
        .orderBy("timeOffDays.date")
        .orderBy("timeOff.id")
        .execute();
      return rows.map((row) => ({
        typeId: row.typeId,
        state: row.state as StandingDay["state"],
        date: row.date,
        amount: Number(row.amount),
        minutes: row.minutes,
        unit: row.unit as ArrivalUnit,
      }));
    },

    async occasionDays(workerId, from, to, today) {
      const [rows, since] = await Promise.all([
        db
          .selectFrom("timeOffDays")
          .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
          .innerJoin("occasions", "occasions.id", "timeOff.occasionId")
          .select([
            "timeOff.typeId",
            "timeOff.state",
            "timeOffDays.date",
            "timeOffDays.amount",
            "timeOffDays.minutes",
            "occasions.unit",
          ])
          .where("timeOff.workerId", "=", workerId)
          .where("timeOff.state", "in", standingStates)
          .where("timeOffDays.date", ">=", from)
          .where("timeOffDays.date", "<=", to)
          .orderBy("timeOffDays.date")
          .orderBy("timeOff.id")
          .execute(),
        openSince(db, workerId, today),
      ]);
      const stored = rows.map(({ amount, state, ...row }) => ({
        ...row,
        state: standingState(state),
        amount: Number(amount),
      }));
      const unit = since?.open.occasionUnit ?? null;
      if (!since || unit === null) return stored;
      return [
        ...stored,
        ...since.days
          .filter(({ date }) => date >= from && date <= to)
          .map((day) => ({
            ...day,
            typeId: since.open.typeId,
            state: "recorded" as const,
            unit,
          })),
      ].sort((a, b) => a.date.localeCompare(b.date));
    },

    async offAmong(managed, from, to, today) {
      const standing = standingInUse(
        db
          .selectFrom("timeOff")
          .innerJoin("types", "types.id", "timeOff.typeId")
          .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId"),
        managed,
      ).select([
        "timeOff.id as timeOffId",
        "timeOff.workerId",
        "workerCopies.name as workerName",
        "timeOff.typeId",
        "types.name as typeName",
        "timeOff.state",
        "timeOff.firstDay",
        "timeOff.startsAfternoon",
      ]);
      const [counted, open] = await Promise.all([
        standing
          .innerJoin("timeOffDays", "timeOffDays.timeOffId", "timeOff.id")
          .select(["timeOffDays.date", "timeOffDays.amount"])
          .where("timeOffDays.date", ">=", from)
          .where("timeOffDays.date", "<=", to)
          .execute(),
        // Open Absence counts its days since its last write on read.
        standing
          .where("timeOff.lastDay", "is", null)
          .where("timeOff.firstDay", "<=", to < today ? to : today)
          .execute(),
      ]);
      const off: DayOff[] = counted.map((row) => ({
        date: row.date,
        workerId: row.workerId,
        workerName: row.workerName,
        timeOffId: row.timeOffId,
        typeId: row.typeId,
        typeName: row.typeName,
        state: standingState(row.state),
        half:
          Number(row.amount) === 1
            ? null
            : row.date === row.firstDay && row.startsAfternoon
              ? "afternoon"
              : "morning",
      }));
      for (const absence of open) {
        const since = await openSince(db, absence.workerId, today);
        if (!since || since.open.id !== absence.timeOffId) continue;
        const others = spansOf(since.runsInto);
        for (const { date, amount } of since.days) {
          if (date < from || date > to) continue;
          off.push({
            date,
            workerId: absence.workerId,
            workerName: absence.workerName,
            timeOffId: absence.timeOffId,
            typeId: absence.typeId,
            typeName: absence.typeName,
            state: standingState(absence.state),
            half:
              amount === 1
                ? null
                : (date === absence.firstDay && absence.startsAfternoon) ||
                    others.some((other) => halvesOn(other, date).morning)
                  ? "afternoon"
                  : "morning",
          });
        }
      }
      return off.sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.workerName.localeCompare(b.workerName) ||
          a.workerId.localeCompare(b.workerId) ||
          (a.half === "afternoon" ? 1 : 0) - (b.half === "afternoon" ? 1 : 0),
      );
    },

    async teamLeave({ managed, owned }, which, { page, size }) {
      // `isTeamLeave`, as a query.
      const leave = timeOffQuery(db)
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .where("types.family", "=", "leave")
        .where("timeOff.arrivalId", "is", null);
      const matching =
        "between" in which
          ? standingInUse(leave, managed)
              .$if(owned.length > 0, (query) =>
                query.where(
                  "timeOff.workerId",
                  "!=",
                  sql<string>`all(${[...owned]}::text[])`,
                ),
              )
              .where("timeOff.firstDay", "<=", which.between.to)
              .where("timeOff.lastDay", ">=", which.between.from)
          : among(leave, managed).where(
              "timeOff.id",
              "in",
              requestsOfOthers(db, owned).select("timeOff.id"),
            );
      // Counted first, so a page past the end can show the last instead.
      const { total, workers } = await matching
        .clearSelect()
        .select((eb) => [
          eb.fn.countAll<string>().as("total"),
          eb.fn.count<string>("timeOff.workerId").distinct().as("workers"),
        ])
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(total), size);
      const shown = shownPage(page, pages);
      const rows = await matching
        .select([
          "workerCopies.name as workerName",
          "workerCopies.archived as workerArchived",
        ])
        .orderBy("timeOff.firstDay")
        .orderBy("workerCopies.name")
        .orderBy("timeOff.id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return {
        leave: rows.flatMap(({ workerName, workerArchived, ...row }) => {
          // The query keeps to it, so this leaves out nothing.
          const { occasionId, ...piece } = timeOffOf(row);
          void occasionId;
          const leave = asTeamLeave(piece);
          return leave
            ? [
                {
                  ...leave,
                  // Either query keeps to Standing Time off.
                  state: standingState(leave.state),
                  workerName,
                  workerArchived,
                },
              ]
            : [];
        }),
        total: Number(total),
        workers: Number(workers),
        page: shown,
        pages,
      };
    },

    async arrivals(workerId, today) {
      if (!ulid.test(workerId)) return [];
      return readArrivals(db, workerId, today);
    },

    async occasions(workerId, today) {
      if (!ulid.test(workerId)) return [];
      return readOccasions(
        db,
        workerId,
        today,
        await openSince(db, workerId, today),
      );
    },

    async occasionHistory(workerId, id) {
      const its = await db
        .selectFrom("occasions")
        .select("id")
        .where("id", "=", id)
        .where("workerId", "=", workerId)
        .executeTakeFirst();
      return its && occasionHistory(db, id);
    },

    async adjustments(workerId) {
      return readAdjustments(db, [workerId]);
    },

    async rollingAdjustments(workerId) {
      return readRollingAdjustments(db, [workerId]);
    },

    async carryOvers(workerId) {
      return readCarryOvers(db, [workerId]);
    },

    async heldHolidays(workerId) {
      return (await readHeldHolidays(db, [workerId])).get(workerId);
    },
  };
  return reads;
}
