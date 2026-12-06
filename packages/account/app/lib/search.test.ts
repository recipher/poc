import { describe, expect, it } from "vitest";

import {
  changesPageOf,
  changesSearchFor,
  keepListSearch,
  workersPageOf,
  workersSearchFor,
} from "./search";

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

describe("the Changes tab's search", () => {
  it("is the list's search alone on page 1", () => {
    expect(changesSearchFor(everyAccount, 1)).toBe("");
    expect(changesSearchFor(searched, 1)).toBe(
      "?q=acme+co&archived&page=2&size=5",
    );
  });

  it("adds changes-page after the list's search on a later page", () => {
    expect(changesSearchFor(everyAccount, 2)).toBe("?changes-page=2");
    expect(changesSearchFor(searched, 3)).toBe(
      "?q=acme+co&archived&page=2&size=5&changes-page=3",
    );
  });

  it("reads back the page it writes", () => {
    expect(changesPageOf(changesSearchFor(searched, 3))).toBe(3);
  });

  it("is dropped from the list's search every other link keeps", () => {
    expect(keepListSearch("?q=acme&changes-page=3")).toBe("?q=acme");
  });
});
