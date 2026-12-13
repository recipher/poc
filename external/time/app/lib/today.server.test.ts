// @vitest-environment node
import { describe, expect, it } from "vitest";

import { todayOf } from "./today.server.ts";

// Time's today (#683): the clock's day in UTC, or a fixed one from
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
});
