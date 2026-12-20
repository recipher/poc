import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { seededLegalEntities } from "../../db/seeded-legal-entities.ts";
import { seededPayGroups } from "../../db/seeded-pay-groups.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";

// A Payroll manager, or an Account Owner, sees their Accounts' Legal
// Entities, their Pay groups and their Schedules, read-only, and nothing
// else (ADR 0062): every list is filtered by the Accounts FGA says they may
// view the Legal Entities of, and every page checks its Account.

const db = await testDb<DB>();
const data = createEntitiesData(
  db,
  { id: "auth0|paula", name: "Paula", email: "paula@example.com" },
  memoryPublisher(),
);

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** A Payroll manager of Acme Construction, as the model gives them. */
const payrollManager: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

/** A User past the gate who may view no Account's Legal Entities. */
const nobody: Grants = { "app:entities": ["can_view"] };

const legalEntityNamed = (legalName: string) => {
  const found = seededLegalEntities.find(
    (legalEntity) => legalEntity.legalName === legalName,
  );
  if (!found) throw new Error(`No seeded Legal Entity ${legalName}`);
  return found;
};
const payGroupOf = (legalName: string) => {
  const { id } = legalEntityNamed(legalName);
  const found = seededPayGroups.find(
    (payGroup) => payGroup.legalEntityId === id,
  );
  if (!found) throw new Error(`No seeded Pay group of ${legalName}`);
  return found;
};

const acmeLtd = legalEntityNamed("Acme Construction Ltd");
const brightsideInc = legalEntityNamed("Brightside Homes, Inc.");
const recipherLtd = legalEntityNamed("Recipher Ltd");

const acmeNames = [
  "Acme Construction Ireland Ltd",
  "Acme Construction Ltd",
  "Acme Construction (Scotland) Ltd",
];

/**
 * The legal names the list column labelled `heading` shows: Legal Entities'
 * or Schedules'.
 */
async function namesIn(heading: "Legal Entities" | "Schedules") {
  const column = await screen.findByRole("region", { name: heading });
  const list = await within(column).findByRole("list", {
    name: "Legal Entities",
  });
  const rows = [...list.children] as HTMLElement[];
  return rows.map((row) =>
    heading === "Schedules"
      ? row.getAttribute("aria-label")
      : row.querySelector("[data-legal-name]")!.textContent,
  );
}

/** The Not permitted page. */
const notPermitted = () =>
  screen.findByRole("heading", { name: "Not permitted" });

describe("a Payroll manager", () => {
  it("lists only their Accounts' Legal Entities, no Internal one", async () => {
    renderAt("/entities", data, { grants: payrollManager });

    expect(await namesIn("Legal Entities")).toEqual(acmeNames);
  });

  it("goes to All from Belongs to Internal, or another Account", async () => {
    for (const belongsTo of ["internal", brightside]) {
      renderAt(`/entities?belongs-to=${belongsTo}`, data, {
        grants: payrollManager,
      });

      expect(await namesIn("Legal Entities")).toEqual(acmeNames);
      expect(location()).toBe("/entities");
    }
  });

  it("lists only their Accounts' Legal Entities among the Schedules", async () => {
    renderAt("/schedules", data, { grants: payrollManager });

    expect(await namesIn("Schedules")).toEqual(acmeNames);
  });

  it("sees their Account's Legal Entity, its Payroll provider and Operations team by name only, and no History", async () => {
    renderAt(`/entities/${acmeLtd.id}`, data, { grants: payrollManager });

    const heading = await screen.findByRole("heading", {
      name: "Acme Construction Ltd",
      level: 2,
    });
    const page = heading.closest("article")!;
    expect(
      await within(page).findByRole("list", { name: "Pay groups" }),
    ).toBeVisible();
    expect(within(page).getByText("Northgate Payroll Services")).toBeVisible();
    expect(
      within(page).queryByRole("link", { name: /Northgate Payroll Services/ }),
    ).not.toBeInTheDocument();
    expect(within(page).getByText("UK Payroll Team")).toBeVisible();
    expect(
      within(page).queryByRole("link", { name: "UK Payroll Team" }),
    ).not.toBeInTheDocument();
    expect(
      within(page).queryByRole("link", { name: "Changes" }),
    ).not.toBeInTheDocument();
    // Its Milestone sets are Administrators' alone.
    expect(
      within(page).queryByRole("link", { name: /^Default$/ }),
    ).not.toBeInTheDocument();
  });

  it("sees their Account's Pay group's Schedules, its Milestone set by name only, and no Generations or Changes", async () => {
    const payGroup = payGroupOf("Acme Construction Ltd");
    renderAt(`/schedules/${payGroup.id}`, data, { grants: payrollManager });

    await screen.findByRole("heading", {
      name: `Acme Construction Ltd ${payGroup.name}`,
      level: 2,
    });
    // Its Payroll provider and Operations team are named, not linked: their
    // pages are an Administrator's alone.
    expect(screen.getByText("Northgate Payroll Services")).toBeVisible();
    expect(screen.getByText("UK Payroll Team")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Northgate Payroll Services" }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("navigation", { name: "Pay group" }),
    ).toBeVisible();
    const tabs = within(
      screen.getByRole("navigation", { name: "Pay group" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Schedules"]);
    expect(
      screen.queryByRole("link", { name: /, version \d+$/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/, version \d+$/)).toBeVisible();
  });

  it.each([
    ["another Account's Legal Entity", `/entities/${brightsideInc.id}`],
    ["an Internal Legal Entity", `/entities/${recipherLtd.id}`],
    [
      "another Account's Pay group",
      `/schedules/${payGroupOf("Brightside Homes, Inc.").id}`,
    ],
    ["an Internal Pay group", `/schedules/${payGroupOf("Recipher Ltd").id}`],
    [
      "their Account's Pay group's Generations",
      `/schedules/${payGroupOf("Acme Construction Ltd").id}/generations`,
    ],
    [
      "their Account's Pay group's Changes",
      `/schedules/${payGroupOf("Acme Construction Ltd").id}/changes`,
    ],
  ])("is Not permitted %s, by its address", async (_, url) => {
    renderAt(url, data, { grants: payrollManager });

    expect(await notPermitted()).toBeInTheDocument();
  });
});

describe("a User who may view no Account's Legal Entities", () => {
  it("lists none", async () => {
    renderAt("/entities", data, { grants: nobody });

    expect(await screen.findByText("No legal entities.")).toBeVisible();
  });
});

describe("an Administrator", () => {
  it("lists every Legal Entity, Internal ones included", async () => {
    renderAt("/entities", data);

    expect(await namesIn("Legal Entities")).toEqual(
      expect.arrayContaining([...acmeNames, "Brightside Homes, Inc."]),
    );
  });

  it("lists the Internal Legal Entities", async () => {
    renderAt("/entities?belongs-to=internal", data);

    expect(await namesIn("Legal Entities")).toEqual([
      "Recipher B.V.",
      "Recipher Ltd",
    ]);
  });
});
