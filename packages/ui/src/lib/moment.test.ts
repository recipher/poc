import { afterEach, describe, expect, it, vi } from "vitest";

import { formatMoment, formatMomentDay, relativeTime, ukZone } from "./moment";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a moment", () => {
  const morning = new Date("2026-09-05T09:05:42Z");

  it("reads as its date and its time to the minute", () => {
    expect(formatMoment(morning, { zone: "UTC" })).toBe("5 Sep 2026, 09:05");
  });

  it("gives its seconds only when asked to", () => {
    expect(formatMoment(morning, { zone: "UTC", seconds: true })).toBe(
      "5 Sep 2026, 09:05:42",
    );
  });

  it("has a 24-hour clock, whose midnight is 00:00", () => {
    const at = (iso: string) => formatMoment(new Date(iso), { zone: "UTC" });

    expect(at("2026-09-05T00:00:00Z")).toBe("5 Sep 2026, 00:00");
    expect(at("2026-09-05T12:00:00Z")).toBe("5 Sep 2026, 12:00");
    expect(at("2026-09-05T23:59:59Z")).toBe("5 Sep 2026, 23:59");
  });

  // Half past midnight on 6 June in the UK.
  const night = new Date("2026-06-05T23:30:00Z");

  it.each([
    ["Europe/London", "6 Jun 2026, 00:30", "6 Jun 2026"],
    ["America/New_York", "5 Jun 2026, 19:30", "5 Jun 2026"],
    ["Asia/Tokyo", "6 Jun 2026, 08:30", "6 Jun 2026"],
    ["Asia/Kathmandu", "6 Jun 2026, 05:15", "6 Jun 2026"],
  ])("is the reader's own in %s", (zone, exact, day) => {
    vi.stubEnv("TZ", zone);

    expect(formatMoment(night)).toBe(exact);
    expect(formatMomentDay(night)).toBe(day);
  });

  it("is in the UK's clock time for every reader when asked to, summer and winter", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    const winter = new Date("2026-12-31T23:30:00Z");

    expect(formatMoment(night, { zone: ukZone })).toBe("6 Jun 2026, 00:30");
    expect(formatMomentDay(night, { zone: ukZone })).toBe("6 Jun 2026");
    expect(formatMoment(winter, { zone: ukZone })).toBe("31 Dec 2026, 23:30");
    expect(formatMomentDay(winter, { zone: ukZone })).toBe("31 Dec 2026");
  });
});

describe("how long ago a moment was", () => {
  const now = new Date("2026-09-05T12:00:00Z");

  it.each([
    ["2026-09-05T11:59:50Z", "just now"],
    ["2026-09-05T11:59:00Z", "1 minute ago"],
    ["2026-09-05T09:00:00Z", "3 hours ago"],
    ["2026-09-05T08:01:00Z", "3 hours ago"],
    ["2026-09-04T12:00:00Z", "1 day ago"],
    // Two days by the calendar, so never "yesterday".
    ["2026-09-03T12:01:00Z", "1 day ago"],
    ["2026-09-02T12:00:00Z", "3 days ago"],
    ["2026-08-23T13:00:00Z", "1 week ago"],
    ["2026-08-22T12:00:00Z", "2 weeks ago"],
    ["2026-07-10T12:00:00Z", "1 month ago"],
    ["2024-09-10T12:00:00Z", "1 year ago"],
    ["2026-09-05T15:00:00Z", "in 3 hours"],
  ])("says of %s: %s", (at, text) => {
    expect(relativeTime(new Date(at), now)).toBe(text);
  });
});
