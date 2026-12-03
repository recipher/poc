import { describe, expect, it } from "vitest";

import { platformOrigin } from "./platform.server";

describe("platformOrigin", () => {
  it("reduces PLATFORM_URL to its origin", () => {
    expect(
      platformOrigin({ PLATFORM_URL: "https://platform.example/some/path" }),
    ).toBe("https://platform.example");
  });

  it("is undefined without PLATFORM_URL", () => {
    expect(platformOrigin({})).toBeUndefined();
    expect(platformOrigin({ PLATFORM_URL: "" })).toBeUndefined();
  });
});
