// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  addMilestone,
  dropMilestone,
  moveDown,
  moveMilestone,
  moveUp,
  removeMilestone,
  rowsOfMilestones,
  setSide,
  type MilestoneRow,
} from "./milestone-set-form";
import { payDateMilestone } from "./milestone-sets";

/** A row named `name` on `side`, `days` from its neighbour. */
const row = (
  key: string,
  name: string,
  side: MilestoneRow["side"],
  days = "2",
): MilestoneRow => ({
  key,
  name,
  side,
  days,
  role: "",
  legalEntity: true,
  account: false,
  payrollProvider: false,
});

const payDate = (): MilestoneRow => ({
  ...row("p", "Pay date", "pay-date", "0"),
});

/** Cutoff and Approval before the Pay date, Payslips after it. */
const rows = [
  row("c", "Cutoff", "before", "3"),
  row("a", "Approval", "before", "1"),
  payDate(),
  row("s", "Payslips", "after", "2"),
];

/** Each row's name and side, in order. */
const order = (rows: MilestoneRow[]) =>
  rows.map(({ name, side }) => `${name} ${side}`);

describe("moveMilestone", () => {
  it("moves a Milestone within its side", () => {
    expect(order(moveUp(rows, 1))).toEqual([
      "Approval before",
      "Cutoff before",
      "Pay date pay-date",
      "Payslips after",
    ]);
  });

  it("moves the last before the Pay date across it, to after, keeping its gap", () => {
    const moved = moveDown(rows, 1);

    expect(order(moved)).toEqual([
      "Cutoff before",
      "Pay date pay-date",
      "Approval after",
      "Payslips after",
    ]);
    expect(moved[2]!.days).toBe("1");
  });

  it("moves the first after the Pay date across it, to before, keeping its gap", () => {
    const moved = moveUp(rows, 3);

    expect(order(moved)).toEqual([
      "Cutoff before",
      "Approval before",
      "Payslips before",
      "Pay date pay-date",
    ]);
    expect(moved[2]!.days).toBe("2");
  });

  it("moves a Milestone anywhere in one go, as dragging does, setting its side", () => {
    expect(order(moveMilestone(rows, 0, 3))).toEqual([
      "Approval before",
      "Pay date pay-date",
      "Payslips after",
      "Cutoff after",
    ]);
  });

  it("does nothing past either end, or for the Pay date", () => {
    expect(moveUp(rows, 0)).toBe(rows);
    expect(moveDown(rows, 3)).toBe(rows);
    expect(moveUp(rows, 2)).toBe(rows);
    expect(moveMilestone(rows, 2, 0)).toBe(rows);
  });
});

describe("dropMilestone", () => {
  it("drops a Milestone in the place of the one it's dropped on, as Move up and Move down would put it", () => {
    expect(dropMilestone(rows, "s", "c")).toEqual(moveMilestone(rows, 3, 0));
    expect(order(dropMilestone(rows, "c", "a"))).toEqual(
      order(moveDown(rows, 0)),
    );
  });

  it("drops a Milestone on the Pay date across it, changing its side and keeping its gap", () => {
    const after = dropMilestone(rows, "a", "p");
    expect(order(after)).toEqual([
      "Cutoff before",
      "Pay date pay-date",
      "Approval after",
      "Payslips after",
    ]);
    expect(after[2]!.days).toBe("1");

    expect(order(dropMilestone(rows, "s", "p"))).toEqual([
      "Cutoff before",
      "Approval before",
      "Payslips before",
      "Pay date pay-date",
    ]);
  });

  it("does nothing for the Pay date, a drop on itself, nowhere or an unknown key", () => {
    expect(dropMilestone(rows, "p", "c")).toBe(rows);
    expect(dropMilestone(rows, "c", "c")).toBe(rows);
    expect(dropMilestone(rows, "c", undefined)).toBe(rows);
    expect(dropMilestone(rows, "x", "c")).toBe(rows);
    expect(dropMilestone(rows, "c", "x")).toBe(rows);
  });
});

describe("setSide", () => {
  it("moves a Milestone to the Pay date's other side, next to it", () => {
    expect(order(setSide(rows, 0, "after"))).toEqual([
      "Approval before",
      "Pay date pay-date",
      "Cutoff after",
      "Payslips after",
    ]);
    expect(order(setSide(rows, 3, "before"))).toEqual(order(moveUp(rows, 3)));
  });

  it("does nothing for the side it's on", () => {
    expect(setSide(rows, 0, "before")).toBe(rows);
  });
});

describe("addMilestone and removeMilestone", () => {
  it("adds a blank Milestone next to the Pay date before it, or last after it", () => {
    const before = addMilestone(rows, "before");
    expect(order(before)).toEqual([
      "Cutoff before",
      "Approval before",
      " before",
      "Pay date pay-date",
      "Payslips after",
    ]);
    const after = addMilestone(rows, "after");
    expect(order(after)).toEqual([
      "Cutoff before",
      "Approval before",
      "Pay date pay-date",
      "Payslips after",
      " after",
    ]);
    expect(after[4]).toEqual({
      key: expect.not.stringMatching(/^[cap s]$/),
      name: "",
      side: "after",
      days: "",
      role: "",
      legalEntity: false,
      account: false,
      payrollProvider: false,
    });
  });

  it("gives each new Milestone its own key", () => {
    const twice = addMilestone(addMilestone(rows, "before"), "before");
    expect(new Set(twice.map(({ key }) => key)).size).toBe(6);
  });

  it("removes any Milestone but the Pay date", () => {
    expect(order(removeMilestone(rows, 1))).toEqual([
      "Cutoff before",
      "Pay date pay-date",
      "Payslips after",
    ]);
    expect(removeMilestone(rows, 2)).toBe(rows);
  });
});

describe("rowsOfMilestones", () => {
  it("starts a new set with the Pay date alone", () => {
    expect(rowsOfMilestones([payDateMilestone])).toEqual([
      {
        key: "0",
        name: "Pay date",
        side: "pay-date",
        days: "0",
        role: "",
        legalEntity: true,
        account: false,
        payrollProvider: false,
      },
    ]);
  });
});
