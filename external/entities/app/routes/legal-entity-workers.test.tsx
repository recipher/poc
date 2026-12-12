import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Grants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import {
  acme,
  brightside,
  openPayGroupFilter,
  rows,
  workerFixtures,
} from "../test/workers";

// A Legal Entity's Workers tab (ADR 0064): who it pays, from Entities'
// Copy of Workers, filtered by Pay group, for whoever may view the Legal
// Entity (ADR 0062). A name links to the Worker App only for a User it
// lets in.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const { addLegalEntity, addPayGroup, addWorker } = workerFixtures(db, owner);

describe("/entities/:id/workers, for an Administrator", () => {
  it("is a tab after Pay groups, keeping the list's search", async () => {
    const id = await addLegalEntity();
    renderAt(`/entities/${id}/workers?q=payroll`, data);

    const tabs = within(
      await screen.findByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Workers",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[1]).toHaveAttribute(
      "href",
      `/entities/${id}/workers?q=payroll`,
    );
    expect(tabs[1]).toHaveAttribute("aria-current", "page");
  });

  it("lists every Worker not Archived in one of its Pay groups, by name, with their Pay group", async () => {
    const id = await addLegalEntity(acme);
    const monthly = await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly");
    const elsewhere = await addPayGroup(await addLegalEntity(acme), "Other");
    await addWorker("Grace Hopper", { payGroupId: weekly });
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Archived Annie", { payGroupId: monthly, archived: true });
    await addWorker("Elsewhere Ed", { payGroupId: elsewhere });
    await addWorker("Nowhere Nell", { payGroupId: null });
    renderAt(`/entities/${id}/workers`, data);

    expect(await rows()).toEqual([
      ["Ada Lovelace", "Monthly"],
      ["Grace Hopper", "Weekly"],
    ]);
  });

  it("says when it pays nobody, offering only All", async () => {
    const id = await addLegalEntity(acme);
    await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}/workers`, data);

    expect(await screen.findByText("No workers.")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Workers" })).toBeNull();
    const options = await openPayGroupFilter();
    expect(options.map((option) => option.textContent)).toEqual(["All"]);
  });

  it("shows each one's Account, or Unallocated, on an Internal Legal Entity", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", {
      payGroupId: monthly,
      accountId: brightside,
    });
    await addWorker("Hedy Lamarr", { payGroupId: monthly, accountId: null });
    renderAt(`/entities/${id}/workers`, data);

    expect(await rows()).toEqual([
      ["Ada Lovelace", "Monthly", "Acme Construction"],
      ["Grace Hopper", "Monthly", "Brightside Homes"],
      ["Hedy Lamarr", "Monthly", "Unallocated"],
    ]);
    expect(
      within(screen.getByRole("table", { name: "Workers" }))
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Name", "Pay group", "Account"]);
  });

  it("lists a Misassigned Worker, of another Account, with no warning", async () => {
    const id = await addLegalEntity(acme);
    const monthly = await addPayGroup(id, "Monthly");
    await addWorker("Grace Hopper", {
      payGroupId: monthly,
      accountId: brightside,
    });
    renderAt(`/entities/${id}/workers`, data);

    expect(await rows()).toEqual([["Grace Hopper", "Monthly"]]);
    expect(screen.getByRole("main")).not.toHaveTextContent(/misassigned/i);
  });

  it("filters by All and each Pay group with Workers, Archived ones marked, keeping the list's search", async () => {
    const id = await addLegalEntity(acme);
    const monthly = await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly", true);
    await addPayGroup(id, "Empty");
    const fortnightly = await addPayGroup(id, "Fortnightly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", { payGroupId: weekly });
    await addWorker("Archived Annie", {
      payGroupId: fortnightly,
      archived: true,
    });
    renderAt(`/entities/${id}/workers?q=payroll`, data);
    await rows();

    const options = await openPayGroupFilter();
    expect(options.map((option) => option.textContent)).toEqual([
      "All",
      "Monthly",
      "Weekly (archived)",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Weekly (archived)" }));

    await waitFor(() =>
      expect(location()).toBe(
        `/entities/${id}/workers?q=payroll&pay-group=${weekly}`,
      ),
    );
    expect(await rows()).toEqual([["Grace Hopper", "Weekly"]]);
  });

  it("opens filtered to the Pay group its address gives", async () => {
    const id = await addLegalEntity(acme);
    const monthly = await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", { payGroupId: weekly });
    renderAt(`/entities/${id}/workers?pay-group=${monthly}`, data);

    expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
    expect(
      screen.getByRole("combobox", { name: "Pay group" }),
    ).toHaveTextContent("Monthly");
  });

  it("lists them All for a Pay group its address gives that has no Workers", async () => {
    const id = await addLegalEntity(acme);
    const monthly = await addPayGroup(id, "Monthly");
    const empty = await addPayGroup(id, "Empty");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    renderAt(`/entities/${id}/workers?pay-group=${empty}`, data);

    expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
    expect(
      screen.getByRole("combobox", { name: "Pay group" }),
    ).toHaveTextContent("All");
  });

  it("links each name to the Worker's page in Worker, through the Shell", async () => {
    const id = await addLegalEntity(acme);
    const monthly = await addPayGroup(id, "Monthly");
    const ada = await addWorker("Ada Lovelace", { payGroupId: monthly });
    renderAt(`/entities/${id}/workers`, data, {
      shellOrigin: "https://shell.example",
    });

    const link = within(
      await screen.findByRole("table", { name: "Workers" }),
    ).getByRole("link", { name: "Ada Lovelace" });
    expect(link).toHaveAttribute(
      "href",
      `https://shell.example/worker/workers/${ada}`,
    );
    expect(link).toHaveAttribute("target", "_top");
  });
});

/**
 * Expects a User with `grants` on Acme Construction to see, on its Legal
 * Entity's Workers tab, only Acme's Workers: not a Misassigned Worker of
 * another Account, nor an Unallocated one, and the filter only Acme's
 * Workers' Pay groups.
 */
async function expectOnlyTheirWorkers(grants: Grants) {
  const id = await addLegalEntity(acme);
  await addWorker("Ada Lovelace", {
    payGroupId: await addPayGroup(id, "Monthly"),
  });
  await addWorker("Grace Hopper", {
    payGroupId: await addPayGroup(id, "Weekly"),
    accountId: brightside,
  });
  await addWorker("Hedy Lamarr", {
    payGroupId: await addPayGroup(id, "Hourly"),
    accountId: null,
  });
  renderAt(`/entities/${id}/workers`, data, { grants });

  expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
  const options = await openPayGroupFilter();
  expect(options.map((option) => option.textContent)).toEqual([
    "All",
    "Monthly",
  ]);
}

describe("/entities/:id/workers, for an Account's Owner", () => {
  /** Acme Construction's Owner, as the model gives them. */
  const accountOwner: Grants = {
    "app:entities": ["can_view"],
    [`account:${acme}`]: [
      "can_view",
      "can_add_worker",
      "can_view_workers",
      "can_view_legal_entities",
    ],
  };

  it("shows the tab on their Account's Legal Entity, each name linked", async () => {
    const id = await addLegalEntity(acme);
    const ada = await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, {
      grants: accountOwner,
      shellOrigin: "https://shell.example",
    });

    const tabs = within(
      await screen.findByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Workers",
      "Holidays",
    ]);
    expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
    expect(
      within(screen.getByRole("table", { name: "Workers" })).getByRole("link", {
        name: "Ada Lovelace",
      }),
    ).toHaveAttribute("href", `https://shell.example/worker/workers/${ada}`);
  });

  it("lists only their Account's Workers, and only their Pay groups", () =>
    expectOnlyTheirWorkers(accountOwner));
});

describe("/entities/:id/workers, for a Payroll manager", () => {
  /** A Payroll manager of Acme Construction, as the model gives them. */
  const payrollManager: Grants = {
    "app:entities": ["can_view"],
    [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
  };

  it("shows the tab on their Account's Legal Entity, each name plain text", async () => {
    const id = await addLegalEntity(acme);
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, {
      grants: payrollManager,
      shellOrigin: "https://shell.example",
    });

    const tabs = within(
      await screen.findByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Workers",
      "Holidays",
    ]);
    expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
    expect(
      within(screen.getByRole("table", { name: "Workers" })).queryByRole(
        "link",
      ),
    ).toBeNull();
  });

  it("lists only their Account's Workers, and only their Pay groups", () =>
    expectOnlyTheirWorkers(payrollManager));

  // An Internal one's, as their Employer of record: employer-of-record.test.tsx.
  it("is Not permitted the tab of another Account's Legal Entity", async () => {
    const id = await addLegalEntity(brightside);
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, { grants: payrollManager });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
  });
});

describe("/entities/:id/workers, for a Workforce manager", () => {
  /**
   * A Workforce manager of Acme Construction, as the model gives them,
   * who may view its Workers but none of its Legal Entities.
   */
  const workforceManager: Grants = {
    "app:entities": ["can_view"],
    [`account:${acme}`]: ["can_view", "can_add_worker", "can_view_workers"],
  };

  it("is Not permitted the tab of their Account's Legal Entity", async () => {
    const id = await addLegalEntity(acme);
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, { grants: workforceManager });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
  });
});
