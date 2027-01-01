import { written } from "./date.ts";

/** Files' zone. Its clock times are labelled "UK time", as "GMT" is an hour out in summer. */
export const ukZone = "Europe/London";

/**
 * When something happened, as `5 Sep 2026, 09:05`. Without a `zone` it's the
 * zone of whatever runs this, so the server's on the server: on a page, draw
 * `components/moment` instead, which ends in the reader's.
 */
export function formatMoment(
  at: Date,
  { zone, seconds = false }: { zone?: string; seconds?: boolean } = {},
) {
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds && { second: "2-digit" }),
    hourCycle: "h23",
    timeZone: zone,
  });
  return `${formatMomentDay(at, { zone })}, ${time.format(at)}`;
}

/** The day a moment fell on in `zone`, as `5 Sep 2026`. */
export function formatMomentDay(at: Date, { zone }: { zone?: string } = {}) {
  return written({
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: zone,
  })(at);
}

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
];

// Always a number: "yesterday" and "last week" are wrong for much of the time
// that one whole day or week covers.
const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "always" });

/** `3 hours ago`, in whole units gone by, for where freshness matters. */
export function relativeTime(at: Date, now: Date = new Date()): string {
  const seconds = Math.round((at.getTime() - now.getTime()) / 1000);
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      return relative.format(Math.trunc(seconds / size), unit);
    }
  }
  return "just now";
}
