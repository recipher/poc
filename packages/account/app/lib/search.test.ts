import { describe, expect, it } from "vitest";

import { workersPageOf, workersSearchFor } from "./search";

const everyAccount = { query: "", archived: false, page: 1, size: 10 };
const searched = { query: "acme co", archived: true, page: 2, size: 5 };

describe("the Workers tab's search", () => {
  it("is the list's search alone on page 1", () => {
    expect(workersSearchFor(everyAccount, 1)).toBe("");
    expect(workersSearchFor(searched, 1)).toBe(
      "?q=acme+co&archived&page=2&size=5",
    );
  });

  it("adds workers-page after the list's search on a later page", () => {
    expect(workersSearchFor(everyAccount, 2)).toBe("?workers-page=2");
    expect(workersSearchFor(searched, 3)).toBe(
      "?q=acme+co&archived&page=2&size=5&workers-page=3",
    );
  });

  it("reads back the page it writes", () => {
    expect(workersPageOf(workersSearchFor(searched, 3))).toBe(3);
  });
});
