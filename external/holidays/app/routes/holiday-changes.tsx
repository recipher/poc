import {
  ChangesTab,
  dateValue,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { Link, useLocation } from "react-router";

import { holidaysDataContext } from "../data/holidays.server";
import { regionsText } from "../lib/regions";
import { changesPageOf, changesSearchFor } from "../lib/search";

import type { Route } from "./+types/holiday-changes";

/**
 * The fields a Holiday's Changes hold, labelled and in order, shown as the
 * Details tab shows them. Never HolidayAPI's uuid or what the last Sync
 * said: no Change holds them.
 */
const fields: Record<string, ChangeField> = {
  name: { label: "Name" },
  date: { label: "Date", format: dateValue },
  observed: { label: "Observed date", format: dateValue },
  regions: {
    label: "Regions",
    format: (value) =>
      Array.isArray(value) && value.every((v) => typeof v === "string")
        ? regionsText(value)
        : rawValue(value),
  },
  removed: { label: "Removed", format: yesNo },
  dropped: { label: "Dropped", format: yesNo },
  corrected: { label: "Corrected", format: yesNo },
};

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const page = changesPageOf(new URL(request.url).search);
  return context.get(holidaysDataContext).listChanges(params.id, { page });
}

/**
 * The Holiday's Changes tab: a page of its History, newest first. Its page
 * is `changes-page`, which only its own Pager sets.
 */
export default function HolidayChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      // Previous and Next keep the Countries' search, so it doesn't reset.
      href={(to) => pathname + changesSearchFor(search, to)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
