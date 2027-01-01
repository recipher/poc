import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "../data/worker-input.server";
import { createWorkerData, workerDataContext } from "../data/workers.server";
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

function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: Workers,
        loader: workersLoader,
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
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const list = () => within(screen.getByRole("region", { name: "Workers" }));
const pager = () => within(list().getByRole("navigation", { name: "Pages" }));
/** The rows' links. */
const rows = () => within(list().getByRole("list")).getAllByRole("link");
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

    expect(await screen.findByText("Page 2 of 4")).toBeInTheDocument();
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

      expect(await screen.findByText("Page 1 of 8")).toBeInTheDocument();
      expect(rows()).toHaveLength(10);
      expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/?page=2",
      );
    },
  );

  it("caps the size at 100", async () => {
    renderAt("/?size=500");

    expect(await screen.findByText("Page 1 of 1")).toBeInTheDocument();
    expect(rows()).toHaveLength(72);
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?archived&size=100",
    );
  });

  it("keeps the size on the rows, Add and the Archived toggle", async () => {
    renderAt("/?q=a&page=2&size=5");
    await screen.findByText(/^Page 2 of/);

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
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?q=a&archived&size=5",
    );

    fireEvent.click(rows()[0]!);

    await screen.findByRole("region", { name: "Selected Worker" });
    await waitFor(() =>
      expect(rows()[0]).toHaveAttribute("aria-current", "page"),
    );
    expect(rows()).toHaveLength(5);
    expect(pager().getByText(/^Page 2 of/)).toBeInTheDocument();
  });

  it("keeps the size through a search, starting at page 1", async () => {
    renderAt("/?page=3&size=5");
    await screen.findByText("Page 3 of 15");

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
    expect(pager().getByText(/^Page 1 of/)).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
  });
});

describe("the Workers list's pages", () => {
  it("shows 10 Workers, then Page 1 of 6 with Next to page 2", async () => {
    renderAt("/");

    expect(await screen.findByText("Page 1 of 8")).toBeInTheDocument();
    expect(rows()).toHaveLength(10);
    expect(
      pager().getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=2",
    );
  });

  it("sits below the list and above Show Archived", async () => {
    renderAt("/");

    const nav = await screen.findByRole("navigation", { name: "Pages" });
    const showArchived = list().getByRole("link", { name: "Show Archived" });
    expect(
      list().getByRole("list").compareDocumentPosition(nav) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      nav.compareDocumentPosition(showArchived) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("steps to the next page and back, keeping the selected Worker open", async () => {
    renderAt(`/workers/${sanne.id}?page=2`);
    await screen.findByRole("heading", { name: "Sanne Visser" });
    expect(pager().getByText("Page 2 of 8")).toBeInTheDocument();
    const second = names();

    const previous = pager().getByRole("link", { name: "Previous page" });
    const next = pager().getByRole("link", { name: "Next page" });
    expect(previous).toHaveAttribute("href", `/workers/${sanne.id}`);
    expect(next).toHaveAttribute("href", `/workers/${sanne.id}?page=3`);

    fireEvent.click(next);

    await waitFor(() =>
      expect(pager().getByText("Page 3 of 8")).toBeInTheDocument(),
    );
    expect(names()).not.toEqual(second);
    expect(
      screen.getByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();

    fireEvent.click(pager().getByRole("link", { name: "Previous page" }));

    await waitFor(() =>
      expect(pager().getByText("Page 2 of 8")).toBeInTheDocument(),
    );
    expect(names()).toEqual(second);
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

      expect(await screen.findByText("Page 1 of 8")).toBeInTheDocument();
      expect(names()[0]).toBe("Aigerim Seitkali");
    },
  );

  it("shows the last page for one past the end", async () => {
    renderAt("/?page=9");

    expect(await screen.findByText("Page 8 of 8")).toBeInTheDocument();
    expect(names()).toHaveLength(2);
    expect(names().at(-1)).toBe("Yui Nakamura");
    expect(pager().getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?page=7");
  });

  it("shows Page 1 of 1 beside the empty message", async () => {
    renderAt("/?q=zzz&page=2");

    expect(await screen.findByText("No Workers match")).toBeInTheDocument();
    expect(screen.getByText("You searched for “zzz”.")).toBeInTheDocument();
    expect(pager().getByText("Page 1 of 1")).toBeInTheDocument();
  });

  it("keeps the page on the rows and Add", async () => {
    renderAt("/?page=2");
    await screen.findByText("Page 2 of 8");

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
    expect(pager().getByText("Page 2 of 8")).toBeInTheDocument();
  });

  it("starts a search at page 1", async () => {
    renderAt("/?page=3");
    await screen.findByText("Page 3 of 8");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "a" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(pager().getByText(/^Page 1 of/)).toBeInTheDocument(),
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
    await screen.findByText("Page 1 of 2");
    expect(rows().map((row) => row.getAttribute("href"))).toEqual(
      sorted.slice(0, 10).map((id) => `/workers/${id}?q=cooper`),
    );

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await screen.findByText("Page 2 of 2");
    expect(rows().map((row) => row.getAttribute("href"))).toEqual(
      sorted.slice(10).map((id) => `/workers/${id}?q=cooper&page=2`),
    );
  });

  it("pages Archived Workers, and the toggle and a search start at page 1", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await add(`Thatch ${i}`, "Thatcher"));
    for (const id of ids) await data.archiveWorker(id);

    renderAt("/?q=thatch&page=2");
    await screen.findByText("Page 1 of 1");
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?q=thatch&archived",
    );

    fireEvent.click(list().getByRole("link", { name: "Show Archived" }));

    await screen.findByText("Page 1 of 2");
    fireEvent.click(pager().getByRole("link", { name: "Next page" }));
    await screen.findByText("Page 2 of 2");
    expect(list().getByRole("link", { name: "Hide Archived" })).toHaveAttribute(
      "href",
      "/?q=thatch",
    );

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "thatch 1" },
    });
    fireEvent.submit(list().getByRole("search"));

    // "Thatch 1", "Thatch 10" and "Thatch 11", still Archived.
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(pager().getByText("Page 1 of 1")).toBeInTheDocument();
    expect(
      list().getByRole("link", { name: "Hide Archived" }),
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
