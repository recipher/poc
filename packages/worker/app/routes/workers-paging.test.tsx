import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { toggleFilter } from "@poc/ui/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "../data/worker-input.server";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { TestRoot } from "../test/test-root";
import Worker, {
  action as workerAction,
  loader as workerLoader,
} from "./worker";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import WorkerEdit, {
  action as editAction,
  loader as editLoader,
} from "./worker-edit";
import WorkerNew, {
  action as newAction,
  loader as newLoader,
} from "./worker-new";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// Some cases add and Archive Workers, so paging gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

const sanne = workers.find((worker) => worker.name === "Sanne Visser")!;

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(workerDataContext, data);
  return withFga(context);
}

/** Set to hold the list back until it's called. */
let letThrough: (() => void) | undefined;
let held: Promise<void> | undefined;
function holdList() {
  held = new Promise((done) => {
    letThrough = done;
  });
}
function releaseList() {
  letThrough?.();
  held = undefined;
}

afterEach(releaseList);

function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        Component: TestRoot,
        children: [
          {
            HydrateFallback: () => null,
            Component: Workers,
            loader: async (args: Parameters<typeof workersLoader>[0]) => {
              await held;
              return workersLoader(args);
            },
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "/workers/new",
                Component: WorkerNew,
                loader: newLoader,
                action: newAction,
              },
              {
                path: "/workers/:id",
                Component: Worker,
                loader: workerLoader,
                action: workerAction,
                children: [
                  { index: true, Component: WorkerNotes, loader: notesLoader },
                ],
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

const list = () => within(screen.getByRole("region", { name: "Workers" }));
const pager = () => within(list().getByRole("navigation", { name: "Pages" }));
/** The rows' links. */
const rows = () =>
  within(list().getAllByRole("list").at(-1)!).getAllByRole("link");
/** Whether the rows are. Nothing shows for the first 0.2 seconds of a wait. */
const dimmed = () => rows()[0]!.closest("[data-dimmed]") !== null;
const wait = (ms: number) =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)));
const names = () =>
  rows().map((row) => row.querySelector(".font-medium")!.textContent);

/** Adds a Worker named `name`, with `role`, returning its id. */
async function add(name: string, role: string) {
  const input: WorkerInput = {
    name,
    role,
    location: "York",
    status: "Active",
    country: "GB",
    region: null,
    email: `${crypto.randomUUID()}@example.com`,
    startDate: "2026-02-02",
    accountId: null,
  };
  const added = await data.addWorker(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

// Before the cases that add Workers, so the 72 seeded in use fill the pages.
describe("the Workers list's page size", () => {
  it("shows the size asked for, keeping it on Previous and Next", async () => {
    renderAt("/?page=2&size=20");

    expect(await screen.findByText("21 to 40 of 72")).toBeInTheDocument();
    expect(rows()).toHaveLength(20);
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?size=20");
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=3&size=20",
    );
  });

  it.each([
    "/?size=",
    "/?size=abc",
    "/?size=0",
    "/?size=-5",
    "/?size=2.5",
    "/?size=0x14",
    "/?size=2e1",
    "/?size=%2020",
    "/?size=10",
  ])(
    "shows 10 to a page, leaving size out, for a missing, malformed, non-decimal, zero, negative or default size: %s",
    async (url) => {
      renderAt(url);

      expect(await screen.findByText("1 to 10 of 72")).toBeInTheDocument();
      expect(rows()).toHaveLength(10);
      expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/?page=2",
      );
    },
  );

  it("caps the size at 100", async () => {
    renderAt("/?size=500");

    expect(await screen.findByText("1 to 72 of 72")).toBeInTheDocument();
    expect(rows()).toHaveLength(72);
  });

  it("keeps the size on the rows and Add", async () => {
    renderAt("/?q=a&page=2&size=5");
    await screen.findByText(/^6 to 10 of /);

    expect(rows()).toHaveLength(5);
    for (const row of rows()) {
      expect(row.getAttribute("href")).toMatch(
        /^\/workers\/\w+\?q=a&page=2&size=5$/,
      );
    }
    expect(screen.getByRole("link", { name: "Add Worker" })).toHaveAttribute(
      "href",
      "/workers/new?q=a&page=2&size=5",
    );

    fireEvent.click(rows()[0]!);

    await screen.findByRole("region", { name: "Selected Worker" });
    await waitFor(() =>
      expect(rows()[0]).toHaveAttribute("aria-current", "page"),
    );
    expect(rows()).toHaveLength(5);
    expect(pager().getByText(/^6 to 10 of /)).toBeInTheDocument();
  });

  it("keeps the size through a search, starting at page 1", async () => {
    renderAt("/?page=3&size=5");
    await screen.findByText("11 to 15 of 72");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "a" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/?q=a&page=2&size=5",
      ),
    );
    expect(await pager().findByText(/^1 to /)).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
  });
});

describe("the Workers list's pages", () => {
  it("shows 10 Workers, then 1 to 10 of 72 with Next to page 2", async () => {
    renderAt("/");

    expect(await screen.findByText("1 to 10 of 72")).toBeInTheDocument();
    expect(rows()).toHaveLength(10);
    expect(
      pager().getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=2",
    );
  });

  it("steps to the next page and back, keeping the selected Worker open", async () => {
    renderAt(`/workers/${sanne.id}?page=2`);
    await screen.findByRole("heading", { name: "Sanne Visser" });
    expect(pager().getByText("11 to 20 of 72")).toBeInTheDocument();
    const second = names();

    const previous = pager().getByRole("link", { name: "Previous page" });
    const next = pager().getByRole("link", { name: "Next page" });
    expect(previous).toHaveAttribute("href", `/workers/${sanne.id}`);
    expect(next).toHaveAttribute("href", `/workers/${sanne.id}?page=3`);

    fireEvent.click(next);

    await waitFor(() =>
      expect(pager().getByText("21 to 30 of 72")).toBeInTheDocument(),
    );
    expect(names()).not.toEqual(second);
    expect(
      screen.getByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();

    fireEvent.click(pager().getByRole("link", { name: "Previous page" }));

    await waitFor(() =>
      expect(pager().getByText("11 to 20 of 72")).toBeInTheDocument(),
    );
    expect(names()).toEqual(second);
  });

  it("dims the old page while the next loads, its buttons already on from there", async () => {
    renderAt("/");
    await screen.findByText("1 to 10 of 72");
    holdList();

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));
    await waitFor(() => expect(dimmed()).toBe(true));
    expect(pager().getByText("1 to 10 of 72")).toBeInTheDocument();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=3",
    );

    releaseList();
    await screen.findByText("11 to 20 of 72");
    expect(dimmed()).toBe(false);
  });

  it("opens an old row while a filter loads, and keeps the filter", async () => {
    renderAt("/");
    await screen.findByText("1 to 10 of 72");
    holdList();

    await toggleFilter("Show Archived");
    await waitFor(() => expect(dimmed()).toBe(true));
    const [old] = rows();
    expect(old!.getAttribute("href")).toMatch(/\?archived$/);
    fireEvent.click(old!);
    await wait(300);
    expect(dimmed()).toBe(true);
    releaseList();

    expect(
      await screen.findByRole("heading", { name: "Aigerim Seitkali" }),
    ).toBeInTheDocument();
    expect(
      list().getByRole("button", { name: "Remove filter: Archived" }),
    ).toBeInTheDocument();
  });

  it("doesn't dim for a record that opens, or a refresh", async () => {
    renderAt("/?page=2");
    await screen.findByText("11 to 20 of 72");
    holdList();

    fireEvent.click(screen.getByRole("button", { name: "Nudge" }));
    await wait(300);
    expect(dimmed()).toBe(false);
    fireEvent.click(rows()[0]!);
    await wait(300);
    expect(dimmed()).toBe(false);
    releaseList();
  });

  it.each([
    "/?page=",
    "/?page=abc",
    "/?page=0",
    "/?page=-2",
    "/?page=1.5",
    "/?page=0x2",
    "/?page=2e0",
    "/?page=%202",
  ])(
    "shows page 1 for a missing, malformed, non-decimal, zero or negative page: %s",
    async (url) => {
      renderAt(url);

      expect(await screen.findByText("1 to 10 of 72")).toBeInTheDocument();
      expect(names()[0]).toBe("Aigerim Seitkali");
    },
  );

  it("shows the last page for one past the end", async () => {
    renderAt("/?page=9");

    expect(await screen.findByText("71 to 72 of 72")).toBeInTheDocument();
    expect(names()).toHaveLength(2);
    expect(names().at(-1)).toBe("Yui Nakamura");
    expect(pager().getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?page=7");
  });

  it("has no pages beside the empty message", async () => {
    renderAt("/?q=zzz&page=2");

    expect(await screen.findByText("No Workers match")).toBeInTheDocument();
    expect(screen.getByText("You searched for “zzz”.")).toBeInTheDocument();
    expect(list().queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("keeps the page on the rows and Add", async () => {
    renderAt("/?page=2");
    await screen.findByText("11 to 20 of 72");

    for (const row of rows()) {
      expect(row.getAttribute("href")).toMatch(/^\/workers\/\w+\?page=2$/);
    }
    expect(screen.getByRole("link", { name: "Add Worker" })).toHaveAttribute(
      "href",
      "/workers/new?page=2",
    );

    fireEvent.click(rows()[0]!);

    await screen.findByRole("region", { name: "Selected Worker" });
    await waitFor(() =>
      expect(rows()[0]).toHaveAttribute("aria-current", "page"),
    );
    expect(pager().getByText("11 to 20 of 72")).toBeInTheDocument();
  });

  it("starts a search at page 1", async () => {
    renderAt("/?page=3");
    await screen.findByText("21 to 30 of 72");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "a" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(pager().getByText(/^1 to /)).toBeInTheDocument(),
    );
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?q=a&page=2",
    );
  });

  it("pages same-named Workers in id order across a page boundary", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await add("Kim Lee", "Cooper"));
    const sorted = [...ids].sort();

    renderAt("/?q=cooper");
    await screen.findByText("1 to 10 of 12");
    expect(rows().map((row) => row.getAttribute("href"))).toEqual(
      sorted.slice(0, 10).map((id) => `/workers/${id}?q=cooper`),
    );

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await screen.findByText("11 to 12 of 12");
    expect(rows().map((row) => row.getAttribute("href"))).toEqual(
      sorted.slice(10).map((id) => `/workers/${id}?q=cooper&page=2`),
    );
  });

  it("pages Archived Workers, and the filter and a search start at page 1", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await add(`Thatch ${i}`, "Thatcher"));
    for (const id of ids) await data.archiveWorker(id);

    renderAt("/?q=thatch&page=2");
    await screen.findByText("No Workers match");

    await toggleFilter("Show Archived");

    await screen.findByText("1 to 10 of 12");
    fireEvent.click(pager().getByRole("link", { name: "Next page" }));
    await screen.findByText("11 to 12 of 12");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "thatch 1" },
    });
    fireEvent.submit(list().getByRole("search"));

    // "Thatch 1", "Thatch 10" and "Thatch 11", still Archived.
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(pager().getByText("1 to 3 of 3")).toBeInTheDocument();
    expect(
      list().getByRole("button", { name: "Filter, 1 in use" }),
    ).toBeInTheDocument();
  });
});

describe("the redirects after a write", () => {
  const post = (url: string, fields: Record<string, string>) =>
    new Request(url, { method: "POST", body: new URLSearchParams(fields) });
  const fields = (email: string) => ({
    name: "Mia Novak",
    role: "Painter",
    location: "York",
    status: "Active",
    country: "GB",
    email,
    startDate: "2026-02-02",
    accountId: "",
  });
  const location = (response: unknown) =>
    (response as Response).headers.get("Location");

  it("keep the page after an add and an edit", async () => {
    const added = await newAction({
      request: post(
        "http://worker.test/workers/new?q=a&page=2",
        fields("mia.paged@example.com"),
      ),
      params: {},
      context: requestContext(),
    } as unknown as Parameters<typeof newAction>[0]);
    expect(location(added)).toMatch(/^\/workers\/\w+\?q=a&page=2$/);

    const id = await add("Edit Me", "Roofer");
    const edited = await editAction({
      request: post(
        `http://worker.test/workers/${id}/edit?page=3`,
        fields("edit.me@example.com"),
      ),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);
    expect(location(edited)).toBe(`/workers/${id}?page=3`);
  });

  it("keep the page after Archiving and restoring", async () => {
    const id = await add("Archive Me", "Roofer");
    const act = (intent: string) =>
      workerAction({
        request: post(`http://worker.test/workers/${id}?archived&page=4`, {
          intent,
        }),
        params: { id },
        context: requestContext(),
      } as unknown as Parameters<typeof workerAction>[0]);

    expect(location(await act("archive"))).toBe(
      `/workers/${id}?archived&page=4`,
    );
    expect(location(await act("restore"))).toBe(
      `/workers/${id}?archived&page=4`,
    );
  });

  it("keep the size after an add, an edit, Archiving and restoring", async () => {
    const added = await newAction({
      request: post(
        "http://worker.test/workers/new?page=2&size=25",
        fields("mia.sized@example.com"),
      ),
      params: {},
      context: requestContext(),
    } as unknown as Parameters<typeof newAction>[0]);
    expect(location(added)).toMatch(/^\/workers\/\w+\?page=2&size=25$/);

    const id = await add("Size Me", "Roofer");
    const edited = await editAction({
      request: post(
        `http://worker.test/workers/${id}/edit?size=25`,
        fields("size.me@example.com"),
      ),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);
    expect(location(edited)).toBe(`/workers/${id}?size=25`);

    const act = (intent: string) =>
      workerAction({
        request: post(`http://worker.test/workers/${id}?q=size&size=25`, {
          intent,
        }),
        params: { id },
        context: requestContext(),
      } as unknown as Parameters<typeof workerAction>[0]);
    expect(location(await act("archive"))).toBe(
      `/workers/${id}?q=size&size=25`,
    );
    expect(location(await act("restore"))).toBe(
      `/workers/${id}?q=size&size=25`,
    );
  });
});
