import { describe, expect, it } from "vitest";

import type { OccasionUnit } from "../policies";
import { occasion, type OccasionRow, type PerOccasion } from "./occasion";
import type { Fields } from "./setting";

const newId = () => "id";

const columns = {
  occasionByCase: false,
  occasionGives: "amount",
  occasionAllowance: null,
  occasionAllowanceMinutes: null,
  occasionDeadlineBy: null,
  occasionDeadlineCount: null,
  occasionDeadlineUnit: null,
  occasionMostBlocks: null,
  proRate: false,
  cases: [],
} satisfies OccasionRow;

function expectKept(
  slice: PerOccasion,
  fields: Record<string, string>,
  row: OccasionRow,
  change: Record<string, unknown>,
) {
  const { unit } = slice;
  expect(occasion.form.write(slice, unit)).toEqual(fields);
  expect(
    occasion.form.read(fields, { unit, newId }, (field) => expect.fail(field)),
  ).toEqual(slice);
  expect(occasion.rows.write(slice, unit)).toEqual(row);
  expect(occasion.rows.read(row, unit)).toEqual(slice);
  expect(occasion.change.write(slice, unit)).toEqual({ occasion: change });
  expect(occasion.change.read({ occasion: change })).toEqual(slice);
}

const wrongWith = (sent: Fields, unit?: OccasionUnit) => {
  const issues: [string, string][] = [];
  occasion.form.read(sent, { unit, newId }, (...issue) => issues.push(issue));
  return issues;
};

describe("one amount", () => {
  it("keeps one in days, with a Deadline and most Blocks", () =>
    expectKept(
      {
        per: "occasion",
        unit: "days",
        proRate: true,
        gives: {
          allowance: 2.5,
          deadline: { by: "finish", count: 56, unit: "weeks" },
          mostBlocks: 2,
        },
      },
      {
        occasionAllowance: "2.5",
        deadlineBy: "finish",
        deadlineCount: "56",
        deadlineUnit: "weeks",
        blocksLimited: "on",
        mostBlocks: "2",
        proRate: "on",
      },
      {
        ...columns,
        occasionAllowance: "2.5",
        occasionDeadlineBy: "finish",
        occasionDeadlineCount: 56,
        occasionDeadlineUnit: "weeks",
        occasionMostBlocks: 2,
        proRate: true,
      },
      {
        unit: "days",
        proRate: true,
        gives: {
          allowance: 2.5,
          deadline: { by: "finish", count: 56, unit: "weeks" },
          mostBlocks: 2,
        },
      },
    ));

  it("keeps one in hours", () =>
    expectKept(
      {
        per: "occasion",
        unit: "hours",
        proRate: false,
        gives: { allowance: 455, deadline: null, mostBlocks: null },
      },
      { occasionAllowance: "7", occasionAllowanceMinutes: "35" },
      { ...columns, occasionAllowanceMinutes: 455 },
      { unit: "hours", proRate: false, gives: { allowance: 455 } },
    ));

  it.each(["weeks", "calendarDays"] as const)("keeps one in %s", (unit) =>
    expectKept(
      {
        per: "occasion",
        unit,
        proRate: false,
        gives: { allowance: 14, deadline: null, mostBlocks: null },
      },
      { occasionAllowance: "14" },
      { ...columns, occasionAllowance: "14" },
      { unit, proRate: false, gives: { allowance: 14 } },
    ),
  );

  it("keeps no fixed amount", () =>
    expectKept(
      {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: { allowance: null, deadline: null, mostBlocks: null },
      },
      { noFixedAmount: "on" },
      { ...columns, occasionGives: "noFixedAmount" },
      { unit: "days", proRate: false, gives: { allowance: null } },
    ));

  it("never pro-rates weeks", () => {
    const sent = { occasionAllowance: "2", proRate: "on" };
    const read = occasion.form.read(sent, { unit: "weeks", newId }, (field) =>
      expect.fail(field),
    );
    expect(read.proRate).toBe(false);
  });

  it("says what's wrong with each field", () => {
    expect(wrongWith({})).toEqual([
      ["unit", "Choose days, hours, weeks or calendar days"],
      [
        "occasionAllowance",
        "Give an Allowance in whole or half days, from 0 to 366",
      ],
    ]);
    expect(
      wrongWith(
        {
          occasionAllowance: "1.5",
          deadlineBy: "start",
          deadlineCount: "19",
          deadlineUnit: "years",
          blocksLimited: "on",
          mostBlocks: "0",
        },
        "weeks",
      ),
    ).toEqual([
      ["occasionAllowance", "Give an Allowance in whole weeks, from 0 to 366"],
      [
        "deadlineCount",
        "Give a whole number for the Deadline, at most 18 years",
      ],
      ["mostBlocks", "Give a whole number of Blocks from 1 to 99"],
    ]);
  });
});

describe("Cases", () => {
  it("keeps them in order, in hours", () =>
    expectKept(
      {
        per: "occasion",
        unit: "hours",
        proRate: true,
        gives: {
          cases: [
            {
              name: "Marriage",
              allowance: 2250,
              deadline: { by: "start", count: 1, unit: "months" },
              mostBlocks: 1,
            },
            { name: "Jury", allowance: null, deadline: null, mostBlocks: null },
          ],
        },
      },
      {
        occasionGives: "cases",
        cases:
          '[{"name":"Marriage","occasionAllowance":"37","occasionAllowanceMinutes":"30","deadlineBy":"start","deadlineCount":"1","deadlineUnit":"months","blocksLimited":"on","mostBlocks":"1"},{"name":"Jury","noFixedAmount":"on"}]',
        proRate: "on",
      },
      {
        ...columns,
        occasionByCase: true,
        occasionGives: null,
        proRate: true,
        cases: [
          {
            position: 0,
            name: "Marriage",
            unit: "hours",
            allowance: null,
            allowanceMinutes: 2250,
            deadlineBy: "start",
            deadlineCount: 1,
            deadlineUnit: "months",
            mostBlocks: 1,
          },
          {
            position: 1,
            name: "Jury",
            unit: "hours",
            allowance: null,
            allowanceMinutes: null,
            deadlineBy: null,
            deadlineCount: null,
            deadlineUnit: null,
            mostBlocks: null,
          },
        ],
      },
      {
        unit: "hours",
        proRate: true,
        gives: {
          cases: [
            {
              name: "Marriage",
              allowance: 2250,
              deadline: { by: "start", count: 1, unit: "months" },
              mostBlocks: 1,
            },
            { name: "Jury", allowance: null },
          ],
        },
      },
    ));

  it("says what's wrong with one under its own field, which it owns", () => {
    const cases = JSON.stringify([
      { name: " Marriage ", occasionAllowance: "5" },
      { name: "marriage", occasionAllowance: "" },
      { name: "", noFixedAmount: "on" },
      { name: "x".repeat(81), noFixedAmount: "on" },
    ]);
    expect(wrongWith({ occasionGives: "cases", cases }, "days")).toEqual([
      ["cases.1.name", "Another Case here has this name"],
      [
        "cases.1.occasionAllowance",
        "Give an Allowance in whole or half days, from 0 to 366",
      ],
      ["cases.2.name", "Give the Case a name"],
      ["cases.3.name", "Keep the name to 80 characters"],
    ]);
    expect(occasion.form.owns("cases.1.name")).toBe(true);
    expect(occasion.form.owns("steps.1")).toBe(false);
  });

  it.each([
    ["none", undefined],
    ["an empty list", "[]"],
    ["not JSON", "["],
    ["not a list", "{}"],
    ["a Case with no name", '[{"noFixedAmount":"on"}]'],
    ["a Deadline by neither", '[{"name":"A","deadlineBy":"never"}]'],
    ["51", JSON.stringify(Array(51).fill({ name: "A" }))],
  ])("refuses %s", (_what, cases) => {
    expect(wrongWith({ occasionGives: "cases", cases }, "days")).toEqual([
      ["cases", "List 1 to 50 Cases"],
    ]);
  });
});
