// @vitest-environment node
import { describe, expect, it } from "vitest";

import { clashOf, type ClashingTimeOff } from "./clash.ts";
import type { WorkingCalendar } from "./working-days.ts";

// Who else of the Worker's Account is off while a request is: the
// clash sentence an Approver reads on its card.

/** A request on Monday 24 to Wednesday 26 August 2026. */
const dates = ["2026-08-24", "2026-08-25", "2026-08-26"];

/** The Worker's Monday-to-Friday week. */
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: {},
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

const other = (
  workerId: string,
  workerName: string,
  otherDates: string[],
  state: ClashingTimeOff["state"] = "approved",
  typeName = "Annual leave",
): ClashingTimeOff => ({
  workerId,
  workerName,
  typeName,
  state,
  dates: otherDates,
});

describe("the clash sentence", () => {
  it("says nobody else of the Account is off", () => {
    expect(
      clashOf({
        account: "Acme Robotics",
        size: 7,
        dates,
        calendar,
        others: [],
      }),
    ).toEqual({
      sentence: "Nobody else in Acme Robotics is off then.",
      tinted: false,
      others: [],
    });
  });

  it("names the day most are off, counting the Worker, and who and how many days in common", () => {
    expect(
      clashOf({
        account: "Acme Robotics",
        size: 7,
        dates,
        calendar,
        others: [
          other("w1", "Ana Silva", ["2026-08-25", "2026-08-26", "2026-08-27"]),
          other(
            "w2",
            "Ben Okoro",
            ["2026-08-26"],
            "requested",
            "Time off in lieu",
          ),
        ],
      }),
    ).toEqual({
      sentence: "With this, 3 of Acme Robotics’s 7 are off on Wed 26 Aug.",
      tinted: false,
      others: [
        "Ana Silva: Annual leave (Approved), 2 days in common",
        "Ben Okoro: Time off in lieu (Requested), 1 day in common",
      ],
    });
  });

  it("names the earliest day when several are as busy", () => {
    expect(
      clashOf({
        account: "Acme Robotics",
        size: 7,
        dates,
        calendar,
        others: [
          other("w1", "Ana Silva", ["2026-08-26"]),
          other("w2", "Ben Okoro", ["2026-08-25"]),
        ],
      }).sentence,
    ).toBe("With this, 2 of Acme Robotics’s 7 are off on Tue 25 Aug.");
  });

  it("counts a Worker with two pieces on one day once", () => {
    expect(
      clashOf({
        account: "Acme Robotics",
        size: 4,
        dates,
        calendar,
        others: [
          other("w1", "Ana Silva", ["2026-08-24"]),
          other("w1", "Ana Silva", ["2026-08-24"], "recorded", "Sickness"),
        ],
      }),
    ).toMatchObject({
      sentence: "With this, 2 of Acme Robotics’s 4 are off on Mon 24 Aug.",
      others: [
        "Ana Silva: Annual leave (Approved), 1 day in common",
        "Ana Silva: Sickness (Recorded), 1 day in common",
      ],
    });
  });

  it("is tinted when half the Account would be off", () => {
    const twoOff = {
      account: "Acme Robotics",
      dates,
      calendar,
      others: [other("w1", "Ana Silva", ["2026-08-24"])],
    };
    expect(clashOf({ ...twoOff, size: 4 }).tinted).toBe(true);
    expect(clashOf({ ...twoOff, size: 5 }).tinted).toBe(false);
  });

  it("leaves out Time off with no day in common", () => {
    expect(
      clashOf({
        account: "Acme Robotics",
        size: 7,
        dates,
        calendar,
        others: [other("w1", "Ana Silva", ["2026-08-27"])],
      }).sentence,
    ).toBe("Nobody else in Acme Robotics is off then.");
  });

  it("clashes only on the Worker's Working days, so a weekend inside leave in weeks is nobody's busiest day", () => {
    // Leave in weeks from Friday 28 to Monday 31 August, counting the
    // weekend; Ana's leave in weeks counts it too.
    expect(
      clashOf({
        account: "Acme Robotics",
        size: 7,
        dates: ["2026-08-28", "2026-08-29", "2026-08-30", "2026-08-31"],
        calendar,
        others: [
          other("w1", "Ana Silva", ["2026-08-29", "2026-08-30", "2026-08-31"]),
          other("w2", "Ben Okoro", ["2026-08-29", "2026-08-30"]),
          other("w3", "Cara Diaz", ["2026-08-31"]),
        ],
      }),
    ).toEqual({
      sentence: "With this, 3 of Acme Robotics’s 7 are off on Mon 31 Aug.",
      tinted: false,
      others: [
        "Ana Silva: Annual leave (Approved), 1 day in common",
        "Cara Diaz: Annual leave (Approved), 1 day in common",
      ],
    });
  });
});
