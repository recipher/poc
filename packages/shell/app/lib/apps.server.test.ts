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

  it.each([{ url: undefined }, { url: "" }, {}])(
    "resolves none for one whose link has no url on this stage (%j)",
    (link) => {
      expect(unmigratedHrefs({ payroll: () => link })).toEqual({});
    },
  );

  // The `@ts-expect-error` lines are the test: `npm run typecheck` fails if
  // either compiles.
  it("takes a link for each Unmigrated Application, by its slug", () => {
    expect(
      unmigratedHrefs({
        payroll: () => ({ url: "https://payroll.example/home" }),
        // @ts-expect-error: no Unmigrated Application is "pensions".
        pensions: () => ({ url: "https://pensions.example/" }),
      }),
    ).toEqual({ payroll: "https://payroll.example/home" });
    // @ts-expect-error: Payroll's link is missing.
    const missing: Parameters<typeof unmigratedHrefs>[0] = {};
    expect(missing).toEqual({});
  });
});
