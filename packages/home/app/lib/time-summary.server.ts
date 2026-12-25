// What Time's `GET /home` answers (Time's README, "What Home shows"), and
// when Home asks for it.
import { isDate } from "@poc/ui/lib/date";
import type { RouterContextProvider } from "react-router";
import { z } from "zod";

import type { AppAnswer } from "./app-answer.ts";
import { askApp } from "./ask-app.server.ts";
import type { HomeOf } from "./home-of.server.ts";

const count = z.int().nonnegative();
const id = z.string().min(1);
const day = z.string().refine(isDate);

/** Time off as each list has it: its Type and its days. */
const timeOff = z.object({
  id,
  typeName: z.string(),
  firstDay: day,
  /** `null` for an Open Absence. */
  lastDay: day.nullable(),
  startsAfternoon: z.boolean(),
  endsMorning: z.boolean(),
});

/** Time off of a Worker the User manages. */
const managedTimeOff = timeOff.extend({
  workerId: id,
  workerName: z.string(),
  account: z.object({ id, name: z.string() }),
});

const workerSummary = z.object({
  attention: z.object({
    missingTimesheetDays: count,
    openAbsences: count,
    expiringCarryOvers: count,
    unbookedRequirements: count,
  }),
  balances: z.array(
    z.object({
      typeId: id,
      typeName: z.string(),
      /** For hours, its figures are in minutes. */
      unit: z.enum(["days", "hours"]),
      /** What's left once booked and Requested are taken: below 0, over. */
      remaining: z.number(),
      booked: z.number(),
      requested: z.number(),
    }),
  ),
  comingUp: z.object({
    items: z.array(
      z.discriminatedUnion("kind", [
        timeOff.extend({
          kind: z.literal("timeOff"),
          state: z.enum(["requested", "approved", "recorded"]),
        }),
        z.object({ kind: z.literal("holiday"), date: day, name: z.string() }),
        z.object({
          kind: z.literal("closure"),
          date: day,
          name: z.string().nullable(),
        }),
      ]),
    ),
    hasMore: z.boolean(),
  }),
  /** `null` while it's Off. */
  timesheet: z
    .object({
      recordedDays: count,
      expectedDays: count,
      missingDays: count,
      today: z.enum([
        "recorded",
        "notWorked",
        "notRecorded",
        "nothingExpected",
      ]),
    })
    .nullable(),
});

const managerSummary = z.object({
  attention: z.object({
    requestedLeave: count,
    missingTimesheetDays: count,
    /** `workerId` is whose it is, when it's one alone. */
    openAbsences: z.object({ count, workerId: id.nullable() }),
    unbookedRequirements: count,
  }),
  leaveToDecide: z.object({
    items: z.array(
      managedTimeOff.extend({
        /** For hours, `amount` is minutes; for weeks, calendar days. */
        unit: z.enum(["days", "hours", "weeks", "calendarDays"]),
        amount: z.number(),
        warnings: z.array(z.enum(["limit", "deficit"])),
      }),
    ),
    hasMore: z.boolean(),
  }),
  whosOff: z.object({
    today: z.array(managedTimeOff),
    upcoming: z.object({
      items: z.array(managedTimeOff),
      hasMore: z.boolean(),
    }),
  }),
});

/** Whatever else it holds is dropped, as Time may be a deploy ahead. */
const timeSummary = z.object({
  worker: workerSummary.optional(),
  manager: managerSummary.optional(),
});

/** What Time says of the User's own Worker. */
export type WorkerSummary = z.infer<typeof workerSummary>;
/** What Time says of the Workers the User manages. */
export type ManagerSummary = z.infer<typeof managerSummary>;

/** Time's answer, with the Account the address asked for when it was asked. */
export interface TimeSummary extends z.infer<typeof timeSummary> {
  account: string | null;
}

/**
 * What Time shows the request's User, narrowed to the Account their `home`
 * is, which the address asked for as `account`. Asked only for a Worker in
 * use or an Account whose Workers they see: never for an Administrator, a
 * Payroll manager alone, or a section FGA didn't answer for.
 */
export async function askTime(
  context: Readonly<RouterContextProvider>,
  home: HomeOf,
  account: string | null,
): Promise<AppAnswer<TimeSummary>> {
  if (home.view !== "sections") return { kind: "absent" };
  const { worker, accounts } = home.sections;
  const works = worker !== null && worker !== "unavailable" && !worker.archived;
  const managed = accounts === "unavailable" ? null : accounts;
  if (!works && !managed?.hats.workforce.length) return { kind: "absent" };

  const scoped = managed?.scoped?.id;
  return askApp(
    context,
    "time",
    (body) => {
      const { success, data } = timeSummary.safeParse(body);
      if (!success) return undefined;
      const { worker, manager } = data;
      return {
        account,
        worker,
        manager: manager && isOf(manager, scoped) ? manager : undefined,
      };
    },
    { query: { account: scoped } },
  );
}

/**
 * Whether `manager` is of the Account `scoped` alone, when there is one: Time
 * answers for every Account when it doesn't take that one for theirs, as
 * while its lists lag behind Home's.
 */
const isOf = (
  { leaveToDecide, whosOff }: ManagerSummary,
  scoped: string | undefined,
) =>
  scoped === undefined ||
  [...leaveToDecide.items, ...whosOff.today, ...whosOff.upcoming.items].every(
    ({ account }) => account.id === scoped,
  );
