import { newId } from "@poc/db";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { adoptable } from "../lib/country-templates/adopting";
import { templateAt } from "../lib/country-templates/index";
import { policyPages } from "../test/policy-page";

// Slovenia's second version asks for Yearly additions (ADR 0124) where its
// first asked for an Adjustment each Leave year, and gives the same amounts.

const { policies, open } = await policyPages();

describe("a Policy whose newer template changes only its notes", () => {
  it("stays as it was, and shows what the notes ask for now", async () => {
    const at = { country: "SI", region: null, accountId: null } as const;
    const { setup } = adoptable(
      templateAt("SI", 1)!,
      await policies.listTypes(),
      newId,
    );
    const adopted = await policies.addPolicyWith(at, setup, "2026-12-30");
    if (!adopted.ok) throw new Error("Slovenia was refused");
    open("/policies/SI");

    const changed = within(
      await screen.findByRole("region", {
        name: "Slovenia’s template has a newer version",
      }),
    );
    expect(
      changed.getByRole("list", { name: "What to do for each Worker" }),
    ).toHaveTextContent(
      /New: Has children under 15: .* with a Yearly addition.*No longer: Has children under 15: .* with an Adjustment/,
    );
    expect(changed.queryByRole("table")).toBeNull();
    expect(await policies.policyAt(at)).toEqual(adopted.value);
  });
});
