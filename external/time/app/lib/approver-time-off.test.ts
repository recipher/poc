import { describe, expect, it } from "vitest";

import { approverMay } from "./approver-time-off";
import type { TimeOffState } from "./time-off";

const piece = (state: TimeOffState, lastDay: string | null = "2026-06-03") => ({
  state,
  lastDay,
});
const deciding = { decides: true, archived: false };

describe("what an Approver may do to a Worker's Time off", () => {
  it("corrects and cancels Approved and Recorded Time off, days gone or not", () => {
    expect(approverMay(piece("approved"), deciding)).toEqual({
      correct: true,
      cancel: true,
    });
    expect(approverMay(piece("recorded", "2020-01-01"), deciding)).toEqual({
      correct: true,
      cancel: true,
    });
  });

  it("corrects a Requested request, which is declined rather than cancelled", () => {
    expect(approverMay(piece("requested"), deciding)).toEqual({
      correct: true,
    });
  });

  it("ends and cancels Open Absence, ending it even without deciding", () => {
    expect(approverMay(piece("recorded", null), deciding)).toEqual({
      end: true,
      cancel: true,
    });
    expect(
      approverMay(piece("recorded", null), { decides: false, archived: false }),
    ).toEqual({ end: true });
  });

  it("does nothing more to Declined or Cancelled Time off", () => {
    expect(approverMay(piece("declined"), deciding)).toEqual({});
    expect(approverMay(piece("cancelled"), deciding)).toEqual({});
  });

  it("only cancels an Archived Worker's Time off", () => {
    expect(
      approverMay(piece("approved"), { decides: true, archived: true }),
    ).toEqual({ cancel: true });
  });

  it("neither corrects nor cancels without deciding", () => {
    expect(
      approverMay(piece("approved"), { decides: false, archived: false }),
    ).toEqual({});
  });
});
