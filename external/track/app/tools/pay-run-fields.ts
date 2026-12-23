import { shellPath } from "@poc/frame/shell";
import { z } from "zod";

import type { PayRunListing } from "../data/track.server.ts";
import { slug } from "../lib/slug.ts";
import { shortName } from "./lists.ts";

/** Where to send the model for planned Pay dates alone. */
export const payDatesElsewhere =
  "For when a Pay group is paid, the planned Pay dates alone with no progress, use entities_find_pay_dates instead.";

/** Each result's `today`, by which Overdue is worked out. */
export const today = z
  .string()
  .describe("Today's date in UTC, by which Overdue is worked out.");

/** A Pay run's Cycle kind, as Track's Tools take and return it. */
export const cycleKind = z.enum(["regular", "supplementary", "off-cycle"]);

/** A Pay run status, as Track's Tools take and return it. */
export const payRunStatus = z.enum([
  "not-started",
  "in-progress",
  "blocked",
  "completed",
  "cancelled",
]);

/** A record a Pay run names, by its id and name. */
const named = z.object({ id: z.string(), name: z.string() });

/** The Shell path of the Pay run `id`'s page. */
export const payRunLink = (id: string) =>
  shellPath(slug, { path: `/pay-runs/${id}`, search: "", hash: "" });

/** A Pay run as Track's Tools return it, with what names it. */
export const payRunFields = {
  id: z.string(),
  link: z.string(),
  cycleKind,
  payDate: z.string(),
  status: payRunStatus,
  overdue: z.boolean(),
  nextMilestone: z
    .object({ name: z.string(), plannedDate: z.string() })
    .nullable(),
  archived: z.boolean(),
  payGroup: named,
  legalEntity: named.nullable(),
  account: named.nullable(),
  operationsTeam: named.nullable(),
  payrollProvider: named.nullable(),
};

/** `named` with its name as a result carries it. */
export const namedFieldsOf = <Of extends { id: string; name: string } | null>(
  named: Of,
): Of => named && { ...named, name: shortName(named.name) };

/** `listing` as {@link payRunFields}, each name as a result carries it. */
export const payRunFieldsOf = (listing: PayRunListing) => ({
  id: listing.id,
  link: payRunLink(listing.id),
  cycleKind: listing.cycleKind,
  payDate: listing.payDate,
  status: listing.status,
  overdue: listing.overdue,
  nextMilestone: listing.nextMilestone && {
    name: shortName(listing.nextMilestone.name),
    plannedDate: listing.nextMilestone.plannedDate,
  },
  archived: listing.archived,
  payGroup: namedFieldsOf(listing.payGroup),
  legalEntity: namedFieldsOf(listing.legalEntity),
  account: namedFieldsOf(listing.account),
  operationsTeam: namedFieldsOf(listing.operationsTeam),
  payrollProvider: namedFieldsOf(listing.payrollProvider),
});
