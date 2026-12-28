const ukTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** `at` in UK time, as "26 Dec 2026, 16:10", on the server and browser alike. */
export const ukTimeText = (at: Date) => ukTime.format(at);
