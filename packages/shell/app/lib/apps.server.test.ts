import { describe, expect, it } from "vitest";

import { unmigratedHrefs } from "./apps.server";

describe("unmigratedHrefs", () => {
  it("resolves an Unmigrated Application's address from its link's url", () => {
    expect(
      unmigratedHrefs({
        payroll: () => ({ url: "https://payroll.example/home" }),
      }),
    ).toEqual({ payroll: "https://payroll.example/home" });
  });

  it("resolves none for one whose link has no url on this stage", () => {
    expect(
      unmigratedHrefs({
        payroll: () => ({ url: undefined }),
        pensions: () => ({ url: "" }),
        expenses: () => ({}),
      }),
    ).toEqual({});
  });
});
