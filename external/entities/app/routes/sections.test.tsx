import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import { addSchedulablePayGroup } from "../test/schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

const payrollManager: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: [
    "can_view",
    "can_view_legal_entities",
    "can_view_paid_workers",
  ],
};

const acmeMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";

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

const sectionPages = [
  "/entities",
  "/providers",
  "/milestones",
  "/schedules",
  "/teams",
];

async function appHeader() {
  return (
    await screen.findByRole("heading", { level: 1, name: "Legal Entities" })
  ).closest("header")!;
}

async function generateSchedules() {
  return within(await appHeader()).getByRole("link", {
    name: "Generate Schedules",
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

  it("marks another Section at once, keeping the old page until it loads", async () => {
    renderAt("/entities", {
      ...data,
      searchSchedules: () => new Promise<never>(() => {}),
    });
    const link = within(await appHeader()).getByRole("link", {
      name: "Schedules",
    });

    fireEvent.click(link);

    await waitFor(() => expect(link).toHaveAttribute("aria-current", "page"));
    expect(
      screen.getByRole("region", { name: "Legal Entities" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Add Legal Entity" }),
    ).toBeVisible();
    expect(await screen.findByText("Loading Schedules…")).toBeInTheDocument();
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
    ["/entities?q=acme", "Add Legal Entity", "/entities/new?q=acme"],
    ["/providers?q=acme", "Add Payroll provider", "/providers/new?q=acme"],
    ["/milestones?q=acme", "Add Milestone set", "/milestones/new?q=acme"],
    ["/teams?q=acme", "Add Operations team", "/teams/new?q=acme"],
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
      await screen.findByRole("link", { name: "Add Legal Entity" }),
    ).toBeVisible();
  });

  it.each(["/entities", "/schedules"])(
    "offers a Payroll manager no action on %s",
    async (path) => {
      renderAt(path, data, { grants: payrollManager });

      await screen.findByRole("navigation", { name: "Sections" });
      expect(screen.queryByRole("link", { name: /^Add/ })).toBeNull();
      expect(
        screen.queryByRole("link", { name: "Generate Schedules" }),
      ).toBeNull();
    },
  );

  it.each([
    ["/entities", "Legal Entities"],
    ["/providers", "Payroll providers"],
    ["/milestones", "Milestone sets"],
    ["/schedules", "Schedules"],
    ["/teams", "Operations teams"],
  ])("labels %s's column %s", async (path, name) => {
    renderAt(path, data);

    expect(await screen.findByRole("region", { name })).toBeVisible();
  });
});

describe("the Schedules Section's Generate Schedules", () => {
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
      await screen.findByRole("heading", { name: "Generate Schedules" }),
    ).toBeVisible();
    expect(location()).toBe(
      `/schedules/generate?payGroup=${acmeMonthly}&q=acme`,
    );
  });

  it("stays while the form is open, choosing no Pay group, keeping the search", async () => {
    renderAt(`/schedules/generate?payGroup=${acmeMonthly}&q=acme`, data);

    await screen.findByRole("heading", { name: "Generate Schedules" });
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

    await screen.findByText(/Live Schedules stay readable/);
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
        name: "Generate Schedules",
      }),
    ).toBeNull();
  });
});
