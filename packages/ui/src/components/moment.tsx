"use client";

import * as React from "react";
import { cn } from "cn";

import {
  formatMoment,
  formatMomentDay,
  relativeTime,
  ukZone,
} from "../lib/moment";

const never = () => () => {};

/** False on the server and while its HTML hydrates, then true. */
const useLoaded = () =>
  React.useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * When something happened, in the reader's zone. The server can't know that
 * zone, so it draws UTC, hidden but holding its space, until the page loads.
 *
 * It's for an instant, such as when a Note was added. A calendar day, such as a
 * Pay date, has no zone: use `formatDate` from `lib/date`. Where only text will do,
 * such as a toast, use `lib/moment`.
 */
export function Moment({
  at,
  show = "exact",
  uk = false,
  seconds = false,
  now,
  className,
}: {
  /** An ISO string is how JSON carries one. */
  at: Date | string;
  /** `ago` is for where freshness matters. Histories and tables stay exact. */
  show?: "exact" | "day" | "ago";
  /** UK time, labelled "UK time" unless a column's heading says it. */
  uk?: boolean | "unlabelled";
  seconds?: boolean;
  /** What `ago` counts from, in ms if a number: the clock's now by default. */
  now?: Date | number;
  className?: string;
}) {
  const loaded = useLoaded();
  const date = new Date(at);
  const zone = uk ? ukZone : loaded ? undefined : "UTC";
  const exact = `${formatMoment(date, { zone, seconds })}${uk === true ? " UK time" : ""}`;
  const inRightZone = loaded || uk !== false;

  return (
    <time
      // A new element once loaded: React keeps the server's text in one whose
      // mismatch it was told to ignore.
      key={loaded ? "loaded" : "served"}
      dateTime={date.toISOString()}
      title={show === "ago" && inRightZone ? exact : undefined}
      className={cn(show !== "ago" && !inRightZone && "invisible", className)}
      // How long ago moves on between the server and the browser.
      suppressHydrationWarning={show === "ago"}
    >
      {show === "ago"
        ? relativeTime(date, now === undefined ? undefined : new Date(now))
        : show === "day"
          ? formatMomentDay(date, { zone })
          : exact}
    </time>
  );
}
