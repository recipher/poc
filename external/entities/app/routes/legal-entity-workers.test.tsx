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
      await screen.findByRole("navigation", { name: "Legal Entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[2]).toHaveAttribute(
      "href",
      `/entities/${id}/workers?q=payroll`,
    );
    expect(tabs[2]).toHaveAttribute("aria-current", "page");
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

    expect(await screen.findByText("No Workers yet")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Workers" })).toBeNull();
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
      ["Ada Lovelace", "Monthly · Acme Construction"],
      ["Grace Hopper", "Monthly · Brightside Homes"],
      ["Hedy Lamarr", "Monthly · Unallocated"],
    ]);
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
      "Weekly (Archived)",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Weekly (Archived)" }));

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
      await screen.findByRole("list", { name: "Workers" }),
    ).getByRole("link", { name: /^Ada Lovelace/ });
    expect(link).toHaveAttribute(
      "href",
      `https://shell.example/worker/workers/${ada}`,
    );
    expect(link).toHaveAttribute("target", "_top");
  });
});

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
  const accountOwner: Grants = {
    "app:entities": ["can_view"],
    [`account:${acme}`]: [
      "can_view",
      "can_add_worker",
      "can_view_workers",
      "can_view_legal_entities",
      "can_view_paid_workers",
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
      await screen.findByRole("navigation", { name: "Legal Entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
    ]);
    expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
    expect(
      within(screen.getByRole("list", { name: "Workers" })).getByRole("link", {
        name: /^Ada Lovelace/,
      }),
    ).toHaveAttribute("href", `https://shell.example/worker/workers/${ada}`);
  });

  it("lists only their Account's Workers, and only their Pay groups", () =>
    expectOnlyTheirWorkers(accountOwner));
});

describe("/entities/:id/workers, for a Payroll manager", () => {
  const payrollManager: Grants = {
    "app:entities": ["can_view"],
    [`account:${acme}`]: [
      "can_view",
      "can_view_legal_entities",
      "can_view_paid_workers",
    ],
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
      await screen.findByRole("navigation", { name: "Legal Entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
    ]);
    expect(await rows()).toEqual([["Ada Lovelace", "Monthly"]]);
    expect(
      within(screen.getByRole("list", { name: "Workers" })).queryByRole("link"),
    ).toBeNull();
  });

  it("lists only their Account's Workers, and only their Pay groups", () =>
    expectOnlyTheirWorkers(payrollManager));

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
