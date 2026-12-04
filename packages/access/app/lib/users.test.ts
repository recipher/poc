import { describe, expect, it } from "vitest";

import { pageOf, searchFor, userHref } from "./users";

describe("searchFor", () => {
  it("is empty for everyone's first page", () => {
    expect(searchFor({ q: "", page: 1 })).toBe("");
  });

  it("carries a search, and a page past the first", () => {
    expect(searchFor({ q: "ada lovelace", page: 3 })).toBe(
      "?q=ada+lovelace&page=3",
    );
  });

  it("leaves out the first page of a search", () => {
    expect(searchFor({ q: "okafor", page: 1 })).toBe("?q=okafor");
  });

  it("leaves out the search when there's none", () => {
    expect(searchFor({ q: "", page: 2 })).toBe("?page=2");
  });
});

describe("pageOf", () => {
  it("reads a one-based page number", () => {
    expect(pageOf("4")).toBe(4);
  });

  it.each([null, "", "0", "-2", "1.5", "two"])(
    "is the first page for %j",
    (value) => {
      expect(pageOf(value)).toBe(1);
    },
  );
});

describe("userHref", () => {
  it("encodes the id, | included", () => {
    expect(userHref("auth0|abc", "")).toBe("/users/auth0%7Cabc");
  });

  it("keeps the list's search and page", () => {
    expect(userHref("bob", "?q=okafor&page=2")).toBe(
      "/users/bob?q=okafor&page=2",
    );
  });
});
