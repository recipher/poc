import { describe, expect, it } from "vitest";

import { keepListSearch, tabPageOf, tabSearchFor } from "./search";

const everyAccount = { query: "", archived: false, page: 1, size: 10 };
const searched = { query: "acme co", archived: true, page: 2, size: 5 };

describe("the Workers tab's search", () => {
  it("is the list's search alone on page 1", () => {
    expect(tabSearchFor(everyAccount, "workers-page", 1)).toBe("");
    expect(tabSearchFor(searched, "workers-page", 1)).toBe(
      "?q=acme+co&archived&page=2&size=5",
    );
  });

  it("adds workers-page after the list's search on a later page", () => {
    expect(tabSearchFor(everyAccount, "workers-page", 2)).toBe(
      "?workers-page=2",
    );
    expect(tabSearchFor(searched, "workers-page", 3)).toBe(
      "?q=acme+co&archived&page=2&size=5&workers-page=3",
    );
  });

  it("reads back the page it writes", () => {
    expect(
      tabPageOf(tabSearchFor(searched, "workers-page", 3), "workers-page"),
    ).toBe(3);
  });
});

describe("the Changes tab's search", () => {
  it("is the list's search alone on page 1", () => {
    expect(tabSearchFor(everyAccount, "changes-page", 1)).toBe("");
    expect(tabSearchFor(searched, "changes-page", 1)).toBe(
      "?q=acme+co&archived&page=2&size=5",
    );
  });

  it("adds changes-page after the list's search on a later page", () => {
    expect(tabSearchFor(everyAccount, "changes-page", 2)).toBe(
      "?changes-page=2",
    );
    expect(tabSearchFor(searched, "changes-page", 3)).toBe(
      "?q=acme+co&archived&page=2&size=5&changes-page=3",
    );
  });

  it("reads back the page it writes", () => {
    expect(
      tabPageOf(tabSearchFor(searched, "changes-page", 3), "changes-page"),
    ).toBe(3);
  });

  it("is dropped from the list's search every other link keeps", () => {
    expect(keepListSearch("?q=acme&changes-page=3")).toBe("?q=acme");
  });
});
