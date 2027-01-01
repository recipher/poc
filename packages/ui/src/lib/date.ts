/**
 * `options` as en-GB orders them, a space between each, whatever the browser's
 * language. en-GB itself puts a comma after the weekday when a year follows,
 * and writes September in short as "Sept".
 */
export function written(options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat("en-GB", options);
  return (at: Date) =>
    format
      .formatToParts(at)
      .filter(({ type }) => type !== "literal")
      .map(({ value }) => (value === "Sept" ? "Sep" : value))
      .join(" ");
}

/**
 * A date is a calendar day with no zone, so it's read and written in UTC
 * wherever the reader is. When something happened is a moment: `./moment.ts`.
 */
function writtenDate(options: Intl.DateTimeFormatOptions) {
  const write = written({ ...options, timeZone: "UTC" });
  return (iso: string) => write(new Date(`${iso}T00:00:00Z`));
}

const dayAndMonth = { day: "numeric", month: "short" } as const;
const short = writtenDate({ ...dayAndMonth, year: "numeric" });
const shortWithoutYear = writtenDate(dayAndMonth);
const weekdayOf = writtenDate({ weekday: "short" });

/**
 * `2026-09-05` as `5 Sep 2026`, or `Sat 5 Sep 2026` with its weekday. Leave the
 * year out only where it's already on show.
 */
export function formatDate(
  iso: string,
  { weekday = false, year = true }: { weekday?: boolean; year?: boolean } = {},
) {
  const text = year ? short(iso) : shortWithoutYear(iso);
  return weekday ? `${weekdayOf(iso)} ${text}` : text;
}

/** `Saturday 5 September 2026`, for headings and what screen readers say. */
export const formatDateInFull = writtenDate({
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** The month a date is in, `September 2026`, for calendar headings. */
export const formatMonth = writtenDate({ month: "long", year: "numeric" });

/**
 * `4–29 Aug`, `28 Jul – 4 Aug` or `28 Dec 2026 – 4 Jan 2027`: the year shows
 * only when the ends are in different ones.
 */
export function formatDateRange(first: string, last: string) {
  const year = first.slice(0, 4) !== last.slice(0, 4);
  const end = formatDate(last, { year });
  if (first === last) return end;
  if (first.slice(0, 7) === last.slice(0, 7)) {
    return `${Number(first.slice(8))}–${end}`;
  }
  return `${formatDate(first, { year })} – ${end}`;
}

/** The date of a calendar's `day`, which is at local midnight. */
export function isoDay(day: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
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
