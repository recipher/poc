import { defineTool, note, pageFields, pageNumber, recordId } from "@poc/tools";
import { z } from "zod";

import { pageOfList } from "../lib/list-page.ts";
import { todayUtc } from "../lib/pay-runs.ts";
import type { TrackToolContext } from "./context.server.ts";
import { toolPageSize } from "./lists.ts";
import {
  cycleKind,
  payDatesElsewhere,
  payRunFields,
  payRunFieldsOf,
  payRunStatus,
  today,
} from "./pay-run-fields.ts";

/** A filter by the id of `what`, the record a Pay run names. */
const byId = (what: string) =>
  recordId.optional().describe(`${what} id, for its Pay runs only.`);

/**
 * Finds the Pay runs the User may see, as the Pay runs list does: by the
 * same data function, so the same visibility, the same filters and the
 * same order (the active by Pay date, soonest first; the historical by
 * Pay date, latest first), a page at a time. Those under Archived parents
 * are among them, as on the list.
 */
export const findPayRuns = defineTool({
  name: "find_pay_runs",
  description: [
    "Finds and counts Pay runs: the payroll work of one Live Schedule of a Pay group, its Milestones moved through Pending, In progress, Blocked, Completed or Skipped on the way to its Pay date, among those the User can see.",
    "Without `view`, it finds the active ones, anything not yet Completed or Cancelled, by Pay date, soonest first; `view: historical` finds the Completed and Cancelled ones, latest first.",
    "Filter by an Account, a Legal Entity, a Pay group, an Operations team or a Payroll provider, and by Cycle kind, status, Overdue and Pay date range.",
    "It takes ids, never names: find an Account's id with account_find_accounts, a Legal Entity's with entities_find_legal_entities and a Pay group's with entities_get_legal_entity first. An Operations team's or a Payroll provider's id is on each Pay run this returns.",
    `Returns at most ${toolPageSize} Pay runs a page, each with the names behind its ids, its effective Operations team and Payroll provider, its next open Milestone and a link to its page; \`total\` is the exact number that match.`,
    "A Pay run is Overdue when any open Milestone's planned date is before `today`, UTC's date. `archived` says one of its parents is Archived: it's still listed. Use track_get_pay_run for one Pay run's Milestones.",
    payDatesElsewhere,
  ].join(" "),
  kind: "reads",
  input: z.object({
    account: byId("An Account's"),
    legalEntity: byId("A Legal Entity's"),
    payGroup: byId("A Pay group's"),
    operationsTeam: byId("An effective Operations team's"),
    payrollProvider: byId("An effective Payroll provider's"),
    cycle: cycleKind
      .optional()
      .describe(
        "`regular`, `supplementary` or `off-cycle`, for that Cycle kind's Pay runs only.",
      ),
    view: z
      .enum(["active", "historical"])
      .optional()
      .describe(
        "`active` (the default), anything not yet Completed or Cancelled, or `historical`, the Completed and Cancelled ones.",
      ),
    status: payRunStatus
      .optional()
      .describe(
        "A Pay run status, for those in it only. `completed` and `cancelled` are historical: give `view: historical` with them.",
      ),
    overdue: z
      .boolean()
      .optional()
      .describe("true for the Overdue Pay runs only."),
    payDateFrom: z.iso
      .date()
      .optional()
      .describe("The first Pay date to include, as an ISO date."),
    payDateTo: z.iso
      .date()
      .optional()
      .describe("The last Pay date to include, as an ISO date."),
    page: pageNumber.describe("The page of matches, from 1."),
  }),
  output: z.object({
    note,
    today,
    ...pageFields,
    payRuns: z.array(z.object(payRunFields)),
  }),
  async run(
    {
      account,
      legalEntity,
      payGroup,
      operationsTeam,
      payrollProvider,
      cycle,
      view,
      status,
      overdue,
      payDateFrom,
      payDateTo,
      page: asked = 1,
    },
    { track }: TrackToolContext,
  ) {
    const found = await track.listPayRuns({
      view,
      accountId: account,
      legalEntityId: legalEntity,
      payGroupId: payGroup,
      operationsTeamId: operationsTeam,
      payrollProviderId: payrollProvider,
      cycleKind: cycle,
      status,
      overdue,
      payDateFrom,
      payDateTo,
    });
    const { items, ...pages } = pageOfList(found, asked, toolPageSize);
    return {
      today: todayUtc(),
      ...pages,
      // Every Pay run listed is one the User may open.
      payRuns: items.map(payRunFieldsOf),
    };
  },
});
