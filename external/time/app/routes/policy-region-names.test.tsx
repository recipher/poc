import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { policyPages } from "../test/policy-page";
import { setUpDay } from "../test/set-up-day.ts";

// What the Policies pages call a Region, by its Country's own word (ADR
// 0121), and a Policy's own column on a narrow screen.

const { policies, open, addedPolicy } = await policyPages();
const california = "/policies/US/regions/US-CA";

afterEach(() => vi.restoreAllMocks());

describe("a Region, by its Country's word for one", () => {
  it("is marked in the list, which an Account's Policy isn't", async () => {
    await addedPolicy("US", null, "US-CA");
    await addedPolicy("US", seededAccount("Acme Construction"));
    open("/policies");

    const list = within(
      await screen.findByRole("navigation", { name: "Policies list" }),
    );
    expect(
      list.getByRole("link", { name: /^California, State, / }),
    ).toHaveTextContent(/^CaliforniaState/);
    expect(
      list.getByRole("link", { name: /^Acme Construction, \d/ }),
    ).toHaveTextContent(/^Acme Construction\d/);
    expect(list.getByRole("searchbox")).toHaveAttribute(
      "placeholder",
      "Country, state, province or Account",
    );
  });

  it("is its field in the Policy's Changes", async () => {
    open(`${california}?view=changes`);
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    );
    expect(changes.getByText("State")).toBeInTheDocument();
    expect(changes.queryByText("Region")).toBeNull();
  });

  it("is what its template says", async () => {
    open(`${california}?view=template`);
    expect(
      await screen.findByText(/as the state’s law adds nothing/),
    ).toBeInTheDocument();
  });
});

describe("a Policy's own column", () => {
  it("is scrolled to where the grid is wider than the screen", async () => {
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(700);
    open(california);
    const table = await screen.findByRole("table", {
      name: "California Policy",
    });
    // Scrolled in an effect, which may run just after the table is there.
    await waitFor(() => expect(table.parentElement!.scrollLeft).toBe(700));
  });
});

describe("the Workers under a Policy", () => {
  it("have their Entitlements each with its Unit, days too", async () => {
    const { id } = await policies.defaultPolicy();
    const type = await policies.addType({
      name: "Unit leave",
      family: "leave",
    });
    if (!type.ok) throw new Error("The Type was refused");
    await policies.setPolicyType(
      id,
      type.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 3,
          proRate: false,
          wholeFirstYear: true,
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    open("/policies/default");
    const list = await screen.findByRole("list", {
      name: "Workers under this Policy",
    });
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent(
      "Unit leave 3 days",
    );
  });
});
