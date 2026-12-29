import { newId } from "@poc/db";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { adoptable } from "../lib/country-templates/adopting";
import { templateFor } from "../lib/country-templates/index";
import { perYear, policyPages } from "../test/policy-page";
import { setUpDay } from "../test/set-up-day.ts";

// A Country Policy compared with its Country's template (ADR 0120). The
// cases run in order: Chile's Policy is there before its template's Types are.

const { policies, open, addedPolicy } = await policyPages();
const today = "2026-12-28";
const view = "?view=template";

/** The comparison's table, once it shows. */
const differences = async (name: string) =>
  within(
    await screen.findByRole("table", {
      name: `How ${name} differs from its template`,
    }),
  );

describe("comparing a Country Policy with its Country's template", () => {
  it("is offered on a Country Policy whose Country has one, and on no other", async () => {
    await addedPolicy("CL", seededAccount("Acme Construction"));
    await addedPolicy("RW");
    const region = await policies.addPolicy({
      country: "CL",
      region: "CL-RM",
      accountId: null,
    });
    if (!region.ok) throw new Error("CL-RM was refused");

    open("/policies/CL");
    fireEvent.click(await screen.findByRole("link", { name: "Template" }));
    expect(
      await screen.findByRole("heading", { name: "Chile’s template" }),
    ).toBeInTheDocument();
  });

  it.each([
    "/policies/RW",
    "/policies/CL/regions/CL-RM",
    `/policies/CL/${seededAccount("Acme Construction")}`,
    "/policies/default",
  ])("isn't offered at %s, whose address for it shows the grid", async (at) => {
    open(at + view);
    expect(
      await screen.findByRole("table", { name: / Policy$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Template" })).toBeNull();
  });

  it("shows each Type different, added or left out, with both sides", async () => {
    const annual = await policies.addType({
      name: "annual leave",
      family: "leave",
    });
    const study = await policies.addType({
      name: "Study leave",
      family: "leave",
    });
    if (!annual.ok || !study.ok) throw new Error("A Type was refused");
    const { id } = (await policies.policyAt({
      country: "CL",
      region: null,
      accountId: null,
    }))!;
    await policies.setPolicyType(id, annual.value.id, perYear(20), setUpDay);
    await policies.setPolicyType(id, study.value.id, perYear(5), setUpDay);
    open(`/policies/CL${view}`);

    const table = await differences("Chile");
    const row = (name: string | RegExp) => table.getByRole("row", { name });
    expect(row(/^annual leave different/)).toBeInTheDocument();
    expect(row(/^Study leave added/)).toHaveTextContent("Not offered");
    expect(row(/^Marriage leave left out/)).toHaveTextContent("Not offered");
    expect(row(/^Leave year starts different/)).toHaveTextContent(
      /1 January.*Start date/,
    );
    expect(row("Allowance 20 days a year 15 days a year")).toBeInTheDocument();
    expect(row(/13 years · 16 days/)).toHaveTextContent("left out");
  });

  it("shows its sources with their dates and what to do for each Worker, with nothing to change", async () => {
    const before = await policies.policyAt({
      country: "CL",
      region: null,
      accountId: null,
    });
    open(`/policies/CL${view}`);

    await differences("Chile");
    const list = (name: string) => within(screen.getByRole("list", { name }));
    expect(list("Sources").getAllByRole("listitem")[0]).toHaveTextContent(
      /Código del Trabajo.*checked 28 Dec 2026/,
    );
    expect(
      list("What to do for each Worker").getByText(/other employers before/),
    ).toBeInTheDocument();
    const comparison = within(
      screen.getByRole("region", { name: "Chile’s template" }),
    );
    expect(comparison.queryByRole("button")).toBeNull();
    expect(comparison.queryByRole("textbox")).toBeNull();
    expect(
      await policies.policyAt({ country: "CL", region: null, accountId: null }),
    ).toEqual(before);
  });

  it("offers no Remove beside it, even for an empty Policy", async () => {
    await addedPolicy("NZ");
    open(`/policies/NZ${view}`);

    await differences("New Zealand");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("says nothing differs from one adopted as it is, leaving out an Archived Type", async () => {
    const { setup } = adoptable(
      templateFor("DK")!,
      await policies.listTypes(),
      newId,
    );
    const added = await policies.addPolicyWith(
      { country: "DK", region: null, accountId: null },
      setup,
      today,
    );
    if (!added.ok) throw new Error("Denmark was refused");
    open(`/policies/DK${view}`);
    expect(
      await screen.findByText("Nothing differs from Denmark’s template."),
    ).toBeInTheDocument();

    const paternity = (await policies.listTypes()).find(
      ({ name }) => name === "Paternity leave",
    )!;
    await policies.setTypeArchived(paternity.id, true, setUpDay);
    open(`/policies/DK${view}`);
    expect(
      await screen.findByText(
        /^Paternity leave is Archived, so it isn’t compared/,
      ),
    ).toBeInTheDocument();
  });
});
