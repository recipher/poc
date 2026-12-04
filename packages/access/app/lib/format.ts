const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

/**
 * A date and time from Access's API, such as "1 Jan 2026, 09:00", in the
 * browser's time zone, or `never` without one. Only ever rendered in the
 * browser: the data never reaches the server's render.
 */
export function formatDateTime(iso: string | null, never = "Never") {
  return iso ? dateTime.format(new Date(iso)) : never;
}

export function yesNo(value: boolean) {
  return value ? "Yes" : "No";
}
