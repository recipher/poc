import { describe, expect, it } from "vitest";

import { clashesOf, type Clash } from "./clashes";

/** A Schedule of `cycle`, named `name`, with `dates` as `Milestone ISO`. */
const schedule = (cycle: string, name: string, ...dates: string[]) => ({
  cycle,
  name,
  dates: dates.map((each) => {
    const [milestone, on] = each.split(/ (?=\d)/) as [string, string];
    return { milestone, on };
  }),
});

/** Each clash as `day: name milestone, …`. */
const inWords = (clashes: readonly Clash<ReturnType<typeof schedule>>[]) =>
  clashes.map(
    ({ day, dates }) =>
      `${day}: ${dates.map(({ schedule, milestone }) => `${schedule.name} ${milestone}`).join(", ")}`,
  );

describe("clashesOf", () => {
  it("flags a day with dates from two Cycles, naming their Schedules and Milestones", () => {
    const clashes = clashesOf([
      schedule(
        "regular",
        "Dec 2026",
        "Funding 2026-12-29",
        "Pay date 2026-12-31",
      ),
      schedule(
        "bonus",
        "Oct – Dec 2026",
        "Funding 2026-12-22",
        "Pay date 2026-12-31",
      ),
    ]);

    expect(inWords(clashes)).toEqual([
      "2026-12-31: Dec 2026 Pay date, Oct – Dec 2026 Pay date",
    ]);
  });

  it("flags an Off-cycle's date on a Regular cycle's Milestone", () => {
    const clashes = clashesOf([
      schedule(
        "regular",
        "Dec 2026",
        "Funding 2026-12-29",
        "Pay date 2026-12-31",
      ),
      schedule("off-cycle-1", "Retention bonus", "Pay date 2026-12-29"),
    ]);

    expect(inWords(clashes)).toEqual([
      "2026-12-29: Dec 2026 Funding, Retention bonus Pay date",
    ]);
  });

  it("never counts dates within one Cycle, of one Schedule or of two", () => {
    const clashes = clashesOf([
      schedule(
        "regular",
        "Dec 2026",
        "Cutoff 2026-12-31",
        "Pay date 2026-12-31",
      ),
      schedule(
        "regular",
        "Jan 2027",
        "Cutoff 2026-12-31",
        "Pay date 2027-01-29",
      ),
    ]);

    expect(clashes).toEqual([]);
  });

  it("lists the days in order, each with every date on it, a Cycle's own too", () => {
    const clashes = clashesOf([
      schedule("bonus", "Jan – Mar 2027", "Pay date 2027-03-31"),
      schedule(
        "regular",
        "Dec 2026",
        "Cutoff 2026-12-29",
        "Pay date 2026-12-31",
      ),
      schedule("regular", "Mar 2027", "Pay date 2027-03-31"),
      schedule(
        "bonus",
        "Oct – Dec 2026",
        "Funding 2026-12-29",
        "Pay date 2026-12-29",
      ),
    ]);

    expect(inWords(clashes)).toEqual([
      "2026-12-29: Dec 2026 Cutoff, Oct – Dec 2026 Funding, Oct – Dec 2026 Pay date",
      "2027-03-31: Jan – Mar 2027 Pay date, Mar 2027 Pay date",
    ]);
  });

  it("leaves out hidden Cycles", () => {
    const clashes = clashesOf(
      [
        schedule("regular", "Dec 2026", "Pay date 2026-12-31"),
        schedule("bonus", "Oct – Dec 2026", "Pay date 2026-12-31"),
        schedule("commission", "Dec 2026", "Pay date 2026-12-29"),
        schedule("off-cycle-1", "Retention bonus", "Pay date 2026-12-29"),
      ],
      new Set(["bonus", "off-cycle-1"]),
    );

    expect(clashes).toEqual([]);
  });
});
