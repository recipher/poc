// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { WaitingPeriodSetting } from "./policies.ts";
import type { LeaveYear } from "./leave-year-setting.ts";
import { waitingPeriodNoteOf } from "./waiting-period-note.ts";

// Where a Type's Waiting period doesn't match the months after the Start
// date a Policy's Leave year starts (ADR 0104).

const after = (months: number): LeaveYear => ({ from: "startDate", months });

const wait = (
  length: number,
  unit: "months" | "weeks" | "days" = "months",
  variant: "nothingUntilEnd" | "creditedAtEnd" = "nothingUntilEnd",
): WaitingPeriodSetting => ({ length, unit, variant });

const note = (
  leaveYear: LeaveYear,
  waitingPeriod?: WaitingPeriodSetting | null,
  allowance = 10,
) =>
  waitingPeriodNoteOf("Annual leave", leaveYear, {
    allowance,
    waitingPeriod,
  });

describe("the note where a Waiting period doesn't match the Leave year", () => {
  it("says there's a share before the first full Leave year without one", () => {
    const none =
      "Annual leave has no Waiting period, so a Worker has a share of it for their first 6 months, and a full Allowance after that.";
    expect(note(after(6))).toBe(none);
    expect(note(after(6), null)).toBe(none);
    expect(note(after(6), "none")).toBe(none);
    expect(note(after(1))).toBe(
      "Annual leave has no Waiting period, so a Worker has a share of it for their first month, and a full Allowance after that.",
    );
  });

  it("says there's a share in between with a shorter one", () => {
    expect(note(after(6), wait(3))).toBe(
      "Annual leave’s Waiting period is 3 months, but the first full Leave year starts after 6. A Worker has a share of it in between.",
    );
  });

  it("says a share is lost with a longer one, or comes late where it's credited", () => {
    expect(note(after(3), wait(6))).toBe(
      "Annual leave’s Waiting period is 6 months, but the first full Leave year starts after 3. A Worker waits 3 months into that year, and loses the share for it.",
    );
    expect(note(after(3), wait(4))).toMatch(/waits 1 month into that year/);
    expect(note(after(3), wait(6, "months", "creditedAtEnd"))).toBe(
      "Annual leave’s Waiting period is 6 months, but the first full Leave year starts after 3. A Worker waits 3 months into that year, and has the share for it once the Waiting period is over.",
    );
  });

  it("says the share comes on top with one as long that's credited, and nothing where nothing is earned", () => {
    expect(note(after(6), wait(6, "months", "creditedAtEnd"))).toBe(
      "Annual leave is earned during its Waiting period, so a Worker gets that share on top of the full Allowance when the Leave year starts. To give only the full Allowance, choose “Nothing is earned until it ends”.",
    );
    expect(note(after(6), wait(6))).toBeUndefined();
  });

  it("measures weeks and days against the months, which they never match", () => {
    // 6 months are 181 to 184 days.
    expect(note(after(6), wait(26, "weeks"))).toBe(
      "Annual leave’s Waiting period is 26 weeks, but the first full Leave year starts after 6 months. A Worker has a share of it in between.",
    );
    expect(note(after(6), wait(200, "days"))).toBe(
      "Annual leave’s Waiting period is 200 days, but the first full Leave year starts after 6 months. A Worker waits into that year, and loses the share for it.",
    );
  });

  it("says the whole Allowance, not a share, where joiners get the whole first year", () => {
    const whole = (
      waitingPeriod: WaitingPeriodSetting | null,
      accrual?: "monthly",
    ) =>
      waitingPeriodNoteOf("Annual leave", after(6), {
        allowance: 25,
        waitingPeriod,
        wholeFirstYear: true,
        ...(accrual && { accrual }),
      });
    expect(whole(null)).toBe(
      "Annual leave has no Waiting period, so a Worker has the whole Allowance for their first 6 months, and a full Allowance after that.",
    );
    expect(whole(null, "monthly")).toMatch(/has a share of it for/);
    expect(whole(wait(6, "months", "creditedAtEnd"))).toMatch(
      /gets a whole one for the part year on top of the full Allowance/,
    );
    expect(whole(wait(3, "months", "creditedAtEnd"))).toMatch(
      /has the whole Allowance in between/,
    );
    // One in which nothing is earned still cuts it.
    expect(whole(wait(3))).toMatch(/has a share of it in between/);
  });

  it("says nothing where the Leave year starts on the Start date or a fixed day, or the Type gives nothing", () => {
    expect(note(after(0))).toBeUndefined();
    expect(note(after(0), wait(6))).toBeUndefined();
    expect(note({ day: 1, month: 4 }, wait(6))).toBeUndefined();
    expect(note(after(6), null, 0)).toBeUndefined();
  });
});
