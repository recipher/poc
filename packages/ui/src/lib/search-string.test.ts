import { describe, expect, it } from "vitest";

import { searchOf } from "./search-string";

describe("a search string", () => {
  it("writes a value encoded and a flag bare, in order", () => {
    expect(
      searchOf(
        new URLSearchParams([
          ["q", "visser & co"],
          ["archived", ""],
        ]),
      ),
    ).toBe("?q=visser+%26+co&archived");
  });

  it("is empty for no params", () => {
    expect(searchOf(new URLSearchParams())).toBe("");
  });
});
