import { describe, expect, it } from "vitest";

import { changesPageOf, changesSearchFor, searchFor } from "./search";

const everyWorker = { query: "", archived: false, page: 1, size: 10 };
const searched = { query: "visser co", archived: true, page: 2, size: 5 };

describe("the list's search", () => {
  it("writes each part only when it isn't the default", () => {
    expect(searchFor(everyWorker)).toBe("");
    expect(searchFor(searched)).toBe("?q=visser+co&archived&page=2&size=5");
  });
});

describe("the Changes tab's search", () => {
  it("is the list's search alone on page 1", () => {
    expect(changesSearchFor(everyWorker, 1)).toBe("");
    expect(changesSearchFor(searched, 1)).toBe(
      "?q=visser+co&archived&page=2&size=5",
    );
  });

  it("adds changes-page after the list's search on a later page", () => {
    expect(changesSearchFor(everyWorker, 2)).toBe("?changes-page=2");
    expect(changesSearchFor(searched, 3)).toBe(
      "?q=visser+co&archived&page=2&size=5&changes-page=3",
    );
  });

  it("reads back the page it writes", () => {
    expect(changesPageOf(changesSearchFor(searched, 3))).toBe(3);
  });
});
