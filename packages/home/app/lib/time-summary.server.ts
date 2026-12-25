// What Time's `GET /home` answers (Time's README, "What Home shows"), and
// when Home asks for it.
import { isDate } from "@poc/ui/lib/date";
import type { RouterContextProvider } from "react-router";
import { z } from "zod";

import type { AppAnswer } from "./app-answer.ts";
import { askApp } from "./ask-app.server.ts";
import type { HomeOf } from "./home-of.server.ts";
import { timeNeeds, type TimeNeeds } from "./time-needs.ts";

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
  /** The one Account it's of, `null` for all: a Time a deploy behind doesn't say. */
  account: id.nullable().optional(),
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

/** What Time says of the User, each part there only for one who has it. */
export type TimeSummary = z.infer<typeof timeSummary>;

/** Time's answer, with what Home asked it for: nothing, and it's `absent`. */
export type TimeAnswer = AppAnswer<TimeSummary> & { asked: TimeNeeds };

/**
 * What Time shows the request's User, for what their `home` needs of it:
 * never asked for an Administrator.
 */
export async function askTime(
  context: Readonly<RouterContextProvider>,
  home: HomeOf,
): Promise<TimeAnswer> {
  const asked: TimeNeeds =
    home.view === "sections"
      ? timeNeeds(home.sections)
      : { worker: null, managed: null };
  if (!asked.worker && !asked.managed) return { kind: "absent", asked };

  const account = asked.managed?.account ?? null;
  const answer = await askApp(
    context,
    "time",
    (body) => {
      const { success, data } = timeSummary.safeParse(body);
      if (!success) return undefined;
      const { worker, manager } = data;
      return {
        worker,
        manager: manager && isOf(manager, account) ? manager : undefined,
      };
    },
    { query: { account: account ?? undefined } },
  );
  return { ...answer, asked };
}

/**
 * Whether `manager` is of the Account `asked` for, or of them all for none.
 * Time answers for every Account when it doesn't take that one for the
 * User's, as while its lists lag behind Home's. It says which it answered
 * for, but for a Time a deploy behind, whose rows alone can tell.
 */
const isOf = (
  { account, leaveToDecide, whosOff }: ManagerSummary,
  asked: string | null,
) =>
  account !== undefined
    ? account === asked
    : asked === null ||
      [
        ...leaveToDecide.items,
        ...whosOff.today,
        ...whosOff.upcoming.items,
      ].every((item) => item.account.id === asked);
