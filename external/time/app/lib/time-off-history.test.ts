// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  historyLines,
  historyWords,
  type TimeOffChange,
} from "./time-off-history.ts";

// A Time off's History in words (#685): who did what and when, worded from
// the state it changed, with any reason.

const sanne = { id: "auth0|sanne", name: "Sanne Visser", email: "s@x.com" };
const tom = { id: "auth0|tom", name: "Tom Hughes", email: "t@x.com" };
const system = { id: "system", name: "System", email: "" };
const at = "2026-06-15T09:30:00.000Z";

const change = (
  kind: TimeOffChange["kind"],
  by: TimeOffChange["by"],
  before: TimeOffChange["before"],
  after: TimeOffChange["after"],
  reason?: string,
): TimeOffChange => ({ kind, by, at, before, after, reason });

const fields = {
  typeId: "T",
  firstDay: "2026-07-01",
  lastDay: "2026-07-03",
  startsAfternoon: false,
  endsMorning: false,
  days: 3,
};

describe("a Time off's History in words", () => {
  it("words its start from the state it started in", () => {
    expect(
      historyWords(
        change("added", sanne, null, { ...fields, state: "requested" }),
      ),
    ).toBe("Requested by Sanne Visser, 15 Jun 2026");
    expect(
      historyWords(
        change("added", sanne, null, { ...fields, state: "recorded" }),
      ),
    ).toBe("Recorded by Sanne Visser, 15 Jun 2026");
    expect(
      historyWords(
        change("added", tom, null, { ...fields, state: "approved" }),
      ),
    ).toBe("Recorded by Tom Hughes, 15 Jun 2026");
  });

  it("words a decision and a cancellation from the state it changed to", () => {
    expect(
      historyWords(
        change("edited", tom, { state: "requested" }, { state: "approved" }),
      ),
    ).toBe("Approved by Tom Hughes, 15 Jun 2026");
    expect(
      historyWords(
        change("edited", tom, { state: "requested" }, { state: "declined" }),
      ),
    ).toBe("Declined by Tom Hughes, 15 Jun 2026");
    expect(
      historyWords(
        change("edited", sanne, { state: "approved" }, { state: "cancelled" }),
      ),
    ).toBe("Cancelled by Sanne Visser, 15 Jun 2026");
  });

  it("words a request taken back as withdrawn, unless System cancelled it", () => {
    expect(
      historyWords(
        change("edited", sanne, { state: "requested" }, { state: "cancelled" }),
      ),
    ).toBe("Withdrawn by Sanne Visser, 15 Jun 2026");
    expect(
      historyWords(
        change(
          "edited",
          system,
          { state: "requested" },
          { state: "cancelled" },
          "Worker archived",
        ),
      ),
    ).toBe("Cancelled by System, 15 Jun 2026");
  });

  it("words a change of dates with the new dates", () => {
    expect(
      historyWords(
        change(
          "edited",
          sanne,
          { lastDay: "2026-07-03", days: 3 },
          { lastDay: "2026-07-02", days: 2 },
        ),
        { ...fields, lastDay: "2026-07-02" },
      ),
    ).toBe("Changed to 1 Jul 2026 – 2 Jul 2026 by Sanne Visser, 15 Jun 2026");
  });

  it("words an Open Absence given a last day as ended", () => {
    expect(
      historyWords(
        change("edited", sanne, { lastDay: null }, { lastDay: "2026-06-12" }),
        { ...fields, firstDay: "2026-06-10", lastDay: "2026-06-12" },
      ),
    ).toBe("Ended on 12 Jun 2026 by Sanne Visser, 15 Jun 2026");
  });

  it("words Open Absence moved to another first day with where it starts", () => {
    expect(
      historyWords(
        change(
          "edited",
          sanne,
          { firstDay: "2026-06-10", startsAfternoon: false },
          { firstDay: "2026-06-08", startsAfternoon: true },
        ),
        {
          ...fields,
          firstDay: "2026-06-08",
          lastDay: null,
          startsAfternoon: true,
        },
      ),
    ).toBe(
      "Changed to start 8 Jun 2026 (afternoon) by Sanne Visser, 15 Jun 2026",
    );
  });

  it("words a change of count alone as a Recount", () => {
    expect(
      historyWords(
        change("edited", system, { days: 3 }, { days: 2 }, "Holiday changed"),
      ),
    ).toBe("Recounted to 2 days by System, 15 Jun 2026");
  });
});

describe("a Time off's History, newest first", () => {
  it("words each Change with the dates as it left them, and its reason", () => {
    const lines = historyLines([
      {
        ...change(
          "edited",
          tom,
          { state: "approved" },
          { state: "cancelled" },
          "Plans changed",
        ),
        id: "3",
      },
      {
        ...change(
          "edited",
          sanne,
          { lastDay: "2026-07-03" },
          { lastDay: "2026-07-02" },
        ),
        id: "2",
      },
      {
        ...change("added", sanne, null, { ...fields, state: "approved" }),
        id: "1",
      },
    ]);

    expect(lines).toEqual([
      {
        id: "3",
        words: "Cancelled by Tom Hughes, 15 Jun 2026",
        reason: "Plans changed",
      },
      {
        id: "2",
        words:
          "Changed to 1 Jul 2026 – 2 Jul 2026 by Sanne Visser, 15 Jun 2026",
      },
      { id: "1", words: "Recorded by Sanne Visser, 15 Jun 2026" },
    ]);
  });
});
