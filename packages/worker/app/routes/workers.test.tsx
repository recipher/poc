import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import Worker, { loader as workerLoader } from "./worker";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";
import { loader as redirectLoader } from "./workers-redirect";

const db = await testDb<DB>();

const alice = workers.find((worker) => worker.name === "Alice Chen")!;

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
};

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(workerDataContext, createWorkerData(db, user));
  return context;
}

function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        Component: Workers,
        loader: workersLoader,
        children: [
          { index: true, Component: WorkersIndex },
          {
            path: "/workers/:id",
            Component: Worker,
            loader: workerLoader,
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

describe("Workers", () => {
  it("lists every worker with nothing selected", async () => {
    renderAt("/");

    const list = await screen.findByRole("list");
    expect(within(list).getAllByRole("link")).toHaveLength(workers.length);
    expect(
      screen.getByRole("heading", { name: "Workers" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Select a worker")).toBeInTheDocument();
  });

  it("shows the selected worker beside the list, keeping the search", async () => {
    renderAt(`/workers/${alice.id}?q=chen`);

    expect(
      await screen.findByRole("heading", { name: "Alice Chen" }),
    ).toBeInTheDocument();
    expect(screen.getByText(alice.email)).toBeInTheDocument();
    expect(screen.getByText("15 Mar 2021")).toBeInTheDocument();

    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `/workers/${alice.id}?q=chen`);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All workers" })).toHaveAttribute(
      "href",
      "/?q=chen",
    );
  });

  it("says when nothing matches", async () => {
    renderAt("/?q=zzz");

    expect(
      await screen.findByText("No workers match ‘zzz’."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("searches without losing the selection", async () => {
    renderAt(`/workers/${alice.id}`);
    await screen.findByRole("heading", { name: "Alice Chen" });

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "plumber" },
    });
    fireEvent.submit(screen.getByRole("search"));

    // Hamza Ali is in the list before the search too.
    await waitFor(() =>
      expect(
        within(screen.getByRole("list")).getAllByRole("link"),
      ).toHaveLength(2),
    );
    const list = within(screen.getByRole("list"));
    expect(list.getByText("Chloe Martin")).toBeInTheDocument();
    expect(list.getByText("Hamza Ali")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Alice Chen" }),
    ).toBeInTheDocument();
  });
});

describe("a worker's loader", () => {
  const load = (id: string) =>
    workerLoader({
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof workerLoader>[0]);

  it("responds 404 for an unknown worker", async () => {
    await expect(load("nope")).rejects.toEqual(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });

  it("finds a known worker", async () => {
    expect(await load(alice.id)).toEqual({ worker: alice });
  });
});

describe("/workers", () => {
  it("redirects to the list, keeping the search", () => {
    const response = redirectLoader({
      request: new Request("http://worker.test/workers?q=chen"),
    } as Parameters<typeof redirectLoader>[0]);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?q=chen");
  });
});
