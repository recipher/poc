// @vitest-environment node
import { describe, expect, it } from "vitest";

import { searchQuery } from "./management-client.server.ts";

describe("a User search's query", () => {
  it("matches a name or email containing what was typed", () => {
    expect(searchQuery(" bob ")).toBe("name:*bob* OR email:*bob*");
  });

  it("matches a name or email starting with fewer than three characters", () => {
    expect(searchQuery("bo")).toBe("name:bo* OR email:bo*");
  });

  it("escapes Lucene's special characters", () => {
    expect(searchQuery("a+b@x.com")).toBe(
      "name:*a\\+b@x.com* OR email:*a\\+b@x.com*",
    );
  });

  it("is undefined for an empty search", () => {
    expect(searchQuery("  ")).toBeUndefined();
  });
});
