import { formatDate } from "@poc/ui/lib/date";
import { useOutletContext } from "react-router";

import { regionsText } from "../lib/regions";
import type { HolidayOutletContext } from "./holiday";

/**
 * The Holiday's Details tab, at the Holiday's own address: its date, its
 * Observed date, if any, and its Regions by name, or Nationwide.
 */
export default function HolidayDetails() {
  const { holiday, regionNames } = useOutletContext<HolidayOutletContext>();

  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      <dt className="text-muted-foreground">Date</dt>
      <dd>{formatDate(holiday.date)}</dd>
      <dt className="text-muted-foreground">Observed date</dt>
      <dd>{holiday.observed ? formatDate(holiday.observed) : "None"}</dd>
      <dt className="text-muted-foreground">Regions</dt>
      <dd>{regionsText(holiday.regions, regionNames)}</dd>
    </dl>
  );
}
