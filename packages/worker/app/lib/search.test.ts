import { describe, expect, it } from "vitest";

import { searchFor, tabPageOf, tabSearchFor } from "./search";

const everyWorker = {
  query: "",
  archived: false,
  misassigned: false,
  eor: false,
  page: 1,
  size: 10,
};
const searched = {
  query: "visser co",
  archived: true,
  misassigned: true,
  eor: true,
  page: 2,
  size: 5,
};

describe("the list's search", () => {
  it("writes each part only when it isn't the default", () => {
    expect(searchFor(everyWorker)).toBe("");
    expect(searchFor(searched)).toBe(
      "?q=visser+co&archived&misassigned&eor&page=2&size=5",
    );
  });
});

describe("the Changes tab's search", () => {
  it("is the list's search alone on page 1", () => {
    expect(tabSearchFor(everyWorker, "changes-page", 1)).toBe("");
    expect(tabSearchFor(searched, "changes-page", 1)).toBe(
      "?q=visser+co&archived&misassigned&eor&page=2&size=5",
    );
  });

  it("adds changes-page after the list's search on a later page", () => {
    expect(tabSearchFor(everyWorker, "changes-page", 2)).toBe(
      "?changes-page=2",
    );
    expect(tabSearchFor(searched, "changes-page", 3)).toBe(
      "?q=visser+co&archived&misassigned&eor&page=2&size=5&changes-page=3",
    );
  });

  it("reads back the page it writes", () => {
    expect(
      tabPageOf(tabSearchFor(searched, "changes-page", 3), "changes-page"),
    ).toBe(3);
  });
});
