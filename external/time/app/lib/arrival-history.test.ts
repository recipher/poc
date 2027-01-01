// @vitest-environment node
import { describe, expect, it } from "vitest";

import { readIn } from "../test/said.ts";
import { arrivalHistoryLines } from "./arrival-history.ts";

const priya = { id: "auth0|priya", name: "Priya" };
const tom = { id: "auth0|tom", name: "Tom Hughes" };
const at = (day: string) => `${day}T10:00:00.000Z`;

const linesRead = (changes: Parameters<typeof arrivalHistoryLines>[0]) =>
  arrivalHistoryLines(changes).map(({ id, words }) => ({
    id,
    words: readIn(words),
  }));

describe("an Arrival's History", () => {
  it("says each Change, newest first, by whom and when", () => {
    expect(
      linesRead([
        {
          id: "4",
          kind: "edited",
          by: tom,
          at: at("2027-04-02"),
          before: { actualDate: "2027-03-02" },
          after: { actualDate: null },
        },
        {
          id: "3",
          kind: "edited",
          by: priya,
          at: at("2027-03-03"),
          before: { actualDate: null },
          after: { actualDate: "2027-03-02" },
        },
        {
          id: "2",
          kind: "edited",
          by: priya,
          at: at("2027-01-05"),
          before: { expectedDate: "2027-03-10", children: 1 },
          after: { expectedDate: "2027-03-17", children: 2 },
        },
        {
          id: "1",
          kind: "added",
          by: priya,
          at: at("2026-12-15"),
          before: null,
          after: {
            kind: "birth",
            children: 1,
            expectedDate: "2027-03-10",
            actualDate: null,
          },
        },
      ]),
    ).toEqual([
      {
        id: "4",
        words:
          "Date of birth taken away (it was 2 Mar 2027) by Tom Hughes, 2 Apr 2027, 10:00",
      },
      {
        id: "3",
        words: "Date of birth put in as 2 Mar 2027 by Priya, 3 Mar 2027, 10:00",
      },
      {
        id: "2",
        words:
          "Due date changed from 10 Mar 2027 to 17 Mar 2027, and children from 1 to 2 by Priya, 5 Jan 2027, 10:00",
      },
      {
        id: "1",
        words: "Added as Birth, due 10 Mar 2027, by Priya, 15 Dec 2026, 10:00",
      },
    ]);
  });

  it("names a Placement's dates as a Placement's", () => {
    expect(
      linesRead([
        {
          id: "2",
          kind: "edited",
          by: tom,
          at: at("2027-03-20"),
          before: { kind: "birth", actualDate: null },
          after: { kind: "placement", actualDate: "2027-03-19" },
        },
        {
          id: "1",
          kind: "added",
          by: tom,
          at: at("2026-12-15"),
          before: null,
          after: {
            kind: "birth",
            children: 2,
            expectedDate: "2027-03-10",
            actualDate: null,
          },
        },
      ]).map(({ words }) => words),
    ).toEqual([
      "Changed to a Placement, and placement date put in as 19 Mar 2027 by Tom Hughes, 20 Mar 2027, 10:00",
      "Added as Birth of twins, due 10 Mar 2027, by Tom Hughes, 15 Dec 2026, 10:00",
    ]);
  });
});
