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
