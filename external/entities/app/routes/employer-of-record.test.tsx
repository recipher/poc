import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { screen, waitFor, within } from "@testing-library/react";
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

// An Account's Owner and Payroll managers open an Internal Legal Entity
// paying one of their EOR workers as their Employer of record (ADR 0064):
// its overview and its Workers tab, of their own Workers only, while
// Entities' Copy of Workers holds one there, not Archived.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const { addLegalEntity, addPayGroup, addWorker, changeWorker } = workerFixtures(
  db,
  owner,
);

/** A Payroll manager of Acme Construction, as the model gives them. */
const payrollManager: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

describe("an Employer of record's Workers tab, for a Payroll manager", () => {
  it("lists only their Account's Workers, under the Workers tab alone", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", {
      payGroupId: monthly,
      accountId: brightside,
    });
    await addWorker("Hedy Lamarr", { payGroupId: monthly, accountId: null });
    renderAt(`/entities/${id}/workers`, data, { grants: payrollManager });

    expect(await rows()).toEqual([
      ["Ada Lovelace", "Monthly · Acme Construction"],
    ]);
    const tabs = within(
      screen.getByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Workers"]);
  });

  it("filters by only the Pay groups their Workers are in", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", {
      payGroupId: weekly,
      accountId: brightside,
    });
    renderAt(`/entities/${id}/workers`, data, { grants: payrollManager });
    await rows();

    const options = await openPayGroupFilter();
    expect(options.map((option) => option.textContent)).toEqual([
      "All",
      "Monthly",
    ]);
  });
});

describe("an Employer of record's page, for a Payroll manager", () => {
  it("shows its overview: legal name, Country and registration number", async () => {
    const id = await addLegalEntity();
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, { grants: payrollManager });

    expect(
      await screen.findByRole("heading", { name: `Payroll ${id} Ltd` }),
    ).toBeVisible();
    const article = screen.getByRole("article");
    expect(
      within(article)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Country", "Registration number"]);
    expect(within(article).queryByRole("button")).toBeNull();
  });

  it("opens at its Workers tab, keeping the list's search", async () => {
    const id = await addLegalEntity();
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}?q=payroll`, data, { grants: payrollManager });

    await waitFor(() =>
      expect(location()).toBe(`/entities/${id}/workers?q=payroll`),
    );
    expect(await rows()).toEqual([
      ["Ada Lovelace", "Monthly · Acme Construction"],
    ]);
  });
});

describe("an Employer of record's other pages, for a Payroll manager", () => {
  it.each(["holidays", "changes", "edit", "pay-groups/new"])(
    "is Not permitted %s by its address",
    async (page) => {
      const id = await addLegalEntity();
      await addWorker("Ada Lovelace", {
        payGroupId: await addPayGroup(id, "Monthly"),
      });
      renderAt(`/entities/${id}/${page}`, data, { grants: payrollManager });

      expect(
        await screen.findByRole("heading", { name: "Not permitted" }),
      ).toBeInTheDocument();
    },
  );

  it("is Not permitted a Pay group's Edit by its address", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    renderAt(`/entities/${id}/pay-groups/${monthly}/edit`, data, {
      grants: payrollManager,
    });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
  });
});

describe("an Internal Legal Entity paying none of a User's Workers", () => {
  it.each([
    ["another Account's Worker", brightside],
    ["an Unallocated Worker", null],
  ])(
    "is Not permitted to a Payroll manager when it pays only %s",
    async (_, accountId) => {
      const id = await addLegalEntity();
      await addWorker("Grace Hopper", {
        payGroupId: await addPayGroup(id, "Monthly"),
        accountId,
      });
      renderAt(`/entities/${id}/workers`, data, { grants: payrollManager });

      expect(
        await screen.findByRole("heading", { name: "Not permitted" }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ["Archived", { archived: true }],
    ["moved to another Account", { accountId: brightside }],
    ["Unallocated", { accountId: null }],
    ["moved to another Legal Entity's Pay group", "elsewhere"],
  ] as const)(
    "is Not permitted once their last Worker there is %s",
    async (_, change) => {
      const id = await addLegalEntity();
      const ada = await addWorker("Ada Lovelace", {
        payGroupId: await addPayGroup(id, "Monthly"),
      });
      await changeWorker(
        ada,
        change === "elsewhere"
          ? { payGroupId: await addPayGroup(await addLegalEntity(), "Other") }
          : change,
      );
      renderAt(`/entities/${id}/workers`, data, { grants: payrollManager });

      expect(
        await screen.findByRole("heading", { name: "Not permitted" }),
      ).toBeInTheDocument();
    },
  );

  it("is Not permitted to a Workforce manager of an Account it pays", async () => {
    const id = await addLegalEntity();
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, {
      grants: {
        "app:entities": ["can_view"],
        [`account:${acme}`]: ["can_view", "can_add_worker", "can_view_workers"],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
  });
});

/** The Legal Entities list's entries, each as its lines' text, once it shows. */
async function listed() {
  const list = await screen.findByRole("list", { name: "Legal Entities" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) =>
      [...item.querySelectorAll("span span")].map((line) => line.textContent),
    );
}

describe("the Legal Entities list, for a Payroll manager", () => {
  it("lists an Internal Legal Entity paying one of their Workers, labelled Employer of record", async () => {
    const id = await addLegalEntity();
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities?q=${id}`, data, { grants: payrollManager });

    expect(await listed()).toEqual([
      [`Payroll ${id} Ltd`, "Employer of record"],
    ]);
  });

  it("leaves it out once their last Worker there is Archived", async () => {
    const id = await addLegalEntity();
    const ada = await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    await changeWorker(ada, { archived: true });
    renderAt(`/entities?q=${id}`, data, { grants: payrollManager });

    expect(
      await screen.findByText(`No legal entities match`, { exact: false }),
    ).toBeVisible();
  });

  it("leaves out one paying only another Account's Workers", async () => {
    const id = await addLegalEntity();
    await addWorker("Grace Hopper", {
      payGroupId: await addPayGroup(id, "Monthly"),
      accountId: brightside,
    });
    renderAt(`/entities?q=${id}`, data, { grants: payrollManager });

    expect(
      await screen.findByText(`No legal entities match`, { exact: false }),
    ).toBeVisible();
  });
});

describe("an Employer of record, for an Administrator", () => {
  it("is listed as Internal, with every Worker and tab", async () => {
    const id = await addLegalEntity();
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers?q=${id}`, data);

    expect(await listed()).toEqual([[`Payroll ${id} Ltd`, "Internal"]]);
    const tabs = within(
      await screen.findByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
      "Changes",
    ]);
  });
});

describe("an Employer of record, for an Account's Owner", () => {
  it("links their Workers' names to Worker", async () => {
    const id = await addLegalEntity();
    const ada = await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/entities/${id}/workers`, data, {
      grants: {
        "app:entities": ["can_view"],
        [`account:${acme}`]: [
          "can_view",
          "can_add_worker",
          "can_view_workers",
          "can_view_legal_entities",
        ],
      },
      shellOrigin: "https://shell.example",
    });

    expect(await rows()).toEqual([
      ["Ada Lovelace", "Monthly · Acme Construction"],
    ]);
    expect(screen.getByRole("link", { name: /^Ada Lovelace/ })).toHaveAttribute(
      "href",
      `https://shell.example/worker/workers/${ada}`,
    );
  });
});

describe("the Legal Entities list filtered to an Account", () => {
  it.each([
    ["a Payroll manager", { grants: payrollManager }],
    ["an Administrator", undefined],
  ])(
    "has its Employer of record too, but not another Account's, for %s",
    async (_, as) => {
      const paying = await addLegalEntity();
      await addWorker("Ada Lovelace", {
        payGroupId: await addPayGroup(paying, "Monthly"),
      });
      const elsewhere = await addLegalEntity();
      await addWorker("Grace Hopper", {
        payGroupId: await addPayGroup(elsewhere, "Monthly"),
        accountId: brightside,
      });
      renderAt(`/entities?belongs-to=${acme}&size=100`, data, as);

      const list = await screen.findByRole("list", { name: "Legal Entities" });
      const names = [...list.querySelectorAll("[data-legal-name]")].map(
        (name) => name.textContent,
      );
      expect(names).toContain("Acme Construction Ltd");
      expect(names).toContain(`Payroll ${paying} Ltd`);
      expect(names).not.toContain(`Payroll ${elsewhere} Ltd`);
    },
  );

  it("finds nothing by an Account that isn't the User's, whoever else their Employer of record pays", async () => {
    const shared = await addLegalEntity();
    const payGroupId = await addPayGroup(shared, "Monthly");
    await addWorker("Ada Lovelace", { payGroupId });
    await addWorker("Grace Hopper", { payGroupId, accountId: brightside });

    const found = await data.searchLegalEntities("", {
      belongsTo: brightside,
      employersOfRecord: true,
      viewable: [acme],
    });
    expect(found.legalEntities).toEqual([]);
  });
});
