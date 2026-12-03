import { describe, expect, it } from "vitest";

import { frameAncestors } from "./csp";

describe("frameAncestors", () => {
  it("lists the sources allowed to frame the page", () => {
    expect(frameAncestors(["'self'", "https://a.example"])).toBe(
      "frame-ancestors 'self' https://a.example",
    );
  });
});
