import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";

// The tests add Payroll providers and Legal Entities, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const recipherPayrollNl = "01KJ4M8Z2B3W5Q6R7T8V9PP002";
const lohnwerk = "01KJ4M8Z2B3W5Q6R7T8V9PP005";
/** Recipher B.V., which Recipher Payroll NL runs. */
const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";

/** Adds an External Payroll provider in FR, by System, giving its id. */
async function addProvider(name: string) {
  const id = newId();
  await owner
    .insertInto("payrollProviders")
    .values({
      id,
      name,
      kind: "external",
      country: "FR",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Adds an Internal Legal Entity run by `payrollProviderId`, by System. */
async function addLegalEntity(
  legalName: string,
  payrollProviderId: string,
  archived = false,
) {
  const id = newId();
  await owner
    .insertInto("legalEntities")
    .values({
      id,
      legalName,
      country: "FR",
      registrationNumber: null,
      accountId: null,
      payrollProviderId,
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** The Used by tab's Legal Entities, once they show, without their Pay groups. */
async function legalEntities() {
  const page = await screen.findByRole("article");
  const list = await within(page).findByRole("list", {
    name: "Legal entities",
  });
  return [...list.children].map(
    (item) => item.querySelector("[data-legal-entity]") as HTMLElement,
  );
}

/** The Pay groups listed under the Legal Entity `legalName`, by their text. */
function payGroupsOf(legalName: string) {
  const list = screen.queryByRole("list", {
    name: `${legalName}’s pay groups`,
  });
  return list
    ? within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    : [];
}

/** Adds a Monthly Pay group to the Legal Entity, naming `payrollProviderId` if given. */
async function addPayGroup(
  legalEntityId: string,
  name: string,
  { payrollProviderId = null as string | null, archived = false } = {},
) {
  const id = newId();
  await owner
    .insertInto("payGroups")
    .values({
      id,
      legalEntityId,
      name,
      frequency: "monthly",
      periodStart: null,
      ruleKind: "last-day",
      payrollProviderId,
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

describe("/providers/:id, its Used by tab", () => {
  it("lists the open Legal Entities it runs, by legal name, each linking to its page", async () => {
    const provider = await addProvider("Paie Utile");
    const zeta = await addLegalEntity("Zeta SAS", provider);
    await addLegalEntity("Alpha SAS", provider);
    await addLegalEntity("Archivée SAS", provider, true);
    renderAt(`/providers/${provider}?q=paie`, data);

    const rows = await legalEntities();
    expect(rows.map((row) => row.textContent)).toEqual([
      "Alpha SAS",
      "Zeta SAS",
    ]);
    const link = within(rows[1]!).getByRole("link", { name: "Zeta SAS" });
    // Each section keeps only its own query.
    expect(link).toHaveAttribute("href", `/entities/${zeta}`);
    fireEvent.click(link);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Zeta SAS" }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${zeta}`);
  });

  it("lists Archived ones too, badged, with Show archived", async () => {
    const provider = await addProvider("Paie Archivée");
    await addLegalEntity("Ouverte SAS", provider);
    await addLegalEntity("Fermée SAS", provider, true);
    renderAt(`/providers/${provider}?archived`, data);

    const rows = await legalEntities();
    expect(rows.map((row) => row.textContent)).toEqual([
      "Fermée SASArchived",
      "Ouverte SAS",
    ]);
  });

  it("lists a seeded one's seeded Legal Entities", async () => {
    renderAt(`/providers/${recipherPayrollNl}`, data);

    const rows = await legalEntities();
    expect(rows.map((row) => row.textContent)).toEqual(["Recipher B.V."]);
    expect(payGroupsOf("Recipher B.V.")).toEqual(["Monthly"]);
    expect(
      within(rows[0]!).getByRole("link", { name: "Recipher B.V." }),
    ).toHaveAttribute("href", `/entities/${recipherBv}`);
  });

  it("says when nothing uses it, in a note", async () => {
    renderAt(`/providers/${lohnwerk}`, data);

    const page = await screen.findByRole("article");
    expect(await within(page).findByRole("note")).toHaveTextContent(
      "No legal entity or pay group uses this payroll provider yet.",
    );
    expect(within(page).queryByRole("list", { name: "Legal entities" })).toBe(
      null,
    );
  });

  it("says nothing uses it when only Archived ones do, with Show archived off", async () => {
    const provider = await addProvider("Paie Oubliée");
    await addLegalEntity("Oubliée SAS", provider, true);
    renderAt(`/providers/${provider}`, data);

    const page = await screen.findByRole("article");
    expect(
      await within(page).findByText(
        "No legal entity or pay group uses this payroll provider yet.",
      ),
    ).toBeVisible();
  });
});

describe("/providers/:id, its Used by tab's Pay groups", () => {
  it("lists under each Legal Entity its open Pay groups it runs, following or naming it, each linking to its row", async () => {
    const provider = await addProvider("Paie Groupes");
    const other = await addProvider("Paie Autre");
    const legalEntity = await addLegalEntity("Groupes SAS", provider);
    const monthly = await addPayGroup(legalEntity, "Monthly");
    await addPayGroup(legalEntity, "Hourly", { payrollProviderId: provider });
    await addPayGroup(legalEntity, "Elsewhere", { payrollProviderId: other });
    await addPayGroup(legalEntity, "Closed", { archived: true });
    renderAt(`/providers/${provider}`, data);

    await legalEntities();
    expect(payGroupsOf("Groupes SAS")).toEqual(["Hourly", "Monthly"]);
    const link = within(
      screen.getByRole("list", { name: "Groupes SAS’s pay groups" }),
    ).getByRole("link", { name: "Monthly" });
    expect(link).toHaveAttribute(
      "href",
      `/entities/${legalEntity}#pay-group-${monthly}`,
    );
    expect(screen.queryByRole("list", { name: "Overrides" })).toBeNull();
  });

  it("lists a Pay group that names it while its Legal Entity's is another under its Legal Entity, badged Override", async () => {
    const provider = await addProvider("Paie Exception");
    const legalEntity = await addLegalEntity("Exception SAS", lohnwerk);
    const weekly = await addPayGroup(legalEntity, "Weekly", {
      payrollProviderId: provider,
    });
    await addPayGroup(legalEntity, "Monthly");
    renderAt(`/providers/${provider}`, data);

    const rows = await legalEntities();
    expect(rows.map((row) => row.textContent)).toEqual(["Exception SAS"]);
    expect(payGroupsOf("Exception SAS")).toEqual(["WeeklyOverride"]);
    expect(
      within(
        screen.getByRole("list", { name: "Exception SAS’s pay groups" }),
      ).getByRole("link", { name: "Weekly" }),
    ).toHaveAttribute("href", `/entities/${legalEntity}#pay-group-${weekly}`);
    expect(screen.queryByText("Overrides")).toBeNull();
  });

  it("lists Archived Pay groups and Legal Entities too, badged, with Show archived", async () => {
    const provider = await addProvider("Paie Tout");
    const legalEntity = await addLegalEntity("Tout SAS", provider);
    await addPayGroup(legalEntity, "Open");
    await addPayGroup(legalEntity, "Closed", { archived: true });
    const archived = await addLegalEntity(
      "Fermée Override SAS",
      lohnwerk,
      true,
    );
    await addPayGroup(archived, "Weekly", { payrollProviderId: provider });
    renderAt(`/providers/${provider}?archived`, data);

    const rows = await legalEntities();
    expect(rows.map((row) => row.textContent)).toEqual([
      "Fermée Override SASArchived",
      "Tout SAS",
    ]);
    expect(payGroupsOf("Tout SAS")).toEqual(["Open", "ClosedArchived"]);
    expect(payGroupsOf("Fermée Override SAS")).toEqual(["WeeklyOverride"]);
  });

  it("leaves off an override whose Legal Entity is Archived, with Show archived off", async () => {
    const provider = await addProvider("Paie Cachée");
    const archived = await addLegalEntity("Cachée SAS", lohnwerk, true);
    await addPayGroup(archived, "Weekly", { payrollProviderId: provider });
    renderAt(`/providers/${provider}`, data);

    const page = await screen.findByRole("article");
    expect(
      await within(page).findByText(
        "No legal entity or pay group uses this payroll provider yet.",
      ),
    ).toBeVisible();
  });

  it("lists a seeded override under a seeded one", async () => {
    renderAt("/providers/01KJ4M8Z2B3W5Q6R7T8V9PP001", data);

    await legalEntities();
    expect(payGroupsOf("Acme Construction Ltd")).toEqual([
      "Fortnightly site staffOverride",
    ]);
  });
});
