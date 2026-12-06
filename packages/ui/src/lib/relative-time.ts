const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
  ["second", 1],
];

const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });

/**
 * `at` relative to `now`, in its largest whole unit: "now", "5 minutes ago",
 * "yesterday", "3 weeks ago".
 */
export function relativeTime(at: Date, now: Date = new Date()): string {
  const seconds = Math.round((at.getTime() - now.getTime()) / 1000);
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      return relative.format(Math.trunc(seconds / size), unit);
    }
  }
  return relative.format(0, "second");
}

const exact = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
});

/** `at` exactly, as "6 Dec 2026, 14:03:27", in the reader's time zone. */
export function exactTime(at: Date): string {
  return exact.format(at);
}
