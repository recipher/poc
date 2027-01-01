import { accounts } from "@poc/account/seed";
import { withFga } from "@poc/fga/react-router.testing";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { platform } from "@poc/fga";
import { administratorGrants, type Grants, fakeWriter } from "@poc/fga/testing";
import { cleanup, render, screen, within } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { ownerOf, workerSelf } from "../test/fga";
import Worker, { loader as workerLoader } from "./worker";
import WorkerChanges, { loader as changesLoader } from "./worker-changes";
import WorkerEdit, { loader as editLoader } from "./worker-edit";
import WorkerNew, { loader as newLoader } from "./worker-new";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// A case adds and Archives a Worker, so these get their own database.
const db = await testDb<DB>();

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
/** Alice's writes, as an Administrator's; FGA alone decides what's seen. */
const data = createWorkerData(db, alice, memoryPublisher(), fakeWriter());

const worker = (name: string) => workers.find((each) => each.name === name)!;
const account = (name: string) => accounts.find((each) => each.name === name)!;
const sanne = worker("Sanne Visser"); // Acme's
const brightside = account("Brightside Homes");
/** An Account Owner's grants, with no Workers on their Account. */
const ownerOfNone = (): Grants => ({
  ...ownerOf([]),
  "account:01KZZZZZZZZZZZZZZZZZZZZZZZ": ["can_view", "can_add_worker"],
});

function renderAt(url: string, grants: Grants) {
  const context = new RouterContextProvider();
  context.set(workerDataContext, data);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: Workers,
        loader: workersLoader,
        children: [
          { index: true, Component: WorkersIndex },
          { path: "/workers/new", Component: WorkerNew, loader: newLoader },
          {
            path: "/workers/:id",
            Component: Worker,
            loader: workerLoader,
            children: [
              { index: true, Component: WorkerNotes, loader: notesLoader },
              {
                path: "changes",
                Component: WorkerChanges,
                loader: changesLoader,
              },
            ],
          },
          {
            path: "/workers/:id/edit",
            Component: WorkerEdit,
            loader: editLoader,
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    withFga(context, grants),
  );
  render(<Stub initialEntries={[url]} />);
}

/** The left pane: the Worker's profile, where the list would be. */
const profile = async () =>
  within(await screen.findByRole("complementary", { name: "Worker" }));

/** Nothing of the list: no list, search, Add or way back to it. */
function expectNoList() {
  expect(
    screen.queryByRole("region", { name: "Workers" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Add Worker" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Back to Workers" }),
  ).not.toBeInTheDocument();
}

describe("a Worker who sees only themselves", () => {
  it("gets their profile on the left, with Edit only, and their tabs on the right", async () => {
    renderAt(`/workers/${sanne.id}`, workerSelf(sanne.id));

    const left = await profile();
    expect(
      left.getByRole("heading", { level: 2, name: "Sanne Visser" }),
    ).toBeInTheDocument();
    expect(left.getByText(sanne.role)).toBeInTheDocument();
    expect(left.getByText("Acme Construction")).toBeInTheDocument();
    expect(left.getByText(sanne.email)).toBeInTheDocument();
    expect(left.getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/workers/${sanne.id}/edit`,
    );
    expect(
      left.queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();

    const tabs = screen.getByRole("navigation", { name: "Worker" });
    expect(within(tabs).getByRole("link", { name: "Notes" })).toBeVisible();
    expect(within(tabs).getByRole("link", { name: "Changes" })).toBeVisible();
    expectNoList();
  });

  it("keeps the profile on the left, without Edit, while editing", async () => {
    renderAt(`/workers/${sanne.id}/edit`, workerSelf(sanne.id));

    const left = await profile();
    expect(
      left.getByRole("heading", { level: 2, name: "Sanne Visser" }),
    ).toBeInTheDocument();
    expect(left.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Edit Sanne Visser" }),
    ).toBeInTheDocument();
    expect(left.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("link", { name: "Back to Sanne Visser" }),
    ).toHaveAttribute("href", `/workers/${sanne.id}`);
    expectNoList();
  });

  it("gets no actions once Archived", async () => {
    const added = await data.addWorker({
      name: "Lone Archived",
      role: "Painter",
      location: "York",
      status: "Active",
      country: "GB",
      region: null,
      email: "lone-one@archived.test",
      startDate: "2026-02-02",
      accountId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archiveWorker(added.value.id);

    renderAt(`/workers/${added.value.id}`, workerSelf(added.value.id));

    const left = await profile();
    expect(left.getByText("Archived")).toBeInTheDocument();
    expect(left.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(left.queryByRole("button")).not.toBeInTheDocument();
    expectNoList();
  });
});

describe("an Account Owner of one Worker", () => {
  const luka = worker("Luka Kovačević");
  const ownerOfLuka: Grants = {
    ...ownerOf([brightside.id]),
    // Only Luka: as if Brightside had one Worker.
    ...Object.fromEntries(
      workers
        .filter((each) => each.accountId === brightside.id && each !== luka)
        .map(({ id }) => [`worker:${id}`, []]),
    ),
  };

  it("adds another on a full page, with a way back", async () => {
    renderAt("/workers/new", ownerOfLuka);

    const page = within(await screen.findByRole("main"));
    expect(
      page.getByRole("heading", { name: "New Worker" }),
    ).toBeInTheDocument();
    expect(page.getByRole("link", { name: "Back to Workers" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("gets its profile with every action FGA allows", async () => {
    renderAt(`/workers/${luka.id}`, ownerOfLuka);

    const left = await profile();
    expect(left.getByRole("link", { name: "Edit" })).toBeInTheDocument();
    expect(left.getByRole("button", { name: "Archive" })).toBeInTheDocument();
    expectNoList();
  });
});

describe("an Account Owner whose Accounts have no Workers", () => {
  it("gets an empty state with Add Worker", async () => {
    renderAt("/", ownerOfNone());

    expect(await screen.findByText("No Workers yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a Worker" })).toHaveAttribute(
      "href",
      "/workers/new",
    );
    expect(screen.getByRole("link", { name: "Add Worker" })).toHaveAttribute(
      "href",
      "/workers/new",
    );
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("adds from it, with a way back to the list", async () => {
    renderAt("/workers/new", ownerOfNone());

    expect(
      await screen.findByRole("heading", { name: "New Worker" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("main")).getByRole("link", {
        name: "Back to Workers",
      }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });
});

describe("a User who sees no Worker and may not add one", () => {
  it("is not permitted, and told why", async () => {
    // Reachable only while FGA still has a member tuple it no longer should.
    renderAt("/", { "app:worker": ["can_view"] });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("There are no Workers here for you to see."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Add Worker" }),
    ).not.toBeInTheDocument();
  });
});

describe("a User who sees two Workers", () => {
  it("gets the list beside the one open", async () => {
    renderAt(`/workers/${sanne.id}`, ownerOf([brightside.id], [sanne.id]));

    expect(
      await screen.findByRole("region", { name: "Workers" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Worker" }),
    ).not.toBeInTheDocument();
  });
});

describe("an Administrator who is a Worker", () => {
  it("gets the list", async () => {
    renderAt(`/workers/${sanne.id}`, {
      ...workerSelf(sanne.id),
      [platform]: administratorGrants()[platform]!,
    });

    expect(
      await screen.findByRole("region", { name: "Workers" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Worker" }),
    ).not.toBeInTheDocument();
  });
});

/** The App header, closed by the line: the page's only `banner`. */
const appHeader = () => within(screen.getByRole("banner"));

/** Expects the page's one `h1` to be the App's label. */
async function expectWorkerHeading() {
  expect(
    await screen.findByRole("heading", { level: 1, name: "Worker" }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
}

describe("Worker's App header", () => {
  const luka = worker("Luka Kovačević");
  /** Two Workers to view, and nothing to add. */
  const viewerOfTwo: Grants = {
    "app:worker": ["can_view"],
    [`worker:${sanne.id}`]: ["can_view"],
    [`worker:${luka.id}`]: ["can_view"],
  };

  it("heads the list with Worker, offering Add Worker with can_create", async () => {
    renderAt("/?q=e", administratorGrants());

    await expectWorkerHeading();
    expect(
      appHeader().getByRole("link", { name: "Add Worker" }),
    ).toHaveAttribute("href", "/workers/new?q=e");
    // The list column's own heading and button are gone; it's still named.
    const list = await screen.findByRole("region", { name: "Workers" });
    expect(within(list).queryByRole("heading")).not.toBeInTheDocument();
    expect(within(list).queryByRole("link", { name: /Add/ })).toBeNull();
  });

  it("offers no Add Worker without can_create", async () => {
    renderAt("/", viewerOfTwo);

    await expectWorkerHeading();
    expect(
      await screen.findByRole("region", { name: "Workers" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Add Worker" }),
    ).not.toBeInTheDocument();
  });

  it("keeps Add Worker while the add form is open", async () => {
    renderAt("/workers/new", administratorGrants());

    expect(
      await screen.findByRole("heading", { level: 2, name: "New Worker" }),
    ).toBeInTheDocument();
    await expectWorkerHeading();
    expect(
      appHeader().getByRole("link", { name: "Add Worker" }),
    ).toBeInTheDocument();
  });

  it("puts the open Worker's name under it, as an h2", async () => {
    renderAt(`/workers/${sanne.id}`, viewerOfTwo);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Sanne Visser" }),
    ).toBeInTheDocument();
    await expectWorkerHeading();
  });

  it("heads the one Worker's profile, its name an h2, with no action", async () => {
    renderAt(`/workers/${sanne.id}`, workerSelf(sanne.id));

    const left = await profile();
    expect(
      left.getByRole("heading", { level: 2, name: "Sanne Visser" }),
    ).toBeInTheDocument();
    await expectWorkerHeading();
    expect(appHeader().queryByRole("link")).not.toBeInTheDocument();
  });

  it("heads the no-Workers page, offering Add Worker, and keeps it on the form", async () => {
    renderAt("/", ownerOfNone());

    await expectWorkerHeading();
    expect(
      appHeader().getByRole("link", { name: "Add Worker" }),
    ).toHaveAttribute("href", "/workers/new");
    cleanup();

    renderAt("/workers/new", ownerOfNone());
    expect(
      await screen.findByRole("heading", { name: "New Worker" }),
    ).toBeInTheDocument();
    await expectWorkerHeading();
    expect(
      appHeader().getByRole("link", { name: "Add Worker" }),
    ).toBeInTheDocument();
  });
});
