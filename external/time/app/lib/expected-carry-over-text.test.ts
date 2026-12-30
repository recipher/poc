// @vitest-environment node
import { describe, expect, it } from "vitest";

import { balanceOf, leave } from "../test/taken-next-year.ts";
import { allowanceLineOf } from "./allowance-strip.ts";
import { approvingOf } from "./approving.ts";
import { balanceRowsOf } from "./balance-rows.ts";
import { madeUpText, sumText } from "./entitlement-text.ts";
import { leavesOf } from "./leaves.ts";
import { carriedUsedText, leavesTableOf, leavesText } from "./leaves-text.ts";

// How what's expected to carry into the next Leave year is said (ADR 0125):
// always as expected, to the Worker, their Approvers and Administrators.

const on = "2027-11-15";
const next = balanceOf({ on, in: "2028-07-03" });
const name = "Annual leave";
const counts =
  "That counts 20 days expected to carry over from 2027, which may change until it ends.";
const notKnown =
  "What there’ll be to take in the Leave year to 31 Dec 2029 isn’t known until 1 Jan 2028.";

const balances = ["2027-07-01", "2028-07-03", "2029-07-02"].map((held) =>
  balanceOf({ on, in: held }),
);
const asked = (from: string, days: number) =>
  leavesOf(balances, "annual", leave(from, days));

describe("the next Leave year's Balance, in words", () => {
  it("says what carries is expected, in its rows, its sum and how it's made up", () => {
    expect(balanceRowsOf(next, on).carried).toEqual([
      {
        label: "Expected to be carried from 2027",
        days: 20,
        left: 20,
        date: "use by 31 Dec",
        warn: false,
      },
    ]);
    expect(sumText(next.entitlement, "days")).toBe(
      "20 −20 for the next Leave year +20 expected to be carried from 2027",
    );
    expect(allowanceLineOf(next.entitlement, "days")).toContain(
      "+ 20 days expected to be carried from 2027",
    );
    expect(madeUpText(name, next.entitlement, "days", next)).toContain(
      "20 days expected to carry over from the Leave year to 31 Dec 2027, less any more Time off taken in it. They’re fixed when it ends.",
    );
  });
});

describe("asking for leave in the next Leave year", () => {
  it("gives no warning within what's expected, and says it's expected", () => {
    const said = leavesText(name, asked("2028-07-03", 10));
    expect(said.warnings).toEqual([]);
    expect(said.leaves).toEqual([
      "In the Leave year to 31 Dec 2028: 10 expected to be carried from 2027 (use by 31 Dec): 20 → 10 left",
      counts,
    ]);
  });

  it("warns beyond it, once", () => {
    expect(leavesText(name, asked("2028-07-03", 22)).warnings).toEqual([
      "That’s 2 days more Annual leave than is expected to be usable by 24 Jul.",
    ]);
  });

  it("says so in the table of a request across two", () => {
    const { rows, beneath } = leavesTableOf(name, asked("2027-12-29", 5));
    expect(rows[1]).toMatchObject({ has: "17 days", expected: true });
    expect(rows[0]).not.toHaveProperty("expected");
    expect(beneath).toContain(
      "That counts 17 days expected to carry over from 2027, which may change until it ends.",
    );
  });

  it("tells the Approver deciding it the same", () => {
    const days = leave("2028-07-03", 10).map((day) => ({
      ...day,
      state: "requested" as const,
    }));
    const deciding = [balanceOf({ on, in: "2028-07-03", days })];
    const leaves = leavesOf(deciding, "annual", days, { awaiting: true });
    expect(
      approvingOf({
        typeName: name,
        leaves,
        brokenLimits: [],
        outside: [],
        carriedUsed: carriedUsedText(deciding, "annual", days, days, on),
      }),
    ).toEqual({
      agrees: [],
      left: ["Left, as expected: 20 days → 10 days"],
      notes: [
        counts,
        "Uses 10 days expected to be carried from 2027, which lapse after 31 Dec 2028.",
      ],
    });
  });
});

describe("asking for leave in a Leave year after the next", () => {
  const leaves = asked("2029-07-02", 5);

  it("says it isn't known yet, with no warning or figure", () => {
    expect(leavesText(name, leaves)).toEqual({
      leaves: [notKnown],
      warnings: [],
    });
    expect(
      approvingOf({
        typeName: name,
        leaves,
        brokenLimits: [],
        outside: [],
        carriedUsed: [],
      }),
    ).toEqual({ agrees: [], left: [], notes: [notKnown], notKnown: true });
    expect(leavesTableOf(name, leaves)).toMatchObject({
      rows: [{ has: "Not known yet", leaves: "Not known yet", over: false }],
      beneath: [notKnown],
    });
  });
});
