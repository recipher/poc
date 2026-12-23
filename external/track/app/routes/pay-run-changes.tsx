import {
  ChangesTab,
  type ChangeField,
  dateValue,
  isOneOf,
  rawValue,
} from "@poc/ui/components/changes-tab";
import { exactTime } from "@poc/ui/lib/relative-time";
import { data, Link, useLocation } from "react-router";

import { milestoneStateLabels, milestoneStates } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-changes";

/** The page of a Changes tab its search asks for, the first if none. */
function pageOf(search: string) {
  const page = Number(new URLSearchParams(search).get("changes-page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/**
 * A page of the Pay run's History and its Milestones', `changes-page`, as
 * one: an Administrator's alone, Not found to anyone else.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const history = await readTrack(context, (track) =>
    track.readPayRunHistory(params.payRunId, { page: pageOf(url.search) }),
  );
  if (!history) throw data(null, { status: 404 });
  return history;
}

/** A Pay run's and its Milestones' fields, labelled and in order. */
const fields = {
  name: { label: "Name" },
  scheduleNumber: { label: "Schedule version" },
  payDate: { label: "Pay date", format: dateValue },
  periodFirstDay: { label: "Pay period from", format: dateValue },
  periodLastDay: { label: "Pay period to", format: dateValue },
  plannedDate: { label: "Planned", format: dateValue },
  state: {
    label: "State",
    format: (value) =>
      isOneOf(milestoneStates, value)
        ? milestoneStateLabels[value]
        : rawValue(value),
  },
  reason: { label: "Reason" },
  completedAt: {
    label: "Completed",
    format: (value) =>
      typeof value === "string" && !Number.isNaN(Date.parse(value))
        ? exactTime(new Date(value))
        : rawValue(value),
  },
} satisfies Record<string, ChangeField>;

/**
 * The Pay run's Changes tab, an Administrator's: its History and its
 * Milestones', newest first, each Milestone's Change named by the
 * Milestone.
 */
export default function PayRunChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      href={(to) => {
        const params = new URLSearchParams(search);
        params.set("changes-page", String(to));
        return `${pathname}?${params}`;
      }}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
