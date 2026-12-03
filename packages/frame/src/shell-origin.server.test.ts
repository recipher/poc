import { describe, expect, it } from "vitest";

import { shellOrigin } from "./shell-origin.server";

describe("shellOrigin", () => {
  it("reduces SHELL_URL to its origin", () => {
    expect(shellOrigin({ SHELL_URL: "https://shell.example/some/path" })).toBe(
      "https://shell.example",
    );
  });

  it("is undefined without SHELL_URL", () => {
    expect(shellOrigin({})).toBeUndefined();
    expect(shellOrigin({ SHELL_URL: "" })).toBeUndefined();
  });
});
