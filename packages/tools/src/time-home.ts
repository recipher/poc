// What Time's `GET /home` answers, and Home reads: Time's types and Home's
// check are both this. Each side may run it a deploy behind the other, so
// change it by expand and contract (ADR 0024): add a field as `.optional()`;
// have Home take a new enum value or `kind` a deploy before Time gives one;
// and take a field away only once no Home that needs it is running.
import { z } from "zod";

const count = z.int().nonnegative();
const id = z.string().min(1);
const day = z.iso.date();

/** Time off as each list has it: its Type and its days. */
const timeOff = z.object({
  id,
  typeName: z.string(),
  firstDay: day,
  /** `null` for Open Absence. */
  lastDay: day.nullable(),
  startsAfternoon: z.boolean(),
  endsMorning: z.boolean(),
});

/** The kinds of approver an Approval step may name. `hr_team` is ours. */
const approverKind = z.enum([
  "workforce_manager",
  "hr_manager",
  "account_owner",
  "hr_team",
]);

const isApproverKind = (kind: string): kind is ApproverKind =>
  approverKind.safeParse(kind).success;

const account = z.object({ id, name: z.string() });

/** A Worker's Time off, as either of a manager's lists says whose it is. */
const managedTimeOff = timeOff.extend({
  workerId: id,
  workerName: z.string(),
  account,
});

const coveredTimeOff = managedTimeOff.extend({
  /** `null` when the Worker is Unallocated. */
  account: account.nullable(),
  country: z.string(),
});

const workerSummary = z.object({
  /** What of the Worker's own needs their attention: how many of each. */
  attention: z.object({
    /** Every Missing day, as My timesheet has them: none unless it's Required. */
    missingTimesheetDays: count,
    openAbsences: count,
    /** Carry-overs whose days would lapse within the reminder's window. */
    expiringCarryOvers: count,
    /** Requirements not yet booked, their last start within the reminder's window. */
    unbookedRequirements: count,
  }),
  /** What's left of each Type's Entitlement in the Leave year today falls in. */
  balances: z.array(
    z.object({
      typeId: id,
      typeName: z.string(),
      /** What its figures are in: Working or calendar days, or for hours, minutes. */
      unit: z.enum(["days", "hours", "calendarDays"]),
      /** What's left once all that's booked and Requested is taken: below 0, over. */
      remaining: z.number(),
      booked: z.number(),
      requested: z.number(),
    }),
  ),
  /** Standing Time off, and the days off for everyone there. */
  comingUp: z.object({
    items: z.array(
      z.discriminatedUnion("kind", [
        timeOff.extend({
          kind: z.literal("timeOff"),
          state: z.enum(["requested", "approved", "recorded"]),
          /**
           * Whom a Requested one waits for: the kinds its current Approval
           * step names, any of whom may pass it. A kind not known here is
           * left out, so it may be empty. Missing from a Time a deploy
           * behind.
           */
          waitsFor: z
            .array(z.string())
            .transform((kinds) => kinds.filter(isApproverKind))
            .optional(),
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
  /**
   * This week of the Worker's Timesheet, Monday to Sunday, or `null` while
   * it's Off, whatever was recorded before.
   */
  timesheet: z
    .object({
      /** Days with a record, Not worked among them. */
      recordedDays: count,
      /** Days something is Expected of, those to come too. */
      expectedDays: count,
      missingDays: count,
      /** How today stands, never Missing: it isn't over. */
      today: z.enum([
        "recorded",
        "notWorked",
        "notRecorded",
        "nothingExpected",
      ]),
    })
    .nullable(),
});

/** What of some Workers needs attention, never of the User's own Worker. */
const teamAttention = z.object({
  /** Requests awaiting a decision. */
  requestedLeave: count,
  /** Missing days in the last 4 weeks, as Team's list counts them. */
  missingTimesheetDays: count,
  /** Workers off with no end date, and which when it's one alone. */
  openAbsences: z.object({ count, workerId: id.nullable() }),
  /** Requirements not yet booked, their last start within the reminder's window. */
  unbookedRequirements: count,
});

/** What a request awaiting a decision says besides its Time off. */
const request = {
  /** What `amount` is in: for hours, minutes; for weeks, calendar days. */
  unit: z.enum(["days", "hours", "weeks", "calendarDays"]),
  amount: z.number(),
  /** What its card in Team flags, of a Limit broken or a deficit. */
  warnings: z.array(z.enum(["limit", "deficit"])),
};

const managerSummary = z.object({
  /**
   * The id of the one Account it's all of, or `null` when it's of every one
   * the User manages, so that Home shows nothing under another's name.
   * Missing from a Time a deploy behind.
   */
  account: id.nullable().optional(),
  attention: teamAttention,
  /** Requests awaiting a decision. */
  leaveToDecide: z.object({
    items: z.array(managedTimeOff.extend(request)),
    hasMore: z.boolean(),
  }),
  /** Time off that's confirmed, so never Requested. */
  whosOff: z.object({
    today: z.array(managedTimeOff),
    upcoming: z.object({
      items: z.array(managedTimeOff),
      hasMore: z.boolean(),
    }),
  }),
});

const coveredSummary = z.object({
  /**
   * Of the Unallocated alone, as an Account's Workers are for its Owner,
   * Workforce managers and HR managers to see to. Its `requestedLeave` may
   * also count requests at an Approval step that names the HR team alone
   * (ADR 0126).
   */
  attention: teamAttention,
  /** The requests `requestedLeave` counts. */
  leaveToDecide: z.object({
    items: z.array(coveredTimeOff.extend(request)),
    hasMore: z.boolean(),
  }),
  /** Time off that's confirmed, of every Worker covered. */
  whosOff: z.object({
    today: z.array(coveredTimeOff),
    upcoming: z.object({
      items: z.array(coveredTimeOff),
      hasMore: z.boolean(),
    }),
  }),
});

/**
 * Time's whole answer, each part there only for a User who has it. Read by
 * it, whatever else the answer holds is dropped, as Time may be a deploy
 * ahead.
 */
export const timeSummary = z.object({
  worker: workerSummary.optional(),
  manager: managerSummary.optional(),
  /**
   * Of the Workers the User's HR teams cover (ADR 0123), for a Home that asks
   * for it with `?covered`. Missing from a Time a deploy behind.
   */
  covered: coveredSummary.optional(),
});

export type TimeSummary = z.infer<typeof timeSummary>;
export type ApproverKind = z.infer<typeof approverKind>;

export type WorkerSummary = z.infer<typeof workerSummary>;
export type ManagerSummary = z.infer<typeof managerSummary>;
export type CoveredSummary = z.infer<typeof coveredSummary>;
