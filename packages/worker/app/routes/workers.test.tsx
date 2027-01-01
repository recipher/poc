import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { countryName } from "@poc/ui/lib/countries";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import Worker, { loader as workerLoader } from "./worker";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";
import { loader as redirectLoader } from "./workers-redirect";

const db = await testDb<DB>();

const sanne = workers.find((worker) => worker.name === "Sanne Visser")!;

/** The list of Workers, not the open Worker's Notes. */
const workerList = () =>
  within(screen.getByRole("region", { name: "Workers" })).getByRole("list");

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(
    workerDataContext,
    createWorkerData(db, user, memoryPublisher(), fakeWriter()),
  );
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
            path: "/workers/:id",
            Component: Worker,
            loader: workerLoader,
            children: [
              { index: true, Component: WorkerNotes, loader: notesLoader },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

/** As the server sees `?misassigned`, whose HTML must match the browser's. */
it("writes the address's filters in Add Worker's link as the browser does", async () => {
  renderAt("/?misassigned=&account=a");

  expect(
    await screen.findByRole("link", { name: "Add Worker" }),
  ).toHaveAttribute("href", "/workers/new?misassigned&account=a");
});

describe("Workers", () => {
  it("lists the first page of workers with nothing selected", async () => {
    renderAt("/");

    const list = await screen.findByRole("list");
    expect(within(list).getAllByRole("link")).toHaveLength(10);
    expect(
      screen.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Choose a Worker")).toBeInTheDocument();
  });

  it("leads each worker's row with their country's flag", async () => {
    renderAt("/");

    const list = within(await screen.findByRole("list"));
    const rows = list.getAllByRole("link");
    expect(rows).toHaveLength(10);
    for (const row of rows) {
      const worker = workers.find(({ id }) => row.matches(`[href$="${id}"]`))!;
      expect(
        await within(row).findByRole("img", {
          name: countryName(worker.country),
        }),
      ).toBeInTheDocument();
    }
  });

  it("shows the selected worker's Region and country beside their location", async () => {
    renderAt(`/workers/${sanne.id}`);

    const details = within(
      await screen.findByRole("region", { name: "Selected Worker" }),
    );
    await details.findByRole("heading", { name: "Sanne Visser" });
    const terms = details.getAllByRole("term").map((term) => term.textContent);
    expect(
      terms.slice(terms.indexOf("Location"), terms.indexOf("Location") + 2),
    ).toEqual(["Location", "Country"]);

    const country = details.getByText("Country").nextElementSibling!;
    expect(country).toHaveTextContent(/^Utrecht, Netherlands$/);
    // Once the flag has loaded, it isn't announced beside the name.
    await waitFor(() =>
      expect(country.querySelector('[data-slot="flag"]')).not.toBeNull(),
    );
    expect(within(country as HTMLElement).queryByRole("img")).toBeNull();
  });

  it("shows the selected worker beside the list, keeping the search", async () => {
    renderAt(`/workers/${sanne.id}?q=visser`);

    expect(
      await screen.findByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();
    expect(screen.getByText(sanne.email)).toBeInTheDocument();
    expect(screen.getByText("15 Mar 2021")).toBeInTheDocument();

    const links = within(workerList()).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `/workers/${sanne.id}?q=visser`);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: "Back to Workers" }),
    ).toHaveAttribute("href", "/?q=visser");
  });

  it("steps from a Worker to those either side in the list, keeping the search", async () => {
    const [first, second] = [...workers].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    renderAt(`/workers/${first!.id}?size=5`);
    const pane = within(
      await screen.findByRole("region", { name: "Selected Worker" }),
    );

    expect(await pane.findByText("1 of 72")).toBeInTheDocument();
    expect(
      pane.getByRole("button", { name: "Previous Worker" }),
    ).toBeDisabled();
    fireEvent.click(pane.getByRole("link", { name: "Next Worker" }));

    expect(
      await pane.findByRole("heading", { name: second!.name }),
    ).toBeInTheDocument();
    expect(pane.getByText("2 of 72")).toBeInTheDocument();
    expect(pane.getByRole("link", { name: "Previous Worker" })).toHaveAttribute(
      "href",
      `/workers/${first!.id}?size=5`,
    );
  });

  it("says when nothing matches", async () => {
    renderAt("/?q=zzz");

    expect(await screen.findByText("No Workers match")).toBeInTheDocument();
    expect(screen.getByText("You searched for “zzz”.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("clears the search and filters, keeping the open Worker and the focus in the list", async () => {
    // jsdom takes a document whose focus is on its body for one not in use.
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    renderAt(`/workers/${sanne.id}?q=zzz&eor&misassigned&size=5`);

    expect(
      await screen.findByText(
        "You searched for “zzz”, with these filters: Misassigned, EOR workers.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Clear search and filters" }),
    );

    await waitFor(() =>
      expect(within(workerList()).getAllByRole("link")).toHaveLength(5),
    );
    expect(screen.getByRole("searchbox")).toHaveValue("");
    // React moves it in an effect, which may run just after the rows are drawn.
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Workers" })).toHaveFocus(),
    );
    expect(
      screen.getByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();
  });

  it("searches without losing the selection", async () => {
    renderAt(`/workers/${sanne.id}`);
    await screen.findByRole("heading", { name: "Sanne Visser" });

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "plumber" },
    });
    fireEvent.submit(screen.getByRole("search"));

    // The list holds all 72 Workers before the search, 9 Plumbers after.
    await waitFor(() =>
      expect(within(workerList()).getAllByRole("link")).toHaveLength(9),
    );
    const list = within(workerList());
    expect(list.getByText("Lotte Peeters")).toBeInTheDocument();
    expect(list.getByText("Íñigo Fernández")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Sanne Visser" }),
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
    expect(await load(sanne.id)).toMatchObject({
      worker: {
        ...sanne,
        archived: false,
        account: {
          id: sanne.accountId,
          name: "Acme Construction",
          country: "GB",
          archived: false,
        },
      },
    });
  });
});

describe("/workers", () => {
  it("redirects to the list, keeping the search", () => {
    const response = redirectLoader({
      request: new Request("http://worker.test/workers?q=visser"),
    } as Parameters<typeof redirectLoader>[0]);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?q=visser");
  });
});
