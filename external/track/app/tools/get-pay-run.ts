import { defineTool, note, notFound, recordId } from "@poc/tools";
import { z } from "zod";

import type { PayRunMilestone } from "../data/track.server.ts";
import { todayUtc } from "../lib/pay-runs.ts";
import type { TrackToolContext } from "./context.server.ts";
import { reasonBytes, shortName } from "./lists.ts";
import {
  payDatesElsewhere,
  payRunFields,
  payRunFieldsOf,
  today,
} from "./pay-run-fields.ts";

/**
 * What a result says when the User isn't an Administrator, so the model
 * never takes a Blocked Milestone's missing reason for there being none.
 */
export const withheldNote =
  "Only an Administrator sees why a Milestone is Blocked or Skipped and who Completed it, so neither is here: never say a Milestone has no reason, say the User can't see it.";

/**
 * The most Milestones a result holds, the first in order: 30, each Blocked
 * with the longest name and reason, fit the Shell's limit on a result
 * (`resultLimitBytes`), and about 35 wouldn't.
 */
export const milestoneLimit = 30;

/** What a result says when the Pay run has more Milestones than it holds. */
const moreMilestonesNote = (total: number) =>
  `Only the first ${milestoneLimit} of this Pay run's ${total} Milestones are here: its page, at \`link\`, shows them all.`;

/** A Milestone's state, as Track's Tools return it. */
const milestoneState = z.enum([
  "pending",
  "in-progress",
  "blocked",
  "completed",
  "skipped",
]);

/**
 * `milestone` as a result carries it: its reason and who Completed it
 * only where the data gives them, which it does for an Administrator
 * alone.
 */
const milestoneOf = (milestone: PayRunMilestone) => ({
  name: shortName(milestone.name),
  plannedDate: milestone.plannedDate,
  state: milestone.state,
  overdue: milestone.overdue,
  ...(milestone.completedAt !== null && {
    completedAt: milestone.completedAt,
  }),
  ...(milestone.reason !== null && {
    reason: shortName(milestone.reason, reasonBytes),
  }),
  ...(milestone.completedBy !== null && {
    completedBy: shortName(milestone.completedBy.name),
  }),
});

/**
 * One Pay run the User may see, as its Milestones tab shows it to them:
 * by the same data function, so the same visibility and the same field
 * split. It gives nothing of its History, its Notes or its Superseded
 * snapshots, only whether there are any of the last.
 */
export const getPayRun = defineTool({
  name: "get_pay_run",
  description: [
    "Gives one Pay run, by its id from track_find_pay_runs: its Milestones in order, each with its planned date, its state (Pending, In progress, Blocked, Completed or Skipped), when it was Completed and whether it's Overdue, and the Pay run's status, Pay date and Pay period.",
    "`scheduleVersion` is the number of the Schedule version it follows now, and `superseded` says whether an earlier one was Superseded by it; the earlier versions themselves aren't here.",
    `It gives at most the first ${milestoneLimit} Milestones; \`total\` is how many it has.`,
    "A Milestone is Overdue when it's still open and its planned date is before `today`, UTC's date. Give the Pay run's `link`, which opens its page.",
    payDatesElsewhere,
  ].join(" "),
  kind: "reads",
  input: z.object({
    id: recordId.describe(
      "The Pay run's id, as track_find_pay_runs gives it. Find it there first, by the ids of its Account, Legal Entity or Pay group from Entities.",
    ),
  }),
  output: z.object({
    note,
    today,
    ...payRunFields,
    periodFirstDay: z.string().nullable(),
    periodLastDay: z.string().nullable(),
    scheduleVersion: z.number(),
    superseded: z.boolean(),
    total: z.number().describe("How many Milestones the Pay run has."),
    milestones: z.array(
      z.object({
        name: z.string(),
        plannedDate: z.string(),
        state: milestoneState,
        overdue: z.boolean(),
        completedAt: z.string().optional(),
        reason: z.string().optional(),
        completedBy: z.string().optional(),
      }),
    ),
  }),
  async run({ id }, { track }: TrackToolContext) {
    const payRun = await track.readPayRun(id);
    if (!payRun) return notFound("Pay run");
    const total = payRun.milestones.length;
    const notes = [
      ...(payRun.administrator ? [] : [withheldNote]),
      ...(total > milestoneLimit ? [moreMilestonesNote(total)] : []),
    ];
    return {
      ...(notes.length > 0 && { note: notes.join(" ") }),
      today: todayUtc(),
      ...payRunFieldsOf(payRun),
      periodFirstDay: payRun.periodFirstDay,
      periodLastDay: payRun.periodLastDay,
      scheduleVersion: payRun.scheduleNumber,
      superseded: payRun.superseded,
      total,
      milestones: payRun.milestones.slice(0, milestoneLimit).map(milestoneOf),
    };
  },
});
