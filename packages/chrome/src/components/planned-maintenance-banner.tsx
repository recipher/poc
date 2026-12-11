"use client";

import { WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { useEffect, useState } from "react";

import { findApp } from "../apps";
import type { PlannedEntry, PlannedFor } from "../planned-maintenance";

/**
 * The banners above a page for what's planned (ADR 0054): the suite's, and
 * the App `slug`'s own beside it, neither winning, since they may be for
 * different times. A new `slug`'s banner replaces the last one's rather
 * than carrying its clock over.
 */
export function PlannedMaintenanceBanners({
  slug,
  suite,
  app,
  now,
}: PlannedFor & {
  /** The App whose own announcement `app` is, by slug. */
  slug?: string;
  /** When the server rendered them, as milliseconds since the epoch. */
  now: number;
}) {
  return (
    <>
      {suite && <PlannedMaintenanceBanner {...suite} now={now} />}
      {app && (
        <PlannedMaintenanceBanner key={slug} slug={slug} {...app} now={now} />
      )}
    </>
  );
}

/**
 * The banner for one announcement of Planned Maintenance (ADR 0054): the App
 * `slug`'s, or the whole suite's ("Pock") without one. One line, which can't
 * be dismissed: "Pock will be under maintenance from Tue 15 Dec, 18:00 (in
 * 2 h) until 20:00.", stopping after the start without `until`, then the
 * `message`. Once `at` has passed, "Pock’s maintenance is due to start now."
 * until the announcement goes: never hidden on a timer.
 *
 * Needs no User. The server renders it in UTC as of `now`, the time it
 * renders at, which the browser's first render repeats, so hydration
 * matches; then it shows the times in the browser's locale and time zone,
 * and keeps how long is left current each minute.
 */
export function PlannedMaintenanceBanner({
  slug,
  at,
  until,
  message,
  now,
}: PlannedEntry & {
  /** The App whose Maintenance it is, by slug; the suite's without one. */
  slug?: string;
  /** When the server rendered it, as milliseconds since the epoch. */
  now: number;
}) {
  const [clock, setClock] = useState({ now, local: false });
  useEffect(() => {
    const tick = () => setClock({ now: Date.now(), local: true });
    tick();
    const minutely = setInterval(tick, 60_000);
    return () => clearInterval(minutely);
  }, []);

  const name = (slug !== undefined && findApp(slug)?.label) || "Pock";
  const start = new Date(at);
  const end = until === undefined ? undefined : new Date(until);
  const left = start.getTime() - clock.now;
  const zone = clock.local ? undefined : "UTC";

  return (
    <p className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <WrenchScrewdriverIcon
        aria-hidden
        className="mt-0.5 size-4 flex-none text-amber-500"
      />
      <span>
        {left <= 0 ? (
          `${name}’s maintenance is due to start now.`
        ) : (
          <>
            {name} will be under maintenance from{" "}
            <time dateTime={start.toISOString()}>{format(start, zone)}</time> (
            {inTime(left)})
            {end && (
              <>
                {" "}
                until{" "}
                <time dateTime={end.toISOString()}>
                  {format(end, zone, start)}
                </time>
              </>
            )}
            .
          </>
        )}
        {message && ` ${message}`}
      </span>
    </p>
  );
}

const day: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
};
const clockTime: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
};

/**
 * `date` as "Tue 15 Dec, 18:00": in UTC, saying so, given `zone`, and in
 * the browser's locale and time zone without; the time alone when it falls
 * on the same day as `after`.
 */
function format(date: Date, zone: "UTC" | undefined, after?: Date) {
  const locale = zone ? "en-GB" : undefined;
  const sameDay =
    after !== undefined &&
    date.toLocaleDateString(locale, { timeZone: zone }) ===
      after.toLocaleDateString(locale, { timeZone: zone });
  const text = date.toLocaleString(locale, {
    ...(sameDay ? clockTime : { ...day, ...clockTime }),
    timeZone: zone,
  });
  return zone ? `${text} ${zone}` : text;
}

/** How long until it starts, `ms` ahead: "in 45 min", "in 2 h 5 min", "in 3 days". */
function inTime(ms: number) {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `in ${Math.floor(hours / 24)} days`;
  const rest = minutes % 60;
  return `in ${hours} h${rest ? ` ${rest} min` : ""}`;
}
