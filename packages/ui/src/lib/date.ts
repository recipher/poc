const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * `2021-03-15` as `15 Mar 2021`. Fixed to one locale and time zone, so the
 * server and the browser render the same text.
 */
export function formatDate(iso: string) {
  return dateFormat.format(new Date(`${iso}T00:00:00Z`));
}

/**
 * Whether `value` is a real calendar date written as `formatDate` takes it:
 * `2026-02-30` isn't, though `Date` would roll it over to March.
 */
export function isDate(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
