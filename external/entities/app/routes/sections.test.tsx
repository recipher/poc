import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import { addSchedulablePayGroup } from "../test/schedules";

// Entities' App header (ADR 0096): "Legal Entities", its Sections and the
// current Section's action, by role.

// The tests add and Archive Legal Entities, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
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

/** Acme Construction Ltd's seeded Monthly, an Account's Pay group. */
const acmeMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";

/** Acme Construction's Owner, who isn't an Administrator. */
const accountOwner: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: [
    "can_view",
    "can_add_worker",
    "can_view_workers",
    "can_view_legal_entities",
  ],
};

/** Every Section's own address. */
const sectionPages = [
  "/entities",
  "/providers",
  "/milestones",
  "/schedules",
  "/settings",
  "/teams",
];

/** The App header, once its heading shows. */
async function appHeader() {
  return (
    await screen.findByRole("heading", { level: 1, name: "Legal Entities" })
  ).closest("header")!;
}

/** The App header's Generate schedules, once the header shows. */
async function generateSchedules() {
  return within(await appHeader()).getByRole("link", {
    name: "Generate schedules",
  });
}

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
      "Operations Teams",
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
    ["/teams?q=acme", "Add operations team", "/teams/new?q=acme"],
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

  it("offers no action on /settings", async () => {
    renderAt("/settings", data);

    const header = await appHeader();
    expect(
      within(header).queryByRole("link", { name: /^(Add|Generate)/ }),
    ).toBeNull();
    expect(within(header).queryByRole("button")).toBeNull();
  });

  it.each(["/entities", "/schedules"])(
    "offers a Payroll manager no action on %s",
    async (path) => {
      renderAt(path, data, { grants: payrollManager });

      await screen.findByRole("navigation", { name: "Sections" });
      expect(screen.queryByRole("link", { name: /^Add/ })).toBeNull();
      expect(
        screen.queryByRole("link", { name: "Generate schedules" }),
      ).toBeNull();
    },
  );

  it.each([
    ["/entities", "Legal Entities"],
    ["/providers", "Payroll Providers"],
    ["/milestones", "Milestone Sets"],
    ["/schedules", "Schedules"],
    ["/teams", "Operations Teams"],
  ])("still labels %s's column %s", async (path, name) => {
    renderAt(path, data);

    expect(await screen.findByRole("region", { name })).toBeVisible();
  });
});

describe("the Schedules Section's Generate schedules", () => {
  it("is offered on the Schedules list, choosing no Pay group, keeping the search", async () => {
    renderAt("/schedules?q=acme", data);

    expect(await generateSchedules()).toHaveAttribute(
      "href",
      "/schedules/generate?q=acme",
    );
  });

  it.each(["", "/generations", "/changes"])(
    "carries the Pay group from its page's tab %s, keeping the search",
    async (tab) => {
      renderAt(`/schedules/${acmeMonthly}${tab}?q=acme`, data);

      await screen.findByRole("navigation", { name: "Pay group" });
      expect(await generateSchedules()).toHaveAttribute(
        "href",
        `/schedules/generate?payGroup=${acmeMonthly}&q=acme`,
      );
    },
  );

  it("opens the form on the Pay group whose page it's clicked on", async () => {
    renderAt(`/schedules/${acmeMonthly}?q=acme`, data);

    await screen.findByRole("navigation", { name: "Pay group" });
    fireEvent.click(await generateSchedules());

    expect(
      await screen.findByRole("heading", { name: "Generate schedules" }),
    ).toBeVisible();
    expect(location()).toBe(
      `/schedules/generate?payGroup=${acmeMonthly}&q=acme`,
    );
  });

  it("stays while the form is open, choosing no Pay group, keeping the search", async () => {
    renderAt(`/schedules/generate?payGroup=${acmeMonthly}&q=acme`, data);

    await screen.findByRole("heading", { name: "Generate schedules" });
    expect(await generateSchedules()).toHaveAttribute(
      "href",
      "/schedules/generate?q=acme",
    );
  });

  it.each([
    [
      "an Archived Pay group's",
      async (_: string, payGroupId: string) => {
        await owner
          .updateTable("payGroups")
          .set({ archived: true })
          .where("id", "=", payGroupId)
          .execute();
      },
    ],
    [
      "an Archived Legal Entity's Pay group's",
      async (legalEntityId: string) => {
        await data.archiveLegalEntity(legalEntityId);
      },
    ],
  ])("chooses no Pay group from %s page", async (_, archive) => {
    const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
      owner,
      data,
      "PL",
    );
    await archive(legalEntityId, payGroupId);
    renderAt(`/schedules/${payGroupId}?q=acme`, data);

    await screen.findByText(/live schedules stay readable/);
    expect(await generateSchedules()).toHaveAttribute(
      "href",
      "/schedules/generate?q=acme",
    );
  });

  it.each([
    ["a Payroll manager", payrollManager],
    ["an Account's Owner", accountOwner],
  ])("isn't offered to %s, on a Pay group's page", async (_, grants) => {
    renderAt(`/schedules/${acmeMonthly}`, data, { grants });

    await screen.findByRole("navigation", { name: "Pay group" });
    expect(
      within(await appHeader()).queryByRole("link", {
        name: "Generate schedules",
      }),
    ).toBeNull();
  });
});
