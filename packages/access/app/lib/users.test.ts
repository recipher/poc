import { describe, expect, it } from "vitest";

import { pageOf, userHref, usersHref } from "./users";

describe("usersHref", () => {
  it("is plain /users for everyone's first page", () => {
    expect(usersHref({ q: "", page: 1 })).toBe("/users");
  });

  it("carries a search, and a page past the first", () => {
    expect(usersHref({ q: "ada lovelace", page: 3 })).toBe(
      "/users?q=ada+lovelace&page=3",
    );
  });

  it("leaves out the first page of a search", () => {
    expect(usersHref({ q: "okafor", page: 1 })).toBe("/users?q=okafor");
  });

  it("leaves out the search when there's none", () => {
    expect(usersHref({ q: "", page: 2 })).toBe("/users?page=2");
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
    expect(userHref("auth0|abc")).toBe("/users/auth0%7Cabc");
  });
});
