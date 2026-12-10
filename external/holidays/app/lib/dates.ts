const dayAndMonthFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/**
 * `2026-12-25` as `25 Dec`, for a list whose year is already shown. Fixed
 * to one locale and time zone, so the server and the browser agree.
 */
export function dayAndMonth(iso: string) {
  return dayAndMonthFormat.format(new Date(`${iso}T00:00:00Z`));
}

/**
 * A Holiday's Observed date from the one given: none when there's none, or
 * when it's the date itself.
 */
export function observedDate(
  date: string,
  observed: string | null | undefined,
): string | null {
  return observed && observed !== date ? observed : null;
}

/**
 * `2026-12-25` as midnight that day where the browser is, as a calendar's
 * days are.
 */
export function localDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}
