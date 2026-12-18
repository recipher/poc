import { describe, expect, it } from "vitest";

import { replacementOf, type ComparedSchedule } from "./replacement";
import type { ScheduleInputs } from "./schedule";

const cycleInputs: ScheduleInputs = {
  milestoneSetVersionId: "v1",
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "last-day" },
  parties: {
    legalEntity: { id: "le", country: "GB", region: null },
    payrollProvider: { id: "pp", country: "GB", region: null },
  },
  workingWeeks: [{ country: "GB", days: [1, 2, 3, 4, 5] }],
};

const live: ComparedSchedule = {
  dates: [
    { milestone: "Funding", landed: "2026-12-29" },
    { milestone: "Pay date", landed: "2026-12-31" },
  ],
  milestoneSetVersion: 1,
  inputs: {
    milestoneSetVersionId: "v1",
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "last-day" },
    parties: {
      legalEntity: { id: "le", country: "GB", region: null },
      payrollProvider: { id: "pp", country: "GB", region: null },
    },
    workingWeeks: [{ country: "GB", days: [1, 2, 3, 4, 5] }],
  },
};

describe("replacementOf", () => {
  it("names an Off-cycle's picked Pay date that changed", () => {
    const { milestoneSetVersionId, parties, workingWeeks } = cycleInputs;
    const inputs = { milestoneSetVersionId, parties, workingWeeks };
    const offCycle = (payDate: string): ComparedSchedule => ({
      ...live,
      inputs: { ...inputs, payDate },
    });

    expect(
      replacementOf(offCycle("2027-01-16"), offCycle("2027-02-10")).inputs,
    ).toEqual(["Picked pay date Sat 16 Jan → Wed 10 Feb"]);
    expect(
      replacementOf(offCycle("2027-01-16"), offCycle("2027-01-16")).inputs,
    ).toEqual([]);
  });

  it("finds nothing when the Draft matches", () => {
    expect(replacementOf(live, live)).toEqual({ dates: [], inputs: [] });
  });

  it.each([
    [
      "the Milestone set version",
      { milestoneSetVersion: 2 },
      "Milestone set version 1 → 2",
    ],
    [
      "the Pay date rule",
      {
        inputs: {
          ...live.inputs,
          rule: { kind: "days-before-end", days: 2 },
        },
      },
      "Pay date rule on the last day of the period → 2 days before the period ends",
    ],
    [
      "a Party's Region",
      {
        inputs: {
          ...live.inputs,
          parties: {
            ...live.inputs.parties,
            legalEntity: { id: "le", country: "GB", region: "GB-SCT" },
          },
        },
      },
      "Legal entity’s region none → GB-SCT",
    ],
    [
      "a different Party",
      {
        inputs: {
          ...live.inputs,
          parties: {
            ...live.inputs.parties,
            payrollProvider: { id: "other", country: "GB", region: null },
          },
        },
      },
      "Payroll provider",
    ],
    [
      "a Working week",
      {
        inputs: {
          ...live.inputs,
          workingWeeks: [{ country: "GB", days: [1, 2, 3, 4] }],
        },
      },
      "Working week in GB Mon Tue Wed Thu Fri → Mon Tue Wed Thu",
    ],
  ] as const)("names %s", (_, change, named) => {
    expect(
      replacementOf(live, { ...live, ...change } as ComparedSchedule).inputs,
    ).toEqual([named]);
  });

  it("gives each changed date, Live's then the Draft's", () => {
    expect(
      replacementOf(live, {
        ...live,
        dates: [
          { milestone: "Funding", landed: "2026-12-28" },
          { milestone: "Pay date", landed: "2026-12-31" },
        ],
      }).dates,
    ).toEqual([
      { milestone: "Funding", live: "2026-12-29", draft: "2026-12-28" },
    ]);
  });
});
