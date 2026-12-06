import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createRoutesStub,
  Outlet,
  RouterContextProvider,
  useLocation,
} from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import type { WorkerInput } from "../data/worker-input.server";
import Worker, {
  action as workerAction,
  loader as workerLoader,
} from "./worker";
import WorkerChanges, { loader as changesLoader } from "./worker-changes";
import WorkerDetails from "./worker-details";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// The tests write Workers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
};
const data = createWorkerData(db, user, memoryPublisher());

const ines: WorkerInput = {
  name: "Ines Brandt",
  role: "Painter",
  location: "Leipzig",
  status: "Active",
  country: "DE",
  email: "ines.brandt@example.com",
  startDate: "2026-02-02",
  accountId: null,
};

/** Adds `input`, by Alice, and resolves to its id. */
async function add(input: WorkerInput) {
  const added = await data.addWorker(input);
  if (!added.ok) throw new Error(`Couldn't add ${input.name}`);
  return added.value.id;
}

// Ines is added, edited, Archived and Restored.
const inesId = await add(ines);
await data.editWorker(inesId, { ...ines, role: "Decorator" });
await data.archiveWorker(inesId);
await data.restoreWorker(inesId);

// Paolo has 13 Changes, so two pages: added, then 12 edits.
const paolo = { ...ines, name: "Paolo Ferri", email: "paolo@example.com" };
const paoloId = await add(paolo);
for (let i = 1; i <= 12; i++) {
  await data.editWorker(paoloId, { ...paolo, location: `Site ${i}` });
}

const seeded = (name: string) =>
  workers.find((worker) => worker.name === name)!;

/** The root: the page, and the address it's at, for `location()`. */
function Root() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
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
        Component: Root,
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
                children: [
                  { index: true, Component: WorkerDetails },
                  {
                    path: "changes",
                    Component: WorkerChanges,
                    loader: changesLoader,
                  },
                ],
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

const pane = () =>
  within(screen.getByRole("region", { name: "Selected worker" }));
const tab = (name: string) =>
  within(pane().getByRole("navigation", { name: "Worker" })).getByRole("link", {
    name,
  });
const pager = () =>
  within(pane().getByRole("navigation", { name: "Changes pages" }));

/** Each Change shown, top to bottom. */
async function changes() {
  const list = await screen.findByRole("list", { name: "Changes" });
  return within(list)
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list);
}

/** A Change's heading line: its kind's label and its Author. */
const heading = (change: HTMLElement) =>
  change.querySelector("header")!.textContent;

/** A Change's field lines, as text. */
const fields = (change: HTMLElement) =>
  within(change)
    .queryAllByRole("listitem")
    .map((line) => line.textContent);

describe("a Worker's Changes tab", () => {
  it("is the tab after Details, marked current at /changes, keeping the list's search", async () => {
    renderAt(`/workers/${inesId}/changes?q=brandt`);

    await changes();
    expect(
      within(pane().getByRole("navigation", { name: "Worker" }))
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Details", "Changes"]);
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/workers/${inesId}/changes?q=brandt`,
    );
    expect(tab("Details")).toHaveAttribute(
      "href",
      `/workers/${inesId}?q=brandt`,
    );
    expect(tab("Details")).not.toHaveAttribute("aria-current");
  });

  it("marks Changes current with a trailing slash", async () => {
    renderAt(`/workers/${inesId}/changes/`);

    await changes();
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
  });

  it("shows each Change newest first: its kind, its Author, when, and before → after for each field it changed", async () => {
    renderAt(`/workers/${inesId}/changes`);

    const [restored, archived, edited, added] = await changes();
    expect((await changes()).map(heading)).toEqual([
      "RestoredAlice",
      "ArchivedAlice",
      "EditedAlice",
      "AddedAlice",
    ]);
    expect(fields(restored)).toEqual([]);
    expect(fields(archived)).toEqual([]);
    expect(fields(edited)).toEqual(["role: Painter → Decorator"]);
    expect(fields(added)).toEqual([
      "name: Ines Brandt",
      "role: Painter",
      "status: Active",
      "location: Leipzig",
      "country: DE",
      "email: ines.brandt@example.com",
      "startDate: 2026-02-02",
      "accountId: —",
      "archived: false",
    ]);
  });

  it("shows when each Change was, relative to now, with the exact time on hover", async () => {
    renderAt(`/workers/${inesId}/changes`);

    const [restored] = await changes();
    const time = restored.querySelector("time")!;
    expect(time).toHaveAttribute(
      "dateTime",
      expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    );
    expect(time).toHaveAttribute("title", expect.stringMatching(/\d{4}/));
    expect(time.textContent).toMatch(/now|second|minute/);
  });

  it("starts a History from before it was kept with “History starts here”, by System", async () => {
    const sanne = seeded("Sanne Visser");
    // In place of the `added` Change the seed starts her History with.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", sanne.id)
      .execute();
    await owner
      .insertInto("history")
      .values({
        id: "01KH00000000000000000000ST",
        recordKind: "worker",
        recordId: sanne.id,
        version: 1,
        kind: "started",
        author: JSON.stringify(SYSTEM),
        before: null,
        after: JSON.stringify({ name: sanne.name, role: sanne.role }),
      })
      .execute();
    renderAt(`/workers/${sanne.id}/changes`);

    const [started] = await changes();
    expect(heading(started)).toBe("History starts hereSystem");
    expect(fields(started)).toEqual([
      "name: Sanne Visser",
      "role: Site supervisor",
    ]);
  });

  it("shows the History of an Archived Worker", async () => {
    const tendai = seeded("Tendai Moyo");
    await data.archiveWorker(tendai.id);
    renderAt(`/workers/${tendai.id}/changes`);

    const [archived] = await changes();
    expect(heading(archived)).toBe("ArchivedAlice");
    expect(pane().getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
  });

  it("shows a seeded Worker's History starting with its `added` Change, by System", async () => {
    renderAt(`/workers/${seeded("Mariana Quispe").id}/changes`);

    expect((await changes()).map(heading)).toEqual(["AddedSystem"]);
  });

  it("says when a Worker has no Changes recorded yet", async () => {
    const lotte = seeded("Lotte Peeters");
    // Every Worker's History starts with a Change, so only a test can empty
    // one.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", lotte.id)
      .execute();
    renderAt(`/workers/${lotte.id}/changes`);

    expect(
      await screen.findByText("No changes recorded yet"),
    ).toBeInTheDocument();
    expect(pane().queryByRole("list", { name: "Changes" })).toBeNull();
  });
});

describe("the Changes tab's pages", () => {
  it("shows 10 Changes, then Page 1 of 2 with Next to changes-page=2", async () => {
    renderAt(`/workers/${paoloId}/changes`);

    expect(await changes()).toHaveLength(10);
    expect(heading((await changes())[0])).toBe("EditedAlice");
    expect(pager().getByText("Page 1 of 2")).toBeInTheDocument();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      `/workers/${paoloId}/changes?changes-page=2`,
    );
  });

  it("steps to the next page, keeping the list's search, which the other links keep without changes-page", async () => {
    renderAt(`/workers/${paoloId}/changes?q=paolo&page=1&size=5`);
    await changes();

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await waitFor(() =>
      expect(pager().getByText("Page 2 of 2")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("location").textContent).toBe(
      `/workers/${paoloId}/changes?q=paolo&size=5&changes-page=2`,
    );
    const shown = await changes();
    expect(shown.map(heading)).toEqual([
      "EditedAlice",
      "EditedAlice",
      "AddedAlice",
    ]);
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/workers/${paoloId}/changes?q=paolo&size=5`,
    );
    expect(tab("Details")).toHaveAttribute(
      "href",
      `/workers/${paoloId}?q=paolo&size=5`,
    );
    expect(pane().getByRole("link", { name: "All workers" })).toHaveAttribute(
      "href",
      "/?q=paolo&size=5",
    );
  });

  it("shows the last page for one past the end", async () => {
    renderAt(`/workers/${paoloId}/changes?changes-page=9`);

    expect(await changes()).toHaveLength(3);
    expect(pager().getByText("Page 2 of 2")).toBeInTheDocument();
  });
});
