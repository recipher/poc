import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";

// Entities' App header (ADR 0096): "Legal Entities", its Sections and the
// current Section's action, by role.

const db = await testDb<DB>();
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

/** Acme Construction, an Account. */
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

/** A Payroll manager of Acme Construction, who isn't an Administrator. */
const payrollManager: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

/** Every Section's own address. */
const sectionPages = [
  "/entities",
  "/providers",
  "/milestones",
  "/schedules",
  "/settings",
];

describe("the App header", () => {
  it.each(sectionPages)(
    "heads %s with one h1, Legal Entities",
    async (path) => {
      renderAt(path, data);

      expect(
        await screen.findByRole("heading", {
          level: 1,
          name: "Legal Entities",
        }),
      ).toBeVisible();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    },
  );

  /** The Sections nav's links, by name, once it shows. */
  async function sections() {
    const nav = await screen.findByRole("navigation", { name: "Sections" });
    return within(nav).getAllByRole("link");
  }

  it("shows an Administrator every Section, marking the current one", async () => {
    renderAt("/milestones", data);

    const links = await sections();
    expect(links.map((link) => link.textContent)).toEqual([
      "Legal Entities",
      "Payroll Providers",
      "Milestones",
      "Schedules",
      "Settings",
    ]);
    expect(
      links
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent),
    ).toEqual(["Milestones"]);
  });

  it("shows a Payroll manager only Legal Entities and Schedules, marking the current one", async () => {
    renderAt("/schedules", data, { grants: payrollManager });

    const links = await sections();
    expect(links.map((link) => link.textContent)).toEqual([
      "Legal Entities",
      "Schedules",
    ]);
    expect(
      within(screen.getByRole("navigation", { name: "Sections" })).getByRole(
        "link",
        { name: "Schedules" },
      ),
    ).toHaveAttribute("aria-current", "page");
  });

  it("keeps the current Section's search on its link, and none on the others'", async () => {
    renderAt("/providers?q=recipher", data);

    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(
      within(nav).getByRole("link", { name: "Payroll Providers" }),
    ).toHaveAttribute("href", "/providers?q=recipher");
    expect(
      within(nav).getByRole("link", { name: "Legal Entities" }),
    ).toHaveAttribute("href", "/entities");
  });

  it.each([
    ["/entities?q=acme", "Add legal entity", "/entities/new?q=acme"],
    ["/providers?q=acme", "Add payroll provider", "/providers/new?q=acme"],
    ["/milestones?q=acme", "Add milestone set", "/milestones/new?q=acme"],
  ])(
    "offers an Administrator on %s its Section's action, %s, keeping the search",
    async (path, label, href) => {
      renderAt(path, data);

      const header = (
        await screen.findByRole("heading", { level: 1, name: "Legal Entities" })
      ).closest("header")!;
      expect(within(header).getByRole("link", { name: label })).toHaveAttribute(
        "href",
        href,
      );
    },
  );

  it("keeps the action while its form is open", async () => {
    renderAt("/entities/new", data);

    expect(
      await screen.findByRole("link", { name: "Add legal entity" }),
    ).toBeVisible();
  });

  it.each(["/schedules", "/settings"])(
    "offers no action on %s",
    async (path) => {
      renderAt(path, data);

      const header = (
        await screen.findByRole("heading", { level: 1, name: "Legal Entities" })
      ).closest("header")!;
      expect(within(header).queryByRole("link", { name: /^Add/ })).toBeNull();
      expect(within(header).queryByRole("button")).toBeNull();
    },
  );

  it.each(["/entities", "/schedules"])(
    "offers a Payroll manager no action on %s",
    async (path) => {
      renderAt(path, data, { grants: payrollManager });

      await screen.findByRole("navigation", { name: "Sections" });
      expect(screen.queryByRole("link", { name: /^Add/ })).toBeNull();
    },
  );

  it.each([
    ["/entities", "Legal Entities"],
    ["/providers", "Payroll Providers"],
    ["/milestones", "Milestone Sets"],
    ["/schedules", "Schedules"],
  ])("still labels %s's column %s", async (path, name) => {
    renderAt(path, data);

    expect(await screen.findByRole("region", { name })).toBeVisible();
  });
});
