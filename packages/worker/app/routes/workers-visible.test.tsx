import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import type { AccountEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { type Asker, type CheckClient, fgaAsker } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import {
  administratorGrants,
  fakeAsker,
  fakeWriter,
  type FakeAsker,
} from "@poc/fga/testing";
import type { TupleWriter } from "@poc/fga/server";
import { memoryNudger } from "@poc/nudge/server";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import Worker, { loader as workerLoader } from "./worker";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// Some cases add and Archive Workers, and change Owners, so these get their
// own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|tom",
  name: "Tom Hughes",
  email: "tomhughes@recipher.co.uk",
};
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

const account = (name: string) =>
  accounts.find((account) => account.name === name)!;
const brightside = account("Brightside Homes");
const worker = (name: string) =>
  workers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");
const sione = worker("Sione Taufa");
/** The seeded Workers of the Account with `id`, by name. */
const workersOf = (id: string) =>
  workers
    .filter((worker) => worker.accountId === id)
    .map((worker) => worker.name)
    .sort((a, b) => a.localeCompare(b));

/** A User who may view the Workers with `ids`, and nothing else. */
const viewerOf = (...ids: string[]) =>
  fakeAsker(
    Object.fromEntries(ids.map((id) => [`worker:${id}`, ["can_view"]])),
  );
/** An Account Owner of the Account with `id`. */
const ownerOf = (id: string) =>
  viewerOf(
    ...workers.filter((worker) => worker.accountId === id).map(({ id }) => id),
  );

function renderAt(url: string, asker: Asker, workerData = data) {
  const context = new RouterContextProvider();
  context.set(workerDataContext, workerData);
  context.set(fgaContext, asker);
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
    context,
  );
  render(<Stub initialEntries={[url]} />);
}

const list = () => within(screen.getByRole("region", { name: "Workers" }));
/** The list's region, once it shows. */
const shown = async () =>
  within(await screen.findByRole("region", { name: "Workers" }));
/** The listed Workers' names, once they show. */
const names = async () => {
  // The rows, after the chips of any filter in use.
  const lists = await (await shown()).findAllByRole("list");
  const rows = within(lists.at(-1)!).getAllByRole("link");
  return rows.map((row) => row.querySelector(".font-medium")!.textContent);
};

describe("the Workers list, for an Administrator", () => {
  it("lists every Worker", async () => {
    renderAt("/?size=100", fakeAsker(administratorGrants()));

    expect(await screen.findByText("Choose a Worker")).toBeInTheDocument();
    expect(await names()).toHaveLength(workers.length);
  });
});

describe("the Workers list, for an Account Owner", () => {
  it("lists only their Account’s Workers, on one page", async () => {
    renderAt("/", ownerOf(brightside.id));

    expect(await names()).toEqual(workersOf(brightside.id));
    expect(
      list().getByText(
        `1 to ${workersOf(brightside.id).length} of ${workersOf(brightside.id).length}`,
      ),
    ).toBeInTheDocument();
  });

  it("pages and searches only theirs", async () => {
    renderAt("/?size=1&page=2", ownerOf(brightside.id));

    expect(await names()).toEqual([workersOf(brightside.id)[1]]);
    expect(
      list().getByText(`2 to 2 of ${workersOf(brightside.id).length}`),
    ).toBeInTheDocument();

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "sanne" },
    });
    fireEvent.submit(list().getByRole("search"));

    expect(
      await (await shown()).findByText("You searched for “sanne”."),
    ).toBeInTheDocument();
  });

  it("shows only their Archived ones behind Show Archived", async () => {
    const added = await data.addWorker({
      name: "Brightside Leaver",
      role: "Painter",
      location: "York",
      status: "Active",
      country: "GB",
      region: null,
      email: "leaver@brightside.test",
      startDate: "2026-02-02",
      accountId: brightside.id,
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archiveWorker(added.value.id);

    renderAt("/?archived", viewerOf(sanne.id, added.value.id));

    expect(await names()).toEqual(["Brightside Leaver"]);
  });
});

describe("the Workers list, for a Worker", () => {
  it("goes straight to themselves", async () => {
    renderAt("/", viewerOf(sanne.id));

    expect(
      await screen.findByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();
  });

  it("goes straight to themselves when they’re Archived", async () => {
    const added = await data.addWorker({
      name: "Lone Archived",
      role: "Painter",
      location: "York",
      status: "Active",
      country: "GB",
      region: null,
      email: "lone@archived.test",
      startDate: "2026-02-02",
      accountId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archiveWorker(added.value.id);

    renderAt("/", viewerOf(added.value.id));

    expect(
      await screen.findByRole("heading", { name: "Lone Archived" }),
    ).toBeInTheDocument();
  });
});

describe("the Workers list, for a Worker who is also an Account Owner", () => {
  it("lists themselves and their Account’s Workers", async () => {
    const both = viewerOf(
      sione.id,
      ...workers
        .filter((worker) => worker.accountId === brightside.id)
        .map(({ id }) => id),
    );

    renderAt("/", both);

    expect(await names()).toEqual(
      [...workersOf(brightside.id), sione.name].sort((a, b) =>
        a.localeCompare(b),
      ),
    );
  });
});

describe("the Workers list’s Add", () => {
  it("shows with can_create on Worker", async () => {
    renderAt(
      "/",
      fakeAsker({
        "app:worker": ["can_view", "can_create"],
        [`worker:${sanne.id}`]: ["can_view"],
        [`worker:${sione.id}`]: ["can_view"],
      }),
    );

    await shown();
    expect(
      screen.getByRole("link", { name: "Add Worker" }),
    ).toBeInTheDocument();
  });

  it("doesn’t show without it", async () => {
    renderAt("/", viewerOf(sanne.id, sione.id));

    await shown();
    expect(
      screen.queryByRole("link", { name: "Add Worker" }),
    ).not.toBeInTheDocument();
  });
});

describe("the Workers list, when an Account changes Owner", () => {
  /**
   * An FGA whose ListObjects answers each email's Workers from `lists`, and
   * which knows no Administrator.
   */
  function fga(lists: Map<string, string[]>) {
    const client: CheckClient = {
      check: async () => ({ allowed: false }),
      batchCheck: async ({ checks }) => ({
        result: checks.map(({ correlationId }) => ({
          correlationId,
          allowed: false,
        })),
      }),
      listObjects: async ({ user }) => ({
        objects: (lists.get(user.replace(/^user:/, "")) ?? []).map(
          (id) => `worker:${id}`,
        ),
      }),
    };
    return (email: string) => fgaAsker({ client, email });
  }

  const ownerChanged = (ownerEmail: string): AccountEvent => ({
    source: "poc.account",
    detailType: "Account changed",
    detail: {
      id: "01KH0000000000000000000EO1",
      by: { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
      account: {
        ...brightside,
        ownerEmail,
        archived: false,
        version: 2,
        updatedAt: "2026-12-09T10:00:00.000Z",
        updatedBy: {
          id: "auth0|alice",
          name: "Alice",
          email: "alice@example.com",
        },
      },
    },
  });

  it("moves its Workers from the old Owner’s list to the new Owner’s at once", async () => {
    const brightsiders = workers
      .filter((worker) => worker.accountId === brightside.id)
      .map(({ id }) => id);
    const lists = new Map([["tomhughes@recipher.co.uk", brightsiders]]);
    const askerFor = fga(lists);

    renderAt("/", askerFor("tomhughes@recipher.co.uk"));
    expect(await names()).toEqual(workersOf(brightside.id));

    // FGA moves the Account to Lucy, and Account announces it.
    lists.set("tomhughes@recipher.co.uk", []);
    lists.set("lucyfraser@recipher.co.uk", brightsiders);
    await receive(
      db,
      ownerChanged("lucyfraser@recipher.co.uk"),
      memoryNudger(),
      memoryPublisher(),
      fakeWriter(),
    );

    document.body.innerHTML = "";
    renderAt("/", askerFor("tomhughes@recipher.co.uk"));
    expect(
      await screen.findByText("There are no Workers here for you to see."),
    ).toBeInTheDocument();

    document.body.innerHTML = "";
    renderAt("/", askerFor("lucyfraser@recipher.co.uk"));
    expect(await names()).toEqual(workersOf(brightside.id));
  });
});

describe("the Workers list, after an Account Owner adds a Worker", () => {
  it("shows them the new Worker’s page, and lists it, at once", async () => {
    const granite = account("Granite & Co");
    const priya = "priyashah@recipher.co.uk";
    // What FGA holds, and what its reads without HIGHER_CONSISTENCY still
    // see: the Workers it had before the add.
    const stored = new Set(
      workers
        .filter((worker) => worker.accountId === granite.id)
        .map(({ id }) => `worker:${id}`),
    );
    const lagging = new Set(stored);
    const seen = (options?: { consistency?: unknown }) =>
      String(options?.consistency) === "HIGHER_CONSISTENCY" ? stored : lagging;
    const client: CheckClient = {
      check: async ({ object }, options) => ({
        allowed: seen(options).has(object),
      }),
      batchCheck: async ({ checks }, options) => ({
        result: checks.map(({ correlationId, object }) => ({
          correlationId,
          allowed: seen(options).has(object),
        })),
      }),
      listObjects: async ({ type }, options) => ({
        objects: [...seen(options)].filter((object) =>
          object.startsWith(`${type}:`),
        ),
      }),
    };
    const asPriya = () => fgaAsker({ client, email: priya });
    // The drain's writes reach FGA's store, but not yet its lagging reads.
    const writer: TupleWriter = {
      write: async ({ writes }) => {
        for (const { object } of writes) {
          if (object.startsWith("worker:")) stored.add(object);
        }
      },
    };
    const priyas = createWorkerData(
      db,
      { ...user, id: "auth0|priya", email: priya },
      memoryPublisher(),
      writer,
    );

    // Her list, cached as she opens it.
    renderAt("/", asPriya(), priyas);
    await names();

    const added = await priyas.addWorker({
      name: "Granite Newcomer",
      role: "Painter",
      location: "Leeds",
      status: "Active",
      country: "GB",
      region: null,
      email: "newcomer@granite.test",
      startDate: "2026-02-02",
      accountId: granite.id,
    });
    if (!added.ok) throw new Error(added.failure);

    document.body.innerHTML = "";
    renderAt(`/workers/${added.value.id}`, asPriya(), priyas);

    expect(
      await screen.findByRole("heading", { name: "Granite Newcomer" }),
    ).toBeInTheDocument();
    expect(await names()).toContain("Granite Newcomer");
  });
});

describe("the Workers list, when FGA doesn’t answer", () => {
  it("lists nothing and offers a retry", async () => {
    // jsdom takes a document whose focus is on its body for one not in use.
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const asker: FakeAsker = ownerOf(brightside.id);
    asker.unavailable = true;
    renderAt("/", asker);

    expect(
      await (await shown()).findByText("Couldn’t load Workers"),
    ).toBeInTheDocument();
    expect(list().queryByRole("list")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/FGA/);
    expect(screen.queryByText("Choose a Worker")).not.toBeInTheDocument();

    asker.unavailable = false;
    fireEvent.click(list().getByRole("button", { name: "Try again" }));

    await waitFor(async () =>
      expect(await names()).toEqual(workersOf(brightside.id)),
    );
    // The button went with its message.
    expect(screen.getByRole("region", { name: "Workers" })).toHaveFocus();
  });
});
