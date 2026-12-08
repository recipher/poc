import { ExclamationTriangleIcon } from "@heroicons/react/20/solid";
import { exactTime } from "@poc/ui/lib/relative-time";
import { Link, useLocation } from "react-router";

import type { LicenceError as Stopped } from "../data/syncs.server";
import { stoppedText, syncSearch } from "../lib/sync";

const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/**
 * The licence error, across the top of every page, which can't be
 * dismissed: HolidayAPI stopped the last Sync, so Holidays won't update.
 * Links to that run's year on the Sync page, keeping the lists' search.
 */
export function LicenceError({ error }: { error: Stopped }) {
  const { search } = useLocation();
  const { year, reason, startedBy, startedAt } = error;
  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-b border-destructive/30 bg-destructive/10 px-6 py-3 text-sm text-destructive"
    >
      <ExclamationTriangleIcon aria-hidden className="size-5 shrink-0" />
      <p>
        {stoppedText(reason)} on the last Sync (
        <time
          dateTime={startedAt.toISOString()}
          title={exactTime(startedAt)}
          // In the reader's time zone, which the server doesn't know.
          suppressHydrationWarning
        >
          {dayFormat.format(startedAt)}
        </time>
        , by {startedBy.name}). Holidays won&apos;t update until it&apos;s
        fixed.{" "}
        <Link
          to={{ pathname: "/sync", search: syncSearch(search, year) }}
          className="font-medium underline underline-offset-4"
        >
          See {year}&apos;s Sync
        </Link>
      </p>
    </div>
  );
}
