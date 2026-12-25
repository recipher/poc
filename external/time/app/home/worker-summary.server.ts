import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import { homeDataContext } from "../data/home.server";
import { policiesDataContext } from "../data/policies.server";
import { timeOffDataContext } from "../data/time-off.server";
import type { WorkerPolicy } from "../data/time-off-reads.server";
import {
  type TimesheetDay,
  timesheetDataContext,
} from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { addDays, partsOf } from "../lib/days";
import { fgaContext } from "../lib/fga.server";
import { leaveYearHolding } from "../lib/leave-year";
import type { DayUnit } from "../lib/policies";
import { outsideEmployment, type StandingState } from "../lib/time-off";
import { mondayOf } from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";
import { dayOf, workingCalendarOf } from "../lib/working-days";
import { readWorkerYear } from "../lib/worker-year.server";

/** How many days ahead of today Coming up looks. */
const comingUpDays = 60;

/** How many items Coming up holds. */
const comingUpSize = 5;

/** What of a Worker's own needs their attention: how many of each. */
export interface WorkerAttention {
  /** Every Missing day, as My timesheet has them: none unless it's Required. */
  missingTimesheetDays: number;
  openAbsences: number;
  /** Carry-overs whose days would lapse within the reminder's window. */
  expiringCarryOvers: number;
  /** Requirements not yet booked, their last start within the reminder's window. */
  unbookedRequirements: number;
}

/** What's left of a Type's Entitlement in the Leave year today falls in. */
export interface HomeBalance {
  typeId: string;
  typeName: string;
  /** What its figures are in: days, or for hours, minutes. */
  unit: DayUnit;
  /** What's left once all that's booked and Requested is taken: below 0, over. */
  remaining: number;
  booked: number;
  requested: number;
}

/** Something in Coming up: Standing Time off, or a day off for everyone there. */
export type ComingUpItem =
  | {
      kind: "timeOff";
      id: string;
      typeName: string;
      state: StandingState;
      firstDay: string;
      /** `null` for Open Absence. */
      lastDay: string | null;
      startsAfternoon: boolean;
      endsMorning: boolean;
    }
  | { kind: "holiday"; date: string; name: string }
  | { kind: "closure"; date: string; name: string | null };

/** This week of a Worker's Timesheet, Monday to Sunday. */
export interface HomeTimesheet {
  state: "required" | "optional";
  week: { firstDay: string; lastDay: string };
  /** Days with a record, Not worked among them. */
  recordedDays: number;
  /** Days something is Expected of, those to come too. */
  expectedDays: number;
  missingDays: number;
  /** How today stands, never Missing: it isn't over. */
  today: "recorded" | "notWorked" | "notRecorded" | "nothingExpected";
}

/** `GET /home`'s `worker`: what Home shows a User of their own Worker. */
export interface WorkerSummary {
  attention: WorkerAttention;
  balances: HomeBalance[];
  comingUp: { items: ComingUpItem[]; hasMore: boolean };
  /** `null` while it's Off, whatever was recorded before. */
  timesheet: HomeTimesheet | null;
}

/**
 * What Home shows the request's User of their own Worker, the one My time
 * off is theirs for: none for a User who owns none, or whose is Archived.
 * Read by the functions My time off, My timesheet and the reminders read by,
 * so that Home says what they do. Throws `FgaUnavailable` when FGA doesn't
 * answer.
 */
export async function workerSummaryOf(
  context: Readonly<RouterContextProvider>,
): Promise<WorkerSummary | undefined> {
  const [workerId] = await context
    .get(timeDataContext)
    .ownedWorkers(context.get(fgaContext), getUser(context).email);
  if (workerId === undefined) return undefined;
  const found = await context.get(timeOffDataContext).workerPolicy(workerId);
  if (!found || found.worker.archived) return undefined;

  const today = context.get(todayContext);
  const homeData = context.get(homeDataContext);
  const [
    balances,
    { openAbsences, ...comingUp },
    { missingTimesheetDays, timesheet },
    expiringCarryOvers,
    unbookedRequirements,
  ] = await Promise.all([
    balancesNow(context, found, today),
    comingUpOf(context, found, today),
    timesheetNow(context, found, today),
    homeData.expiringCarryOvers(workerId, today),
    homeData.unbookedRequirements(found, today),
  ]);
  return {
    attention: {
      missingTimesheetDays,
      openAbsences,
      expiringCarryOvers,
      unbookedRequirements,
    },
    balances,
    comingUp,
    timesheet,
  };
}

/** Their Balances on My time off's cards, in the Leave year `today` falls in. */
async function balancesNow(
  context: Readonly<RouterContextProvider>,
  found: WorkerPolicy,
  today: string,
): Promise<HomeBalance[]> {
  const { year, bounds } = leaveYearHolding(found.leaveYears, today);
  const read = await readWorkerYear(
    {
      time: context.get(timeDataContext),
      timeOff: context.get(timeOffDataContext),
      policies: context.get(policiesDataContext),
    },
    found,
    year,
    today,
  );
  // One `year` may name two Leave years, where their start moved.
  return (read?.view.balances ?? [])
    .filter((balance) => balance.bounds.start === bounds.start)
    .map(({ type, unit, left, booked, awaiting }) => ({
      typeId: type.id,
      typeName: type.name,
      unit,
      remaining: left,
      booked,
      requested: awaiting,
    }));
}

/**
 * Their Standing Time off touching `today` to `comingUpDays` on, what's
 * under way among it, and each Fixed Holiday and Closure then that they'd
 * have worked (`dayOf`, so no Worked or Floating Holiday) while employed:
 * the first `comingUpSize` by first day; and how much of it is Open Absence.
 */
async function comingUpOf(
  context: Readonly<RouterContextProvider>,
  { worker }: WorkerPolicy,
  today: string,
): Promise<WorkerSummary["comingUp"] & { openAbsences: number }> {
  const to = addDays(today, comingUpDays);
  const years = [...new Set([partsOf(today).year, partsOf(to).year])];
  const [standing, input] = await Promise.all([
    context.get(timeOffDataContext).standingTimeOff(worker.id, today, to),
    context.get(timeDataContext).workingCalendarInput(worker.id, years),
  ]);
  const dated: { from: string; item: ComingUpItem }[] = standing.map(
    ({
      id,
      typeName,
      state,
      firstDay,
      lastDay,
      startsAfternoon,
      endsMorning,
    }) => ({
      from: firstDay,
      item: {
        kind: "timeOff",
        id,
        typeName,
        state,
        firstDay,
        lastDay,
        startsAfternoon,
        endsMorning,
      },
    }),
  );
  const calendar = input && workingCalendarOf(input);
  for (let date = today; calendar && date <= to; date = addDays(date, 1)) {
    if (outsideEmployment({ firstDay: date, lastDay: date }, worker)) continue;
    const day = dayOf(calendar, date);
    if (day.kind === "holiday" || day.kind === "closure") {
      dated.push({ from: date, item: { ...day, date } });
    }
  }
  // Stable, so Time off comes before a day off it starts on.
  dated.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return {
    items: dated.slice(0, comingUpSize).map(({ item }) => item),
    hasMore: dated.length > comingUpSize,
    openAbsences: standing.filter(({ lastDay }) => lastDay === null).length,
  };
}

/** Their Timesheet's week `today` is in, and every Missing day of theirs. */
async function timesheetNow(
  context: Readonly<RouterContextProvider>,
  { worker, policy }: WorkerPolicy,
  today: string,
): Promise<
  Pick<WorkerSummary, "timesheet"> &
    Pick<WorkerAttention, "missingTimesheetDays">
> {
  const { state } = policy.timesheet.timesheet;
  if (state === "off") return { timesheet: null, missingTimesheetDays: 0 };
  const firstDay = mondayOf(today);
  const lastDay = addDays(firstDay, 6);
  const timesheets = context.get(timesheetDataContext);
  const [days, missing] = await Promise.all([
    timesheets.days(worker.id, firstDay, lastDay),
    timesheets.missingDays(worker.id, nowOn(today)),
  ]);
  return {
    missingTimesheetDays: missing.length,
    timesheet: {
      state,
      week: { firstDay, lastDay },
      recordedDays: days.filter(isRecorded).length,
      expectedDays: days.filter(isExpected).length,
      missingDays: missing.filter((date) => date >= firstDay).length,
      today: standingOf(days.find(({ date }) => date === today)),
    },
  };
}

const isRecorded = ({ stretches, notWorked }: TimesheetDay) =>
  notWorked || stretches.length > 0;

const isExpected = ({ expected }: TimesheetDay) => (expected ?? 0) > 0;

/** How `day`, today, stands. */
function standingOf(day: TimesheetDay | undefined): HomeTimesheet["today"] {
  if (day?.notWorked) return "notWorked";
  if (day && isRecorded(day)) return "recorded";
  return day && isExpected(day) ? "notRecorded" : "nothingExpected";
}
