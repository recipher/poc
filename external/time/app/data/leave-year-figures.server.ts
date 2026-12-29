/**
 * Workers' Balances in any of their Leave years (ADR 0069), as every page,
 * Tool and job shows them: the one place that reads what a Balance is worked
 * out from, so no reader leaves any of it out. It takes no lock and stores
 * nothing. `TimeOffReads.leaveYearFigures` is a route's way to it.
 */
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { mayPause, waitingPeriodYoursFrom } from "../lib/accrual.ts";
import {
  type Adjustment,
  type Balance,
  balancesOf,
  type StandingDay,
} from "../lib/balances.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import { type EffectivePolicy, proRateByOf } from "../lib/effective-policy.ts";
import { floatingOf, type HeldHolidays } from "../lib/floating-holidays.ts";
import { groupedBy } from "../lib/grouped.ts";
import {
  leaveYearHolding,
  leaveYearsOf,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "../lib/leave-year.ts";
import { waitingPeriodIn } from "../lib/policies.ts";
import { protectsCalendarDays } from "../lib/protected-days.ts";
import { standingStates } from "../lib/time-off.ts";
import { workingDaysOf } from "../lib/units.ts";
import { dayLengthOf, workingCalendarOf } from "../lib/working-days.ts";
import {
  type EffectivePolicies,
  effectivePolicies,
  policyWorkerColumns,
} from "./effective-policies.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import {
  openSinceOf,
  readArrivalDays,
  readLeftOutDays,
  readOccasionDays,
  readStandingDays,
  readTimeOffTouching,
  type WorkerSpan,
} from "./standing-time-off.server.ts";
import { type TimeOffWorker, yearsTouching } from "./time-off-core.server.ts";
import { workingCalendarInputs } from "./workers.server.ts";

/** A Worker, with what of theirs holds for every Leave year. */
export interface WorkerFacts {
  worker: TimeOffWorker;
  /** Their Effective Policy, by the Policies in use now. */
  policy: EffectivePolicy;
  leaveYears: WorkerLeaveYears;
  /** Every Adjustment to their Entitlements, oldest first. */
  adjustments: Adjustment[];
  /** Every Carry-over of theirs, oldest Leave year first. */
  carryOvers: CarryOver[];
  /** What their Holidays are counted from, Floating or not (ADR 0078). */
  holidays: HeldHolidays;
}

/** One of a Worker's Leave years, worked out. */
export interface LeaveYearFigures {
  leaveYear: WorkerLeaveYear;
  /** One for each Type counted per Leave year, in their Policy's order. */
  balances: Balance[];
  /**
   * Each counted day in it of their Standing Time off of any Type, by date,
   * but for an Arrival or an Occasion: as `TimeOffReads.standingDays` says.
   */
  days: StandingDay[];
}

/** A Worker, with each Leave year asked for of theirs, in the order asked. */
export interface WorkerFigures extends WorkerFacts {
  years: LeaveYearFigures[];
}

/** Which figures are asked for, and as of when. */
export interface FiguresAsked {
  today: string;
  /**
   * The Leave years of each Worker to work out, from their own `leaveYears`:
   * the one `today` falls in unless given, and none is an answer.
   */
  years?: (facts: WorkerFacts) => readonly WorkerLeaveYear[];
  /**
   * Whether they're to fix those years' Carry-overs, each paused cut rounded
   * as a closed year's is (ADR 0097): only for making Carry-overs.
   */
  closes?: boolean;
  /**
   * How each Worker's Effective Policy is found, for a job that has read the
   * Policies already, or a page or Tool that has resolved one Worker's, so
   * all it says goes by the same reading.
   */
  policies?: Pick<EffectivePolicies, "policyOf">;
}

/**
 * The figures of each Worker with `workerIds`, by id, Archived ones and
 * leavers included: one Time doesn't hold isn't there. On `db`, or an open
 * transaction, whose own writes it sees. In as many queries for many
 * Workers as for one, but for one more per Country.
 */
export async function leaveYearFigures(
  db: Kysely<DB>,
  workerIds: readonly string[],
  {
    today,
    years = ({ leaveYears }) => [leaveYearHolding(leaveYears, today)],
    closes = false,
    policies,
  }: FiguresAsked,
): Promise<Map<string, WorkerFigures>> {
  const asked = (await readFacts(db, workerIds, policies)).map((facts) => {
    const leaveYears = years(facts);
    return { facts, leaveYears, span: spanOf(facts, leaveYears, today) };
  });
  const reading = asked.flatMap(({ facts, span }) =>
    span ? [{ facts, span }] : [],
  );
  const spans = reading.map(({ span }) => span);
  const open = openSinceOf(
    db,
    spans.map(({ workerId }) => workerId),
    today,
  );
  const [days, protecting, pausing] = await Promise.all([
    readStandingDays(db, spans, today, open),
    readProtectingDays(db, spans, today, open),
    readTimeOffTouching(
      db,
      reading.flatMap(({ facts: { policy, carryOvers }, span }) =>
        mayPause(policy, carryOvers) || protectsCalendarDays(policy.types)
          ? [span]
          : [],
      ),
      standingStates,
    ),
  ]);
  return new Map(
    asked.map(({ facts, leaveYears }) => {
      const { worker, policy, adjustments, carryOvers, holidays } = facts;
      const theirs = days.get(worker.id) ?? [];
      const holidaysOn = protectsCalendarDays(policy.types)
        ? workingCalendarOf({
            ...holidays,
            legalEntity: null,
            holidaysFloat: false,
          })
        : undefined;
      return [
        worker.id,
        {
          ...facts,
          years: leaveYears.map((leaveYear) => ({
            leaveYear,
            balances: balancesOf({
              leaveYear,
              leaveYears: facts.leaveYears,
              types: policy.types,
              startDate: worker.startDate,
              serviceDate: worker.serviceDate,
              leavingDate: worker.leavingDate,
              days: theirs,
              protectingDays: protecting.get(worker.id) ?? [],
              pausing: pausing.get(worker.id) ?? [],
              closes,
              today,
              adjustments,
              carryOvers,
              floatingInto: floatingOf(policy, holidays),
              standardDay: policy.standardDay.minutes,
              daysAWeek: holidays.workingWeek.length,
              holidaysOn,
              ...proRateByOf(policy, holidays),
            }),
            days: theirs.filter(
              ({ date }) =>
                date >= leaveYear.bounds.start && date <= leaveYear.bounds.end,
            ),
          })),
        },
      ];
    }),
  );
}

/** What holds for every Leave year of each Worker with `workerIds`. */
async function readFacts(
  db: Kysely<DB>,
  workerIds: readonly string[],
  policies: FiguresAsked["policies"],
): Promise<WorkerFacts[]> {
  if (workerIds.length === 0) return [];
  const [workers, { policyOf }, adjustments, carryOvers, holidays] =
    await Promise.all([
      db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select((eb) => [
          "workerCopies.id",
          "workerCopies.archived",
          ...policyWorkerColumns(eb),
        ])
        .where(
          "workerCopies.id",
          "=",
          sql<string>`any(${[...workerIds]}::text[])`,
        )
        .execute(),
      policies ?? effectivePolicies(db),
      readAdjustments(db, workerIds),
      readCarryOvers(db, workerIds),
      readHeldHolidays(db, workerIds),
    ]);
  const byWorker = ({ workerId }: { workerId: string }) => workerId;
  const adjustmentsOf = groupedBy(adjustments, byWorker, (its) => its);
  const carryOversOf = groupedBy(carryOvers, byWorker, (its) => its);
  return workers.flatMap(({ accountArchived, ...worker }) => {
    const held = holidays.get(worker.id);
    if (!held) return [];
    const policy = policyOf({ ...worker, accountArchived });
    const theirs = carryOversOf.get(worker.id) ?? [];
    return [
      {
        worker,
        policy,
        leaveYears: leaveYearsOf({
          leaveYear: policy.leaveYear,
          startDate: worker.startDate,
          carryOvers: theirs,
        }),
        adjustments: adjustmentsOf.get(worker.id) ?? [],
        carryOvers: theirs,
        holidays: held,
      },
    ];
  });
}

/**
 * The days whose Time off can move a figure of `asked`, some of a Worker's
 * Leave years, or none where none is asked for.
 *
 * A Leave year's own Time off decides its Balances: what's used of it, what
 * uses the days carried into it before they lapse, what pauses its Accrual,
 * and what would be protected at its end. One other year may matter. Where
 * one not yet over gives nothing, "None yet" says what the year does in
 * which the first of the Type is theirs (`noneYetOf`): the one holding their
 * Start date or, however long it is, the first day after a Waiting period.
 * A coming Step goes by their employment alone.
 */
function spanOf(
  { worker, policy, leaveYears }: WorkerFacts,
  asked: readonly WorkerLeaveYear[],
  today: string,
): WorkerSpan | undefined {
  if (asked.length === 0) return undefined;
  const { startDate } = worker;
  const waitedFor = asked.some(({ bounds }) => bounds.end >= today)
    ? [
        startDate,
        ...policy.types.flatMap(({ settings: { counting } }) => {
          if (counting.per !== "leaveYear") return [];
          const waiting = waitingPeriodIn(counting.waitingPeriod);
          return waiting ? [waitingPeriodYoursFrom(startDate, waiting)] : [];
        }),
      ].filter((day) => asked.some(({ bounds }) => bounds.end < day))
    : [];
  const reached = [
    ...asked,
    ...waitedFor.map((day) => leaveYearHolding(leaveYears, day)),
  ].map(({ bounds }) => bounds);
  return {
    workerId: worker.id,
    from: reached.map(({ start }) => start).sort()[0]!,
    to: reached
      .map(({ end }) => end)
      .sort()
      .at(-1)!,
  };
}

/**
 * The Working days in each of `spans` that never use a Balance but may
 * protect one (ADR 0085): those of leave for an Arrival or an Occasion, in
 * weeks or calendar days by the Worker's calendar, and those a Day count
 * leaves out, of that or of any other Time off.
 */
async function readProtectingDays(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  today: string,
  open: ReturnType<typeof openSinceOf>,
): Promise<Map<string, StandingDay[]>> {
  const [arrivalDays, occasionDays, leftOutDays] = await Promise.all([
    readArrivalDays(db, spans),
    readOccasionDays(db, spans, today, open),
    readLeftOutDays(db, spans, today, open),
  ]);
  const covering = spans.flatMap(({ workerId }) => {
    const days = [
      ...arrivalDays.get(workerId)!,
      ...occasionDays.get(workerId)!,
    ];
    const leftOut = leftOutDays.get(workerId)!;
    return days.length + leftOut.length > 0
      ? [{ workerId, days, leftOut }]
      : [];
  });
  const calendars = await workingCalendarInputs(
    db,
    covering.map(({ workerId }) => workerId),
    [
      ...new Set(
        covering.flatMap(({ days, leftOut }) =>
          [...days, ...leftOut].flatMap(({ date }) =>
            // A Holiday may be observed in the year before its own, or after.
            yearsTouching(addDays(date, -7), addDays(date, 7)),
          ),
        ),
      ),
    ],
  );
  return new Map(
    covering.map(({ workerId, days, leftOut }) => {
      const calendar = workingCalendarOf(calendars.get(workerId)!);
      const itsLeftOut = leftOut.map((day) => ({
        ...day,
        minutes: dayLengthOf(calendar, day.date),
      }));
      return [workerId, workingDaysOf([...days, ...itsLeftOut], calendar)];
    }),
  );
}
