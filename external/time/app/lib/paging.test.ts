import { describe, expect, it } from "vitest";

import { pageOfItems } from "./paging.ts";

describe("a page of a list held whole", () => {
  const items = ["a", "b", "c", "d", "e"];

  it("holds the page asked for, with how many there are in all how many pages and how many a page holds", () => {
    expect(pageOfItems(items, 2, 2)).toEqual({
      items: ["c", "d"],
      total: 5,
      page: 2,
      pages: 3,
      size: 2,
    });
  });

  it("is the last page for one past the end, and the first for one before it", () => {
    expect(pageOfItems(items, 9, 2)).toMatchObject({ items: ["e"], page: 3 });
    expect(pageOfItems(items, 0, 2)).toMatchObject({
      items: ["a", "b"],
      page: 1,
    });
  });

  it("is one empty page for nothing", () => {
    expect(pageOfItems([], 1, 2)).toEqual({
      items: [],
      total: 0,
      page: 1,
      pages: 1,
      size: 2,
    });
  });
});
