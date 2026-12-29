// @vitest-environment node
import { describe, expect, it } from "vitest";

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
