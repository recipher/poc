import { testDb } from "@poc/db/testing";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Insertable } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB, WorkerCopies } from "../../db/types.ts";
import { createTimeData } from "../data/workers.server";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);

const brightside = seededAccount("Brightside Homes");
const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");
const sione = worker("Sione Taufa");
/** The seeded Workers of the Account with `id`, by name. */
const workersOf = (id: string) =>
  seededWorkers
    .filter((worker) => worker.accountId === id)
    .map((worker) => worker.name)
    .sort((a, b) => a.localeCompare(b));

/** What FGA grants a User who may view the Workers with `ids`, and nothing else. */
const viewerOf = (...ids: string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`worker:${id}`, ["can_view"]]));
/** An Account Owner of the Account with `id`, who may view its Workers. */
const ownerOf = (id: string) =>
  viewerOf(
    ...seededWorkers
      .filter((worker) => worker.accountId === id)
      .map(({ id }) => id),
  );

/** A Worker on Brightside the seed lacks, Archived. */
const archived = {
  id: "01KZ0000000000000000000AR1",
  name: "Arlo Archer",
  role: "Roofer",
  location: "Austin",
  status: "Inactive",
  email: "arloarcher@example.com",
  country: "US",
  region: "US-TX",
  startDate: "2020-01-06",
  accountId: brightside,
  payGroupId: null,
  archived: true,
  version: 2,
} satisfies Insertable<WorkerCopies>;
/** A Worker on an Account Time's Copy doesn't hold yet. */
const elsewhere = {
  ...archived,
  id: "01KZ0000000000000000000EL1",
  name: "Elsie Elsewhere",
  role: "Painter",
  status: "Active",
  accountId: "01KZ0000000000000000000AC1",
  archived: false,
};
/** A Worker FGA knows of, whom Time's Copy doesn't hold yet. */
const lagging = "01KZ0000000000000000000LG1";

beforeAll(async () => {
  await owner
    .insertInto("workerCopies")
    .values([archived, elsewhere])
    .execute();
});

/** The list's region, once it shows. */
const shown = async () =>
  within(await screen.findByRole("region", { name: "Workers" }));
/** The listed Workers' names, once they show. */
const names = async () => {
  const rows = within(await (await shown()).findByRole("list")).getAllByRole(
    "link",
  );
  return rows.map((row) => row.querySelector(".font-medium")!.textContent);
};
/** The listed Worker `name`'s row. */
const row = async (name: string) =>
  (await shown()).getByRole("link", { name: new RegExp(name) });

describe("the Workers list, for an Administrator", () => {
  it("lists every Worker in use, by name, ten to a page", async () => {
    renderAt("/", data);

    expect(await screen.findByText("Select a worker")).toBeInTheDocument();
    const all = [...seededWorkers, elsewhere]
      .map(({ name }) => name)
      .sort((a, b) => a.localeCompare(b));
    expect(await names()).toEqual(all.slice(0, 10));
    expect((await shown()).getByText("Page 1 of 6")).toBeInTheDocument();
  });

  it("shows each Worker's Country flag, name, role and Account, and status", async () => {
    renderAt(`/?q=${encodeURIComponent(sanne.name)}`, data);

    const sanneRow = within(await row(sanne.name));
    expect(
      await sanneRow.findByRole("img", { name: "Netherlands" }),
    ).toBeVisible();
    expect(
      sanneRow.getByText("Site supervisor · Acme Construction"),
    ).toBeVisible();
    expect(sanneRow.getByText("Active")).toBeVisible();
  });

  it("shows only the role of a Worker with no Account, and Unknown account for one the Copy doesn't hold", async () => {
    renderAt("/?size=100", data);

    expect(
      within(await row(sione.name)).getByText(sione.role, { exact: true }),
    ).toBeVisible();
    expect(
      within(await row(elsewhere.name)).getByText("Painter · Unknown account"),
    ).toBeVisible();
  });
});

describe("the Workers list, for an Account Owner", () => {
  it("lists only the Workers FGA lets them view, on one page", async () => {
    renderAt("/", data, { grants: ownerOf(brightside) });

    expect(await names()).toEqual(workersOf(brightside));
    expect((await shown()).getByText("Page 1 of 1")).toBeInTheDocument();
  });
});

describe("searching, paging and sizing the list", () => {
  it("searches by name or role, keeping Show archived and the size, from the first page", async () => {
    renderAt("/?size=5&page=2", data);
    await names();

    fireEvent.change((await shown()).getByRole("searchbox"), {
      target: { value: "electrician" },
    });
    fireEvent.submit((await shown()).getByRole("search"));

    await waitFor(() => expect(location()).toBe("/?q=electrician&size=5"));
    expect(await names()).toEqual(
      seededWorkers
        .filter(({ role }) => role === "Electrician")
        .map(({ name }) => name)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 5),
    );
  });

  it("says when nothing matches", async () => {
    renderAt("/?q=zzz", data);

    expect(await (await shown()).findByText(/No workers match/)).toBeVisible();
  });

  it("pages, keeping the size", async () => {
    renderAt("/?size=2", data, { grants: ownerOf(brightside) });
    const workers = workersOf(brightside);
    expect(await names()).toEqual(workers.slice(0, 2));

    fireEvent.click((await shown()).getByRole("link", { name: "Next page" }));

    await waitFor(() => expect(location()).toBe("/?page=2&size=2"));
    expect(await names()).toEqual(workers.slice(2, 4));
    expect(
      (await shown()).getByText(`Page 2 of ${Math.ceil(workers.length / 2)}`),
    ).toBeInTheDocument();
  });
});

describe("Show archived", () => {
  it("hides Archived Workers until ticked, then shows only them", async () => {
    renderAt("/", data, { grants: viewerOf(sanne.id, archived.id) });
    expect(await names()).toEqual([sanne.name]);

    fireEvent.click(
      (await shown()).getByRole("link", { name: "Show archived" }),
    );

    await waitFor(() => expect(location()).toBe("/?archived"));
    expect(await names()).toEqual([archived.name]);
    expect(
      (await shown()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/");
  });

  it("keeps the list's search on a Worker's link", async () => {
    renderAt("/?archived&size=5", data, {
      grants: viewerOf(sanne.id, archived.id),
    });

    expect(await row(archived.name)).toHaveAttribute(
      "href",
      `/workers/${archived.id}?archived&size=5`,
    );
  });
});

describe("a User who may view one Worker", () => {
  it("goes straight to that Worker's page, in the profile split, with no list", async () => {
    renderAt("/", data, { grants: viewerOf(sanne.id) });

    await waitFor(() => expect(location()).toBe(`/workers/${sanne.id}`));
    const profile = within(
      await screen.findByRole("complementary", { name: "Worker" }),
    );
    expect(
      profile.getByRole("heading", { level: 1, name: sanne.name }),
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "Workers" })).toBeNull();
  });

  it("counts one when FGA knows another the Copy doesn't hold yet", async () => {
    renderAt("/", data, { grants: viewerOf(sanne.id, lagging) });

    await waitFor(() => expect(location()).toBe(`/workers/${sanne.id}`));
  });

  it("counts an Archived Worker as their one", async () => {
    renderAt("/", data, { grants: viewerOf(archived.id) });

    await waitFor(() => expect(location()).toBe(`/workers/${archived.id}`));
    expect(
      await screen.findByRole("heading", { level: 1, name: archived.name }),
    ).toBeVisible();
  });
});

describe("a User who may view no Worker", () => {
  it("sees the empty state, not a refusal", async () => {
    renderAt("/", data, { grants: {} });

    expect(
      await screen.findByText("No workers on your accounts yet."),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 1, name: "Workers" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Not permitted" })).toBeNull();
  });

  it("sees the empty state, not Not found, when FGA knows only a Worker the Copy doesn't hold yet", async () => {
    renderAt("/", data, { grants: viewerOf(lagging) });

    expect(
      await screen.findByText("No workers on your accounts yet."),
    ).toBeVisible();
    expect(location()).toBe("/");
  });
});

describe("the list while FGA doesn't answer", () => {
  it("lists nothing, and offers a retry", async () => {
    renderAt("/", data, { unavailable: true });

    const list = await shown();
    expect(
      list.getByText(
        "Time couldn’t check which Workers you can see. Try again in a moment.",
      ),
    ).toBeVisible();
    expect(list.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(list.queryByRole("list")).toBeNull();
  });
});

describe("/workers", () => {
  it("goes to the list, keeping the query", async () => {
    renderAt("/workers?q=sanne&archived", data);

    await waitFor(() => expect(location()).toBe("/?q=sanne&archived"));
  });
});

describe("a Worker's page, for now", () => {
  it("shows the Worker's name beside the list", async () => {
    renderAt(`/workers/${sanne.id}`, data);

    const selected = within(
      await screen.findByRole("region", { name: "Selected worker" }),
    );
    expect(
      await selected.findByRole("heading", { level: 2, name: sanne.name }),
    ).toBeVisible();
    expect(await names()).toHaveLength(10);
  });

  it("opens for an Archived Worker", async () => {
    renderAt(`/workers/${archived.id}`, data);

    expect(
      await screen.findByRole("heading", { level: 2, name: archived.name }),
    ).toBeVisible();
    expect(screen.getByText("Archived")).toBeVisible();
  });

  it("is Not found for a Worker the User may not view", async () => {
    renderAt(`/workers/${sanne.id}`, data, {
      grants: ownerOf(brightside),
    });

    expect(
      await screen.findByRole("heading", { name: "Not found" }),
    ).toBeVisible();
  });

  it("is Not found for a Worker the Copy doesn't hold", async () => {
    renderAt(`/workers/${lagging}`, data, { grants: administratorGrants() });

    expect(
      await screen.findByRole("heading", { name: "Not found" }),
    ).toBeVisible();
  });
});
