import { testDb } from "@poc/db/testing";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Insertable } from "kysely";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB, WorkerCopies } from "../../db/types.ts";
import { createTimeData } from "../data/workers.server";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);

const acme = seededAccount("Acme Construction");
const brightside = seededAccount("Brightside Homes");
const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;

/** A Worker on Brightside, in Brightside's seeded Pay group. */
const paid = {
  id: "01KZ0000000000000000000PD1",
  name: "Paloma Day",
  role: "Roofer",
  location: "Austin",
  status: "Active",
  email: "palomaday@example.com",
  country: "US",
  region: "US-TX",
  startDate: "2020-01-06",
  accountId: brightside,
  // Semi-monthly, Brightside Homes, Inc.
  payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG008",
  archived: false,
  version: 2,
} satisfies Insertable<WorkerCopies>;

/** A Worker on Brightside paid by Acme's Pay group: another Account's. */
const lent = {
  ...paid,
  id: "01KZ0000000000000000000LN1",
  name: "Lena Lent",
  // Fortnightly site staff, Acme Construction Ltd.
  payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
};
/** A Worker on Acme paid by an Internal Legal Entity, on no Account. */
const internal = {
  ...paid,
  id: "01KZ0000000000000000000IN1",
  name: "Ines Internal",
  accountId: acme,
  // Monthly salaried, Recipher Ltd.
  payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG001",
};

/** A Worker on Brightside, Archived. */
const archived = {
  ...paid,
  id: "01KZ0000000000000000000AR1",
  name: "Arlo Archer",
  status: "Inactive",
  archived: true,
};
/** A Worker FGA knows of, whom Time's Copy doesn't hold yet. */
const lagging = "01KZ0000000000000000000LG1";

beforeAll(async () => {
  await owner
    .insertInto("workerCopies")
    .values([paid, lent, internal, archived])
    .execute();
});

const shellOrigin = "https://shell.example";

/** What FGA grants a viewer of the Worker `id`, and `more`. */
const viewerOf = (id: string, more: Grants = {}): Grants => ({
  [`worker:${id}`]: ["can_view"],
  ...more,
});

/**
 * The Worker's header, once it shows: beside the list, or in the profile
 * split for a User who may view only them.
 */
const header = async () =>
  within(
    await waitFor(
      () =>
        screen.queryByRole("region", { name: "Selected worker" }) ??
        screen.getByRole("complementary", { name: "Worker" }),
    ),
  );
/** The value of the header's detail `label`. */
const detail = async (label: string) =>
  (await header()).getByText(label, { selector: "dt" }).nextElementSibling!;

describe("a Worker's header", () => {
  it("shows the name, role, status and Account, with Country and Region and Pay group as details", async () => {
    renderAt(`/workers/${paid.id}`, data);

    const shown = await header();
    expect(
      await shown.findByRole("heading", { level: 2, name: paid.name }),
    ).toBeVisible();
    expect(shown.getByText("Roofer")).toBeVisible();
    expect(shown.getByText("Active")).toBeVisible();
    expect(shown.getByText("Brightside Homes")).toBeVisible();
    expect(await detail("Country")).toHaveTextContent("Texas, United States");
    expect(
      (await detail("Country")).querySelector("[aria-hidden]"),
    ).not.toBeNull();
    expect(await detail("Pay group")).toHaveTextContent(
      "Semi-monthly, Brightside Homes, Inc.",
    );
    for (const missing of ["Email", "Location", "Started"]) {
      expect(shown.queryByText(missing, { selector: "dt" })).toBeNull();
    }
    expect(shown.queryByText(paid.email)).toBeNull();
  });
});

describe("the header's links", () => {
  /** The header's link named `name`, or null when it shows as text. */
  const link = async (name: string) => {
    const shown = await header();
    await shown.findByRole("heading", { name: /^(Paloma|Lena|Ines)/ });
    return shown.queryByRole("link", { name });
  };

  it("links the Account into Account where the User may view it", async () => {
    renderAt(`/workers/${paid.id}`, data, {
      grants: viewerOf(paid.id, { [`account:${brightside}`]: ["can_view"] }),
      shellOrigin,
    });

    expect(await link("Brightside Homes")).toHaveAttribute(
      "href",
      `${shellOrigin}/account/accounts/${brightside}`,
    );
  });

  it("shows the Account as text where the User may not view it", async () => {
    renderAt(`/workers/${paid.id}`, data, {
      grants: viewerOf(paid.id),
      shellOrigin,
    });

    expect(await link("Brightside Homes")).toBeNull();
    expect((await header()).getByText("Brightside Homes")).toBeVisible();
  });

  it("links the Pay group and its Legal Entity into Entities where the User may view the Legal Entity's Account's", async () => {
    renderAt(`/workers/${lent.id}`, data, {
      grants: viewerOf(lent.id, {
        [`account:${acme}`]: ["can_view_legal_entities"],
      }),
      shellOrigin,
    });

    expect(await link("Fortnightly site staff")).toHaveAttribute(
      "href",
      `${shellOrigin}/entities/schedules/${lent.payGroupId}`,
    );
    expect(await link("Acme Construction Ltd")).toHaveAttribute(
      "href",
      `${shellOrigin}/entities/entities/01KJNQKN5K5CZ3Z8HHS8STQ9GN`,
    );
  });

  it("shows the Pay group as text where the User may view only the Worker's own Account's Legal Entities", async () => {
    renderAt(`/workers/${lent.id}`, data, {
      grants: viewerOf(lent.id, {
        [`account:${brightside}`]: ["can_view", "can_view_legal_entities"],
      }),
      shellOrigin,
    });

    expect(await link("Fortnightly site staff")).toBeNull();
    expect(await link("Acme Construction Ltd")).toBeNull();
    expect(await detail("Pay group")).toHaveTextContent(
      "Fortnightly site staff, Acme Construction Ltd",
    );
  });

  it("shows an Internal Legal Entity's Pay group as text to anyone but an Administrator", async () => {
    renderAt(`/workers/${internal.id}`, data, {
      grants: viewerOf(internal.id, {
        [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
      }),
      shellOrigin,
    });

    expect(await link("Monthly salaried")).toBeNull();
    expect(await link("Recipher Ltd")).toBeNull();
  });

  it("links an Internal Legal Entity's Pay group for an Administrator", async () => {
    renderAt(`/workers/${internal.id}`, data, { shellOrigin });

    expect(await link("Monthly salaried")).toHaveAttribute(
      "href",
      `${shellOrigin}/entities/schedules/${internal.payGroupId}`,
    );
  });

  it("always links Open in Worker to the Worker in Worker", async () => {
    renderAt(`/workers/${paid.id}`, data, {
      grants: viewerOf(paid.id),
      shellOrigin,
    });

    expect(
      (await header()).getByRole("link", { name: "Open in Worker" }),
    ).toHaveAttribute("href", `${shellOrigin}/worker/workers/${paid.id}`);
  });

  it("disables every link in Isolation", async () => {
    renderAt(`/workers/${paid.id}`, data);

    for (const name of [
      "Brightside Homes",
      "Semi-monthly",
      "Brightside Homes, Inc.",
      "Open in Worker",
    ]) {
      const disabled = await link(name);
      expect(disabled).toHaveAttribute("aria-disabled", "true");
      expect(disabled).not.toHaveAttribute("href");
    }
  });

  it("asks FGA for them all in one BatchCheck", async () => {
    const asker = fakeAsker(administratorGrants());
    const checkEach = vi.spyOn(asker, "checkEach");
    const check = vi.spyOn(asker, "check");
    renderAt(`/workers/${paid.id}`, data, { asker, shellOrigin });

    await link("Brightside Homes");
    expect(checkEach).toHaveBeenCalledOnce();
    expect(check).not.toHaveBeenCalled();
  });
});

describe("Leave, Absence and Timesheets", () => {
  it("shows a greyed Leave · Absence · Timesheets strip that can't be followed, over an empty state", async () => {
    renderAt(`/workers/${paid.id}`, data);

    const strip = within(
      await screen.findByRole("navigation", { name: "Worker" }),
    );
    for (const label of ["Leave", "Absence", "Timesheets"]) {
      expect(strip.getByText(label)).toHaveAttribute("aria-disabled", "true");
    }
    expect(strip.queryAllByRole("link")).toHaveLength(0);
    expect(
      screen.getByText("Leave, absence and timesheets will show here."),
    ).toBeVisible();
  });

  it("shows under the header in the profile split too", async () => {
    renderAt(`/workers/${paid.id}`, data, { grants: viewerOf(paid.id) });

    expect(
      await screen.findByText("Leave, absence and timesheets will show here."),
    ).toBeVisible();
    expect(screen.getByRole("navigation", { name: "Worker" })).toBeVisible();
  });
});

describe("a Worker's page", () => {
  it("shows beside the list, keeping the list's search on the way back", async () => {
    renderAt(`/workers/${sanne.id}?q=s&size=5`, data);

    expect(
      await (
        await header()
      ).findByRole("heading", {
        level: 2,
        name: sanne.name,
      }),
    ).toBeVisible();
    expect(
      await screen.findByRole("region", { name: "Workers" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "All workers" }));

    await waitFor(() => expect(location()).toBe("/workers?q=s&size=5"));
  });

  it("opens for an Archived Worker, marked Archived", async () => {
    renderAt(`/workers/${archived.id}`, data);

    const shown = await header();
    expect(
      await shown.findByRole("heading", { level: 2, name: archived.name }),
    ).toBeVisible();
    expect(shown.getByText("Archived")).toBeVisible();
  });

  it("is Not found for a Worker the User may not view", async () => {
    renderAt(`/workers/${sanne.id}`, data, { grants: viewerOf(paid.id) });

    expect(
      await screen.findByRole("heading", { name: "Not found" }),
    ).toBeVisible();
  });

  it("is Not found for a Worker the Copy doesn't hold", async () => {
    renderAt(`/workers/${lagging}`, data);

    expect(
      await screen.findByRole("heading", { name: "Not found" }),
    ).toBeVisible();
  });

  it("falls to the error boundary when FGA doesn't answer", async () => {
    renderAt(`/workers/${paid.id}`, data, { unavailable: true });

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeVisible();
  });
});
