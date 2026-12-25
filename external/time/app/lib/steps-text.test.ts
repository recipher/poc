import { describe, expect, it } from "vitest";

import {
  serviceDateText,
  serviceLineOf,
  serviceReasonText,
  serviceText,
} from "./steps-text.ts";

// How Steps (ADR 0105) read on a Balance card.

const reached = { months: 300, allowance: 36, reachedOn: "2027-03-01" };

const reason = (over: Partial<Parameters<typeof serviceReasonText>[0]> = {}) =>
  serviceReasonText({
    service: { step: reached },
    allowance: 36,
    unit: "days",
    yearStart: "2027-01-01",
    today: "2027-01-15",
    forApprover: false,
    ...over,
  });

describe("the card's line", () => {
  it("gives the service behind the Allowance, and the next Step", () => {
    expect(
      serviceLineOf(
        {
          step: { months: 30, allowance: 12, reachedOn: "2026-07-15" },
          next: {
            months: 42,
            allowance: 14,
            reachedOn: "2027-07-15",
            countsFrom: "2027-07-15",
          },
        },
        12,
        "days",
      ),
    ).toEqual({
      now: "12 days at 2 years 6 months’ service",
      next: "14 days from 15 Jul 2027",
    });
  });

  it("says so before the first Step, and has no second part after the last", () => {
    expect(
      serviceLineOf(
        { firstStep: 12, measuredOn: "2026-12-31" },
        202 * 60 + 30,
        "hours",
      ),
    ).toEqual({ now: "202h 30m before 1 year’s service", next: undefined });
  });

  it("leaves out the part of a length there's none of", () => {
    expect([1, 6, 12, 13, 24, 30].map(serviceText)).toEqual([
      "1 month",
      "6 months",
      "1 year",
      "1 year 1 month",
      "2 years",
      "2 years 6 months",
    ]);
  });
});

describe("the reason on the opened card", () => {
  it("says a Step still to come counts for the whole of the Leave year", () => {
    expect(reason()).toBe(
      "Your Allowance is 36 days because you reach 25 years’ service on 1 Mar 2027, and it counts for the whole of this Leave year.",
    );
    expect(reason({ today: "2027-03-01", forApprover: true })).toBe(
      "Their Allowance is 36 days because they reached 25 years’ service on 1 Mar 2027, and it counts for the whole of this Leave year.",
    );
  });

  it("only says when one from before the Leave year was reached", () => {
    expect(reason({ yearStart: "2028-01-01", today: "2028-05-01" })).toBe(
      "Your Allowance is 36 days because you reached 25 years’ service on 1 Mar 2027.",
    );
  });

  it("says the first wasn't reached by the day service is measured on", () => {
    const service = { firstStep: 6, measuredOn: "2027-12-31" };
    expect(reason({ service, allowance: 10 })).toBe(
      "Your Allowance is 10 days because you won’t have reached 6 months’ service by 31 Dec 2027.",
    );
    expect(
      reason({
        service,
        allowance: 10,
        today: "2028-01-01",
        forApprover: true,
      }),
    ).toBe(
      "Their Allowance is 10 days because they hadn’t reached 6 months’ service by 31 Dec 2027.",
    );
  });
  it("says where service counts from, only from before the Start date", () => {
    expect(serviceDateText({ step: reached, serviceDate: "2002-03-01" })).toBe(
      "Service counts from 1 Mar 2002, before the Start date.",
    );
    expect(serviceDateText({ step: reached })).toBeUndefined();
  });
});
