import { describe, expect, it } from "vitest";

import { sessionStatus } from "./session-status.ts";

const now = new Date("2026-12-20T12:00:00.000Z");

/** `now`, less `days` days and `ms` milliseconds. */
function ago(days: number, ms = 0) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000 - ms);
}

describe("a Session's status", () => {
  it("is live with a recent Page view, in a young Session", () => {
    expect(
      sessionStatus({ started: ago(1), lastViewed: ago(0), ended: null }, now),
    ).toBe("live");
  });

  it("is signed out once it has a Session ended, however recent its Page views", () => {
    expect(
      sessionStatus(
        { started: ago(0, 60_000), lastViewed: ago(0), ended: ago(0) },
        now,
      ),
    ).toBe("signed-out");
  });

  it("is signed out, not expired, when its Session ended came long ago", () => {
    expect(
      sessionStatus(
        { started: ago(30), lastViewed: ago(29), ended: ago(29) },
        now,
      ),
    ).toBe("signed-out");
  });

  describe("at Auth0's 3-day idle timeout", () => {
    it("is live while its last Page view is just under 3 days old", () => {
      expect(
        sessionStatus(
          { started: ago(4), lastViewed: ago(3, -1), ended: null },
          now,
        ),
      ).toBe("live");
    });

    it("is expired once its last Page view is 3 days old", () => {
      expect(
        sessionStatus(
          { started: ago(4), lastViewed: ago(3), ended: null },
          now,
        ),
      ).toBe("expired");
    });
  });

  describe("at Auth0's 7-day absolute lifetime", () => {
    it("is live while its first Page view is just under 7 days old", () => {
      expect(
        sessionStatus(
          { started: ago(7, -1), lastViewed: ago(0), ended: null },
          now,
        ),
      ).toBe("live");
    });

    it("is expired once its first Page view is 7 days old, though used moments ago", () => {
      expect(
        sessionStatus(
          { started: ago(7), lastViewed: ago(0), ended: null },
          now,
        ),
      ).toBe("expired");
    });
  });
});
