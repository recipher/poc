// @vitest-environment node
import { describe, expect, it } from "vitest";

import { checkMilestoneSet } from "../lib/milestone-set-checks";
import { payDateMilestone } from "../lib/milestone-sets";
import {
  milestoneSetErrors,
  milestoneSetInput,
} from "./milestone-set-input.server";

/** A Weekly External set: Approval before the Pay date, Payslips after. */
const weekly = {
  milestoneSetName: "Weekly with approval",
  frequency: "weekly",
  kind: "external",
  "milestones.0.side": "before",
  "milestones.0.name": "Approval",
  "milestones.0.days": "2",
  "milestones.0.role": "payroll-approval",
  "milestones.0.legalEntity": "on",
  "milestones.0.account": "on",
  "milestones.7.side": "pay-date",
  "milestones.3.side": "after",
  "milestones.3.name": "Payslips",
  "milestones.3.days": "0",
  "milestones.3.role": "none",
  "milestones.3.payrollProvider": "on",
} as Record<string, string>;

/** `values` with `changes`, and without the fields `changes` sets `undefined`. */
function with_(
  values: Record<string, string>,
  changes: Record<string, string | undefined>,
) {
  const changed: Record<string, string> = { ...values };
  for (const [field, value] of Object.entries(changes)) {
    if (value === undefined) delete changed[field];
    else changed[field] = value;
  }
  return changed;
}

/** What the server's schema says is wrong with `values`, by field. */
function serverErrors(values: Record<string, string>) {
  const parsed = milestoneSetInput.safeParse(values);
  return parsed.success ? {} : milestoneSetErrors(parsed.error, values);
}

/** Expects the server's schema and the form's checks to say `errors`. */
function expectRefused(
  values: Record<string, string>,
  errors: Record<string, string>,
) {
  expect(serverErrors(values)).toEqual(errors);
  expect(checkMilestoneSet(values)).toEqual(errors);
}

/** Expects the server's schema and the form's checks to allow `values`. */
function expectAllowed(values: Record<string, string>) {
  expect(serverErrors(values)).toEqual({});
  expect(checkMilestoneSet(values)).toEqual({});
}

describe("milestoneSetInput", () => {
  it("reads a set and its Milestones in order, trimmed, the Pay date fixed", () => {
    expect(
      milestoneSetInput.parse(
        with_(weekly, {
          milestoneSetName: "  Weekly with approval ",
          "milestones.0.name": " Approval  ",
          "milestones.0.days": " 2 ",
        }),
      ),
    ).toEqual({
      name: "Weekly with approval",
      frequency: "weekly",
      kind: "external",
      milestones: [
        {
          name: "Approval",
          side: "before",
          days: 2,
          role: "payroll-approval",
          legalEntity: true,
          account: true,
          payrollProvider: false,
          operationsTeam: false,
        },
        payDateMilestone,
        {
          name: "Payslips",
          side: "after",
          days: 0,
          role: null,
          legalEntity: false,
          account: false,
          payrollProvider: true,
          operationsTeam: false,
        },
      ],
    });
  });

  it("reads an Off-cycle milestone set as one with no Pay frequency", () => {
    expect(
      milestoneSetInput.parse(with_(weekly, { frequency: "off-cycle" })),
    ).toEqual(expect.objectContaining({ frequency: null, kind: "external" }));
  });

  it("keeps the Pay date as it always is, whatever's sent for it", () => {
    const parsed = milestoneSetInput.parse(
      with_(weekly, {
        "milestones.7.name": "Payday",
        "milestones.7.days": "3",
        "milestones.7.role": "funding-due",
        "milestones.7.payrollProvider": "on",
      }),
    );

    expect(parsed.milestones[1]).toEqual(payDateMilestone);
  });

  it("allows a set of the Pay date alone", () => {
    expectAllowed({
      milestoneSetName: "Bare",
      frequency: "monthly",
      kind: "internal",
      "milestones.0.side": "pay-date",
    });
  });

  it("needs a name, a Pay frequency and a kind", () => {
    expectRefused(
      with_(weekly, {
        milestoneSetName: "  ",
        frequency: "yearly",
        kind: undefined,
      }),
      {
        milestoneSetName: "Enter a name",
        frequency: "Choose a pay frequency",
        kind: "Choose internal or external",
      },
    );
  });

  it("limits the set's name and each Milestone's to 100 characters", () => {
    expectAllowed(
      with_(weekly, {
        milestoneSetName: "x".repeat(100),
        "milestones.0.name": "y".repeat(100),
      }),
    );
    expectRefused(
      with_(weekly, {
        milestoneSetName: "x".repeat(101),
        "milestones.0.name": "y".repeat(101),
      }),
      {
        milestoneSetName: "Keep the name to 100 characters or fewer",
        "milestones.0.name": "Keep the name to 100 characters or fewer",
      },
    );
  });

  it("needs each Milestone's name", () => {
    expectRefused(with_(weekly, { "milestones.3.name": " " }), {
      "milestones.3.name": "Enter a name",
    });
  });

  it("keeps each Milestone's name unique, ignoring case, the Pay date's included", () => {
    expectRefused(with_(weekly, { "milestones.3.name": "approval" }), {
      "milestones.3.name": "There’s already a milestone called Approval",
    });
    expectRefused(with_(weekly, { "milestones.0.name": "PAY DATE" }), {
      "milestones.0.name": "There’s already a milestone called Pay date",
    });
  });

  it.each([
    [
      "weekly",
      "7",
      "8",
      "Enter 0 to 7 days: no more than one weekly pay period",
    ],
    [
      "fortnightly",
      "14",
      "15",
      "Enter 0 to 14 days: no more than one fortnightly pay period",
    ],
    [
      "four-weekly",
      "28",
      "29",
      "Enter 0 to 28 days: no more than one four-weekly pay period",
    ],
    [
      "semi-monthly",
      "15",
      "16",
      "Enter 0 to 15 days: no more than one semi-monthly pay period",
    ],
    [
      "monthly",
      "31",
      "32",
      "Enter 0 to 31 days: no more than one monthly pay period",
    ],
    [
      "quarterly",
      "92",
      "93",
      "Enter 0 to 92 days: no more than one quarterly pay period",
    ],
    [
      "half-yearly",
      "184",
      "185",
      "Enter 0 to 184 days: no more than one half-yearly pay period",
    ],
    [
      "annually",
      "366",
      "367",
      "Enter 0 to 366 days: no more than one annual pay period",
    ],
    [
      "off-cycle",
      "31",
      "32",
      "Enter 0 to 31 days: no more than 31 days for an off-cycle",
    ],
  ])(
    "allows a %s gap from 0 to %s days, saying why for more",
    (frequency, most, tooMany, message) => {
      expectAllowed(with_(weekly, { frequency, "milestones.0.days": "0" }));
      expectAllowed(with_(weekly, { frequency, "milestones.0.days": most }));
      expectRefused(
        with_(weekly, { frequency, "milestones.0.days": tooMany }),
        { "milestones.0.days": message },
      );
    },
  );

  it.each(["", "-1", "1.5", "two"])("refuses %j days", (days) => {
    expectRefused(with_(weekly, { "milestones.0.days": days }), {
      "milestones.0.days":
        "Enter 0 to 7 days: no more than one weekly pay period",
    });
  });

  it("needs a whole number of days even with no Pay frequency", () => {
    expectRefused(
      with_(weekly, { frequency: undefined, "milestones.0.days": "x" }),
      {
        frequency: "Choose a pay frequency",
        "milestones.0.days": "Enter a number of days",
      },
    );
  });

  it("needs at least one Party", () => {
    expectRefused(
      with_(weekly, {
        "milestones.0.legalEntity": undefined,
        "milestones.0.account": undefined,
      }),
      { "milestones.0.parties": "Choose at least one party" },
    );
  });

  it("allows Account alone on an External set", () => {
    expectAllowed(with_(weekly, { "milestones.0.legalEntity": undefined }));
  });

  it.each(["internal", "external"])(
    "allows the Operations team alone on an %s set",
    (kind) => {
      const values = with_(weekly, {
        kind,
        "milestones.0.legalEntity": undefined,
        "milestones.0.account": undefined,
        "milestones.0.operationsTeam": "on",
      });

      expectAllowed(values);
      expect(milestoneSetInput.parse(values).milestones[0]).toEqual(
        expect.objectContaining({
          legalEntity: false,
          account: false,
          payrollProvider: false,
          operationsTeam: true,
        }),
      );
    },
  );

  it("keeps the Pay date's Party the Legal Entity alone, whatever's sent for it", () => {
    expect(
      milestoneSetInput.parse(
        with_(weekly, { "milestones.7.operationsTeam": "on" }),
      ).milestones[1],
    ).toEqual(payDateMilestone);
    expect(payDateMilestone).toEqual(
      expect.objectContaining({ legalEntity: true, operationsTeam: false }),
    );
  });

  it("refuses Account on an Internal set", () => {
    expectRefused(with_(weekly, { kind: "internal" }), {
      "milestones.0.parties": "Account is for external milestone sets only",
    });
  });

  it("allows each role once in the set", () => {
    expectRefused(with_(weekly, { "milestones.3.role": "payroll-approval" }), {
      "milestones.3.role": "Another milestone already has this role",
    });
    expectRefused(with_(weekly, { "milestones.3.role": "manager-signoff" }), {
      "milestones.3.role": "Choose a role",
    });
  });

  it("refuses a side that doesn't match a Milestone's place", () => {
    expectRefused(with_(weekly, { "milestones.3.side": "before" }), {
      "milestones.3.side": "Move it before the pay date",
    });
    expectRefused(with_(weekly, { "milestones.0.side": "sideways" }), {
      "milestones.0.side": "Choose before or after",
    });
  });

  it("refuses a set with no Pay date, or two", () => {
    expect(
      milestoneSetInput.safeParse(
        with_(weekly, { "milestones.7.side": undefined }),
      ).success,
    ).toBe(false);
    expect(
      milestoneSetInput.safeParse(
        with_(weekly, { "milestones.3.side": "pay-date" }),
      ).success,
    ).toBe(false);
  });
});
