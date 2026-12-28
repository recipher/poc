import { getUser } from "@poc/auth/react-router.server";
import type { WorkerSummary } from "@poc/tools/time-home";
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
import { dayUnitOf } from "../lib/policies";
import { outsideEmployment } from "../lib/time-off";
import { mondayOf } from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";
import { dayOf, workingCalendarOf } from "../lib/working-days";
import { readWorkerYear } from "../lib/worker-year.server";

/** How many days ahead of today Coming up looks. */
const comingUpDays = 60;

/** How many items Coming up holds. */
const comingUpSize = 5;

// What Home is told, by the shape Home checks it by.
type WorkerAttention = WorkerSummary["attention"];
type HomeBalance = WorkerSummary["balances"][number];
type ComingUpItem = WorkerSummary["comingUp"]["items"][number];
type HomeTimesheet = NonNullable<WorkerSummary["timesheet"]>;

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
      // Home says days for calendar days until it can name them.
      unit: dayUnitOf(unit),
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
  if (policy.timesheet.timesheet.state === "off") {
    return { timesheet: null, missingTimesheetDays: 0 };
  }
  const firstDay = mondayOf(today);
  const timesheets = context.get(timesheetDataContext);
  const [days, missing] = await Promise.all([
    timesheets.days(worker.id, firstDay, addDays(firstDay, 6)),
    timesheets.missingDays(worker.id, nowOn(today)),
  ]);
  return {
    missingTimesheetDays: missing.length,
    timesheet: {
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
