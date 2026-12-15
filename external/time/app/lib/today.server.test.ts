// @vitest-environment node
import { describe, expect, it } from "vitest";

import { localTodayOf, nowOn, todayOf } from "./today.server.ts";

// Time's today: the clock's day in UTC, or a fixed one from
// `TIME_TODAY` on a dev server, as the e2e run sets it.

const now = new Date("2026-12-13T23:30:00-05:00");

describe("Today", () => {
  it("is the clock's day in UTC", () => {
    expect(todayOf({ env: {}, dev: false }, now)).toBe("2026-12-14");
  });

  it("is TIME_TODAY on a dev server", () => {
    expect(todayOf({ env: { TIME_TODAY: "2026-06-15" }, dev: true }, now)).toBe(
      "2026-06-15",
    );
  });

  it("ignores TIME_TODAY anywhere else, production included", () => {
    expect(
      todayOf({ env: { TIME_TODAY: "2026-06-15" }, dev: false }, now),
    ).toBe("2026-12-14");
  });

  it("refuses a TIME_TODAY that isn't a date, rather than guess", () => {
    expect(() =>
      todayOf({ env: { TIME_TODAY: "2026-02-30" }, dev: true }, now),
    ).toThrow(/TIME_TODAY/);
  });

  it("is TIME_TODAY for a local script, the seed and reset among them, as on a dev server", () => {
    expect(localTodayOf({ TIME_TODAY: "2026-06-15" }, now)).toBe("2026-06-15");
    expect(localTodayOf({}, now)).toBe("2026-12-14");
    expect(() => localTodayOf({ TIME_TODAY: "15/06/2026" }, now)).toThrow(
      /TIME_TODAY/,
    );
  });
});

describe("now on today", () => {
  it("is the clock's time of day, on the request's today", () => {
    expect(
      nowOn("2026-06-15", new Date("2026-12-14T21:30:05.250Z")).toISOString(),
    ).toBe("2026-06-15T21:30:05.250Z");
  });
});
