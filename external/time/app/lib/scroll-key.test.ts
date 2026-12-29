// @vitest-environment node
import { describe, expect, it } from "vitest";

import { scrollKey } from "./scroll-key.ts";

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
