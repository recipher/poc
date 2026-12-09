import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeWriter } from "@poc/fga/testing";
import { render, screen, waitFor, within } from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { createRoutesStub, Outlet, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { administrator } from "../test/fga";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import Worker, {
  action as workerAction,
  loader as workerLoader,
} from "./worker";
import WorkerNotes from "./worker-notes";
import WorkerEdit, {
  action as editAction,
  loader as editLoader,
} from "./worker-edit";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// The tests Archive a Worker, so they get their own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
};
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

const seeded = (name: string) =>
  workers.find((worker) => worker.name === name)!;
const sanne = seeded("Sanne Visser");

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(fgaContext, administrator());
  context.set(workerDataContext, data);
  return context;
}

/** Worker's routes under a root whose loader gives `shellOrigin`. */
function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        loader: () => ({ shellOrigin: "https://shell.example" }),
        Component: Outlet,
        children: [
          {
            Component: Workers,
            loader: workersLoader,
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "/workers/:id",
                Component: Worker,
                loader: workerLoader,
                action: workerAction,
                children: [{ index: true, Component: WorkerNotes }],
              },
              {
                path: "/workers/:id/edit",
                Component: WorkerEdit,
                loader: editLoader,
                action: editAction,
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () => screen.getByRole("region", { name: "Selected worker" });
const tabs = () => within(pane()).getByRole("navigation", { name: "Worker" });
const tab = (name: string) => within(tabs()).getByRole("link", { name });

describe("a Worker's tabs", () => {
  it("opens Notes at the Worker's address, marked as the current page, keeping the search", async () => {
    renderAt(`/workers/${sanne.id}?q=visser`);

    await screen.findByRole("heading", { name: "Sanne Visser" });
    expect(
      within(tabs())
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Notes", "Changes"]);
    expect(tab("Notes")).toHaveAttribute("aria-current", "page");
    expect(tab("Notes")).toHaveAttribute(
      "href",
      `/workers/${sanne.id}?q=visser`,
    );
    expect(
      within(pane()).getByRole("link", { name: "All workers" }),
    ).toHaveAttribute("href", "/?q=visser");
    expect(within(pane()).getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/workers/${sanne.id}/edit?q=visser`,
    );
    expect(within(pane()).getByText(sanne.email)).toBeInTheDocument();
    expect(within(pane()).getByText("15 Mar 2021")).toBeInTheDocument();
    const notes = within(pane()).getByRole("note");
    expect(notes).toHaveTextContent("No notes yet.");
    expect(notes.closest("section")).toHaveAttribute("id", "notes");
    // An empty tab is nothing to interrupt a screen reader for.
    expect(within(pane()).queryByRole("alert")).toBeNull();
    // The tab already says Notes, so the section has no heading of its own.
    expect(within(pane()).queryByRole("heading", { name: "Notes" })).toBeNull();
  });

  it("marks Notes current at the Worker's address with a trailing slash", async () => {
    renderAt(`/workers/${sanne.id}/`);

    await within(
      await screen.findByRole("region", { name: "Selected worker" }),
    ).findByText(sanne.email);
    expect(tab("Notes")).toHaveAttribute("aria-current", "page");
  });

  it("shows the tabs and the details for an Archived Worker, with Restore", async () => {
    const tendai = seeded("Tendai Moyo");
    await data.archiveWorker(tendai.id);
    renderAt(`/workers/${tendai.id}`);

    await screen.findByRole("heading", { name: "Tendai Moyo" });
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(tab("Notes")).toHaveAttribute("aria-current", "page");
    expect(within(pane()).getByText(tendai.email)).toBeInTheDocument();
  });

  it("leaves the tabs out while editing", async () => {
    renderAt(`/workers/${sanne.id}/edit`);

    await screen.findByRole("heading", { name: "Edit Sanne Visser" });
    await waitFor(() =>
      expect(
        within(pane()).queryByRole("navigation", { name: "Worker" }),
      ).toBeNull(),
    );
  });
});
