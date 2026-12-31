"use client";

import { WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { useEffect, useState } from "react";

import { findApp } from "../apps";
import type { PlannedEntry, PlannedFor } from "../planned-maintenance";

/** Keyed by `slug` so switching Apps resets the banner's clock instead of carrying it over. */
export function PlannedMaintenanceBanners({
  slug,
  suite,
  app,
  now,
}: PlannedFor & {
  slug?: string;
  /** Server render time, in ms since the epoch. */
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
 * Planned Maintenance banner (ADR 0054), non-dismissible and never hidden on a
 * timer. Renders in UTC as of `now` on the server and first client pass so
 * hydration matches, then switches to the browser's locale and time zone.
 */
export function PlannedMaintenanceBanner({
  slug,
  at,
  until,
  message,
  now,
}: PlannedEntry & {
  slug?: string;
  /** Server render time, in ms since the epoch. */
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
          `${name}’s Maintenance is due to start now.`
        ) : (
          <>
            {name} will be under Maintenance from{" "}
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

function inTime(ms: number) {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `in ${Math.floor(hours / 24)} days`;
  const rest = minutes % 60;
  return `in ${hours} h${rest ? ` ${rest} min` : ""}`;
}
