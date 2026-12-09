import { describe, expect, it } from "vitest";

import {
  displayName,
  pageOf,
  searchFor,
  sizeOf,
  type UserDetails,
  listHref,
  userHref,
} from "./users";

describe("searchFor", () => {
  it("is empty for everyone's first page", () => {
    expect(searchFor({ q: "", page: 1, size: 10 })).toBe("");
  });

  it("carries a search, and a page past the first", () => {
    expect(searchFor({ q: "ada lovelace", page: 3, size: 10 })).toBe(
      "?q=ada+lovelace&page=3",
    );
  });

  it("leaves out the first page of a search", () => {
    expect(searchFor({ q: "okafor", page: 1, size: 10 })).toBe("?q=okafor");
  });

  it("leaves out the search when there's none", () => {
    expect(searchFor({ q: "", page: 2, size: 10 })).toBe("?page=2");
  });
});

describe("searchFor's filter", () => {
  it("carries Administrators first, and leaves out All", () => {
    expect(
      searchFor({ administrators: true, q: "ada", page: 2, size: 10 }),
    ).toBe("?administrators=1&q=ada&page=2");
    expect(
      searchFor({ administrators: false, q: "ada", page: 1, size: 10 }),
    ).toBe("?q=ada");
  });
});

describe("searchFor's size", () => {
  it("carries a size other than 10, last", () => {
    expect(searchFor({ q: "ada", page: 2, size: 25 })).toBe(
      "?q=ada&page=2&size=25",
    );
  });

  it("carries a size on everyone's first page", () => {
    expect(searchFor({ q: "", page: 1, size: 50 })).toBe("?size=50");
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

describe("sizeOf", () => {
  it("reads how many Users a page holds", () => {
    expect(sizeOf("25")).toBe(25);
  });

  it("is at most 100, Auth0's most to a page", () => {
    expect(sizeOf("500")).toBe(100);
  });

  it.each([null, "", "0", "-5", "2.5", "ten"])("is 10 for %j", (value) => {
    expect(sizeOf(value)).toBe(10);
  });
});

describe("listHref", () => {
  it("is the root for everyone's first page", () => {
    expect(listHref("")).toBe("/");
  });

  it("keeps the list's search and page", () => {
    expect(listHref("?q=okafor&page=2")).toBe("/?q=okafor&page=2");
  });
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

describe("displayName", () => {
  const ada = { id: "auth0|a", name: "Ada", email: "ada@example.com" };
  const named = (fields: Pick<UserDetails, "id" | "name" | "email">) =>
    displayName(fields as UserDetails);

  it("is the name", () => {
    expect(named(ada)).toBe("Ada");
  });

  it("is the email without a name", () => {
    expect(named({ ...ada, name: "" })).toBe("ada@example.com");
  });

  it("is the id without either", () => {
    expect(named({ ...ada, name: "", email: "" })).toBe("auth0|a");
  });
});
