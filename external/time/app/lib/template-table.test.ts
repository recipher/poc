// @vitest-environment node
import { describe, expect, it } from "vitest";

import { scrollKey } from "./scroll-key.ts";
import { tableSearchFor, tableSearchOf } from "./template-table.ts";

describe("the table of templates' address", () => {
  it("holds everything it shows, and nothing it doesn't know", () => {
    const search = "?q=ca&grade=workaround&policy=no&open=US%2CCA&without=";
    expect(tableSearchOf(search)).toEqual({
      query: "ca",
      grade: "workaround",
      policy: "no",
      open: ["US", "CA"],
      without: true,
    });
    expect(tableSearchOf(tableSearchFor(tableSearchOf(search)))).toEqual(
      tableSearchOf(search),
    );
    expect(tableSearchFor(tableSearchOf("?grade=good&policy=&other=1"))).toBe(
      "",
    );
  });
});

describe("the scroll position", () => {
  it("is the table's own, however it's come back to, and else each visit's", () => {
    expect(scrollKey({ pathname: "/policies/templates", key: "a" })).toBe(
      scrollKey({ pathname: "/policies/templates", key: "b" }),
    );
    expect(scrollKey({ pathname: "/policies/templates/JP", key: "a" })).toBe(
      "a",
    );
  });
});
