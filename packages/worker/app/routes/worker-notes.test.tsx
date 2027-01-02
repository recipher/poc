import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { dismissToasts } from "@poc/ui/components/sonner";
import {
  networkFailure,
  serverError,
  withServer,
} from "@poc/ui/react-router.testing";
import { expectNoToast, findToast } from "@poc/ui/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "../data/worker-input.server";
import {
  createWorkerData,
  moveWorkerEmail,
  workerDataContext,
} from "../data/workers.server";
import { workerSelf } from "../test/fga";
import { TestRoot } from "../test/test-root";
import Worker, {
  action as workerAction,
  loader as workerLoader,
} from "./worker";
import WorkerNotes, {
  action as notesAction,
  clientAction as notesClientAction,
  loader as notesLoader,
} from "./worker-notes";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// The tests add Notes and Workers, so they get their own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const publisher = memoryPublisher();
const asAlice = createWorkerData(db, alice, publisher, fakeWriter());
const asBob = createWorkerData(db, bob, memoryPublisher(), fakeWriter());

let added = 0;

/** Adds a Worker named `name`, by Alice, and resolves to its id. */
async function addWorker(name: string) {
  added += 1;
  const input: WorkerInput = {
    name,
    role: "Painter",
    location: "Leipzig",
    status: "Active",
    country: "DE",
    region: null,
    email: `notes-${added}@example.com`,
    startDate: "2026-02-02",
    accountId: null,
  };
  const worker = await asAlice.addWorker(input);
  if (!worker.ok) throw new Error(`Couldn't add ${name}`);
  return worker.value.id;
}

/** Adds a Note to the Worker `id`, written by whoever `data` is for. */
async function addNote(data: typeof asAlice, id: string, text: string) {
  const note = await data.addNote(id, { text });
  if (!note.ok) throw new Error(`Couldn't add "${text}"`);
  return note.value;
}

/** A request's context for a User asking FGA with `grants`. */
function requestContext(grants: Grants) {
  const context = new RouterContextProvider();
  context.set(workerDataContext, asAlice);
  return withFga(context, grants);
}

/**
 * Renders the App at `url`, for an Administrator unless `grants` says.
 * `server`, if given, answers the Notes tab's server action in place of the
 * real one.
 */
function renderAt(
  url: string,
  {
    grants = administratorGrants(),
    server,
  }: { grants?: Grants; server?: () => never } = {},
) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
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
                  {
                    index: true,
                    Component: WorkerNotes,
                    loader: notesLoader,
                    action: withServer(
                      notesClientAction,
                      server ?? notesAction,
                    ),
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(grants),
  );
  render(<Stub initialEntries={[url]} />);
}

/**
 * The Worker's pane beside the list, or, for a User who sees only this
 * Worker, the whole page: its profile split has no list.
 */
const pane = () =>
  within(
    screen.queryByRole("region", { name: "Selected Worker" }) ??
      screen.getByRole("main"),
  );

/** Each Note shown, top to bottom. */
async function notes() {
  const list = await screen.findByRole("list", { name: "Notes" });
  return within(list).getAllByRole("listitem");
}

describe("a Worker's Notes tab", () => {
  it("lists the Worker's Notes newest first, each with its Author and when it was written", async () => {
    const id = await addWorker("Ines Brandt");
    await addNote(asAlice, id, "Prefers early starts.");
    await addNote(asBob, id, "Has her own van.");
    renderAt(`/workers/${id}`);

    const [newest, oldest] = await notes();
    expect(newest).toHaveTextContent("Has her own van.");
    expect(newest).toHaveTextContent("Bob");
    expect(oldest).toHaveTextContent("Prefers early starts.");
    expect(oldest).toHaveTextContent("Alice");
    const time = newest.querySelector("time")!;
    expect(time).toHaveAttribute(
      "dateTime",
      expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    );
    expect(time).toHaveAttribute("title", expect.stringMatching(/\d{4}/));
    expect(pane().getByText("Has her own van.")).toBeInTheDocument();
  });

  it("shows a Note as plain text, its line breaks kept", async () => {
    const id = await addWorker("Paolo Ferri");
    await addNote(asAlice, id, "Keys:\n<b>front</b> door\n**side** gate");
    renderAt(`/workers/${id}`);

    const [note] = await notes();
    const text = within(note).getByText(/Keys:/);
    expect(text.textContent).toBe("Keys:\n<b>front</b> door\n**side** gate");
    expect(text).toHaveClass("whitespace-pre-wrap");
    expect(note.querySelector("b")).toBeNull();
  });

  it('says "No Notes yet" when the Worker has none', async () => {
    const id = await addWorker("Mia Novak");
    renderAt(`/workers/${id}`);

    await screen.findByRole("heading", { name: "Mia Novak" });
    const empty = await pane().findByText("No Notes yet");
    expect(empty.closest("section")).toHaveAttribute("id", "notes");
    // An empty tab is nothing to interrupt a screen reader for.
    expect(pane().queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("list", { name: "Notes" })).toBeNull();
  });

  it("pages the Notes as the Changes tab does, keeping the list's search", async () => {
    const id = await addWorker("Kofi Mensah");
    for (let i = 1; i <= 12; i++) await addNote(asAlice, id, `Note ${i}`);
    renderAt(`/workers/${id}?q=kofi`);

    const first = await notes();
    expect(first).toHaveLength(10);
    expect(first[0]).toHaveTextContent("Note 12");
    const pager = within(
      pane().getByRole("navigation", { name: "Notes pages" }),
    );
    expect(pager.getByText("1 to 10 of 12")).toBeInTheDocument();
    expect(pager.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      `/workers/${id}?q=kofi&notes-page=2`,
    );

    fireEvent.click(pager.getByRole("link", { name: "Next page" }));

    await waitFor(async () =>
      expect((await notes()).map((note) => note.textContent)).toEqual([
        expect.stringContaining("Note 2"),
        expect.stringContaining("Note 1"),
      ]),
    );
  });

  it("shows the last page for one past the end", async () => {
    const id = await addWorker("Lena Vogel");
    await addNote(asAlice, id, "Only note");
    renderAt(`/workers/${id}?notes-page=5`);

    expect((await notes()).map((note) => note.textContent)).toEqual([
      expect.stringContaining("Only note"),
    ]);
    expect(pane().getByText("1 to 1 of 1")).toBeInTheDocument();
  });
});

const noteBox = () => pane().getByRole("textbox", { name: "Add a Note" });

/** Types `text` into the add form and submits it. */
function submitNote(text: string) {
  fireEvent.change(noteBox(), { target: { value: text } });
  fireEvent.click(pane().getByRole("button", { name: "Add Note" }));
}

describe("adding a Note", () => {
  it("shows it at the top of the list, by the User, and clears the form", async () => {
    const id = await addWorker("Ada Okafor");
    await addNote(asBob, id, "Started on the Leeds site.");
    renderAt(`/workers/${id}`);
    await notes();

    submitNote("  Moving to York next month.\nAsk about parking.  ");

    await waitFor(async () =>
      expect((await notes()).map((note) => note.textContent)).toEqual([
        expect.stringContaining(
          "Moving to York next month.\nAsk about parking.",
        ),
        expect.stringContaining("Started on the Leeds site."),
      ]),
    );
    const [added] = await notes();
    expect(added).toHaveTextContent("Alice");
    await waitFor(() => expect(noteBox()).toHaveValue(""));
    expect(await findToast("status")).toHaveTextContent(
      "Added the Note to Ada Okafor",
    );
    dismissToasts();
  });

  it.each([
    ["a blank Note", " \n\t ", "Enter a Note"],
    [
      "a Note over 2,000 characters",
      "x".repeat(2001),
      "Keep the Note to 2,000 characters or fewer",
    ],
  ])(
    "refuses %s with an inline error, keeping what was typed",
    async (_, text, error) => {
      const id = await addWorker("Rui Costa");
      renderAt(`/workers/${id}`);
      await screen.findByRole("heading", { name: "Rui Costa" });

      submitNote(text);

      await waitFor(() => expect(noteBox()).toHaveAccessibleDescription(error));
      expect(noteBox()).toHaveAttribute("aria-invalid", "true");
      expect(noteBox()).toHaveValue(text);
      expect(pane().getByText("No Notes yet")).toBeInTheDocument();
      await expectNoToast();
    },
  );

  it("doesn't carry what was typed about one Worker over to the next", async () => {
    const id = await addWorker("Zofia Lis");
    await addWorker("Zofia Nowak");
    renderAt(`/workers/${id}?q=zofia`);
    await screen.findByRole("heading", { name: "Zofia Lis" });
    fireEvent.change(noteBox(), { target: { value: "Zofia Lis is away." } });

    fireEvent.click(screen.getByRole("link", { name: /Zofia Nowak/ }));

    await screen.findByRole("heading", { name: "Zofia Nowak" });
    expect(noteBox()).toHaveValue("");
  });

  it("goes back to the box once it's added, ready for another", async () => {
    // False in jsdom while nothing on the page has focus.
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const id = await addWorker("Hana Sato");
    renderAt(`/workers/${id}`);
    await screen.findByRole("heading", { name: "Hana Sato" });

    pane().getByRole("button", { name: "Add Note" }).focus();
    submitNote("Rang them.");

    await notes();
    await waitFor(() => expect(noteBox()).toHaveValue(""));
    expect(noteBox()).toHaveFocus();
    vi.restoreAllMocks();
    dismissToasts();
  });

  it("takes a Note of exactly 2,000 characters, once trimmed", async () => {
    const id = await addWorker("Yara Haddad");
    renderAt(`/workers/${id}`);
    await screen.findByRole("heading", { name: "Yara Haddad" });

    submitNote(` ${"y".repeat(2000)} `);

    const [note] = await notes();
    expect(note).toHaveTextContent("y".repeat(2000));
  });

  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])(
    "keeps the form and what was typed when %s, with an error toast",
    async (_, server) => {
      const id = await addWorker("Tomás Silva");
      renderAt(`/workers/${id}`, { server });
      await screen.findByRole("heading", { name: "Tomás Silva" });

      submitNote("Call back on Monday.");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t add the Note to Tomás Silva: something went wrong. Try again.",
      );
      expect(noteBox()).toHaveValue("Call back on Monday.");
      dismissToasts();
    },
  );
});

/** Only viewing the Worker `id`: no editing it. */
const viewerOf = (id: string): Grants => ({
  "app:worker": ["can_view"],
  [`worker:${id}`]: ["can_view"],
});

/** The Notes tab's action, run as a User with `grants`, adding `text`. */
function addAs(id: string, grants: Grants, text: string) {
  const context = requestContext(grants);
  const body = new FormData();
  body.set("name", "Someone");
  body.set("text", text);
  return notesAction({
    request: new Request(`http://worker.test/workers/${id}?index`, {
      method: "POST",
      body,
    }),
    params: { id },
    context,
  } as unknown as Parameters<typeof notesAction>[0]);
}

/** The Notes tab's loader, run alone, as `?_routes=` asks, with `grants`. */
function notesAs(id: string, grants: Grants) {
  return notesLoader({
    request: new Request(`http://worker.test/workers/${id}`),
    params: { id },
    context: requestContext(grants),
  } as unknown as Parameters<typeof notesLoader>[0]);
}

describe("the Notes tab's action", () => {
  it.each([
    ["a blank Note", " \t ", "Enter a Note"],
    [
      "one over 2,000 characters",
      "x".repeat(2_001),
      "Keep the Note to 2,000 characters or fewer",
    ],
  ])(
    "refuses %s with a 400, its error and what was typed",
    async (_, text, error) => {
      const id = await addWorker("Pia Lund");

      expect(await addAs(id, administratorGrants(), text)).toMatchObject({
        data: { errors: { text: error }, values: { text } },
        init: { status: 400 },
      });
      expect((await asAlice.listNotes(id)).notes).toEqual([]);
    },
  );
});

describe("a Note, once added", () => {
  it("isn't a Change: the Worker's version, last update and History stay as they were", async () => {
    const id = await addWorker("Ana Petrović");
    const audit = () =>
      db
        .selectFrom("workers")
        .select(["version", "updatedAt", "updatedBy"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow();
    const before = await audit();
    const changesBefore = await asAlice.listChanges(id);
    renderAt(`/workers/${id}`);
    await screen.findByRole("heading", { name: "Ana Petrović" });

    submitNote("Asked for a new ladder.");

    await notes();
    expect(await audit()).toEqual(before);
    expect(await asAlice.listChanges(id)).toEqual(changesBefore);
  });

  it("announces one Worker note added, naming the Note, its Author and the Worker by id, without its text", async () => {
    const id = await addWorker("Kofi Mensah");
    renderAt(`/workers/${id}`);
    await screen.findByRole("heading", { name: "Kofi Mensah" });
    publisher.published.length = 0;

    submitNote("Needs a new hard hat.");

    const [note] = await notes();
    expect(note).toHaveTextContent("Needs a new hard hat.");
    const [added] = (await asAlice.listNotes(id)).notes;
    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker note added",
        detail: { id: added.id, by: alice, worker: id },
      },
    ]);
  });

  it("announces nothing for a Note it refuses", async () => {
    const id = await addWorker("Lena Vogel");
    publisher.published.length = 0;

    await addAs(id, administratorGrants(), " ");
    await asAlice.archiveWorker(id);
    publisher.published.length = 0;
    await addAs(id, administratorGrants(), "Too late.");

    expect(publisher.published).toEqual([]);
  });

  it("keeps its Author's name and email as they were, after their email moves", async () => {
    const id = await addWorker("Jon Eriksen");
    const worker = await asAlice.findWorker(id);
    const jon = { id: "auth0|jon", name: "Jon Eriksen", email: worker!.email };
    const asJon = createWorkerData(db, jon, memoryPublisher(), fakeWriter());
    await addNote(asJon, id, "Back from leave.");

    await moveWorkerEmail(db, memoryPublisher(), fakeWriter(), {
      from: jon.email,
      to: "jon.eriksen@example.org",
    });

    expect((await asAlice.findWorker(id))!.email).toBe(
      "jon.eriksen@example.org",
    );
    const [note] = (await asAlice.listNotes(id)).notes;
    expect(note.by).toEqual(jon);
  });

  it("shows on a page already open when a Nudge comes", async () => {
    const id = await addWorker("Mei Chen");
    renderAt(`/workers/${id}`);
    await screen.findByRole("heading", { name: "Mei Chen" });
    expect(pane().getByText("No Notes yet")).toBeInTheDocument();
    await addNote(asBob, id, "Added in another tab.");

    fireEvent.click(screen.getByRole("button", { name: "Nudge" }));

    const [note] = await notes();
    expect(note).toHaveTextContent("Added in another tab.");
    expect(note).toHaveTextContent("Bob");
  });
});

describe("an Archived Worker's Notes", () => {
  it("stay readable, with no form", async () => {
    const id = await addWorker("Nils Berg");
    await addNote(asAlice, id, "Left for another firm.");
    await asAlice.archiveWorker(id);
    renderAt(`/workers/${id}`);

    const [note] = await notes();
    expect(note).toHaveTextContent("Left for another firm.");
    expect(pane().getByText("Archived")).toBeInTheDocument();
    expect(
      pane().queryByRole("textbox", { name: "Add a Note" }),
    ).not.toBeInTheDocument();
  });

  it("refuse a Note from a form opened before it was Archived, saying so", async () => {
    const id = await addWorker("Zofia Wójcik");
    renderAt(`/workers/${id}`);
    await screen.findByRole("heading", { name: "Zofia Wójcik" });
    await asBob.archiveWorker(id);

    submitNote("Too late.");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add the Note to Zofia Wójcik: it was Archived by someone else",
    );
    await waitFor(() =>
      expect(
        pane().queryByRole("textbox", { name: "Add a Note" }),
      ).not.toBeInTheDocument(),
    );
    expect(pane().getByText("Archived")).toBeInTheDocument();
    expect(pane().getByText("No Notes yet")).toBeInTheDocument();
    expect((await asAlice.listNotes(id)).notes).toEqual([]);
    dismissToasts();
  });
});

describe("who may read and add Notes", () => {
  it("shows a User who may only view the Worker its Notes, but no form", async () => {
    const id = await addWorker("Hana Sato");
    await addNote(asBob, id, "Fluent in Japanese.");
    renderAt(`/workers/${id}`, { grants: viewerOf(id) });

    const [note] = await notes();
    expect(note).toHaveTextContent("Fluent in Japanese.");
    expect(
      pane().queryByRole("textbox", { name: "Add a Note" }),
    ).not.toBeInTheDocument();
    expect(
      pane().queryByRole("button", { name: "Add Note" }),
    ).not.toBeInTheDocument();
  });

  it("refuses a Note from a User who may only view the Worker, adding nothing", async () => {
    const id = await addWorker("Omar Farouk");

    await expect(addAs(id, viewerOf(id), "Sneaked in.")).rejects.toMatchObject({
      init: { status: 403 },
    });
    expect((await asAlice.listNotes(id)).notes).toEqual([]);
  });

  it("lets a Worker read and add Notes about themself", async () => {
    const id = await addWorker("Eva Lind");
    renderAt(`/workers/${id}`, { grants: workerSelf(id) });
    await screen.findByRole("heading", { name: "Eva Lind" });

    submitNote("Off on Fridays.");

    const [note] = await notes();
    expect(note).toHaveTextContent("Off on Fridays.");
  });

  it("answers 404 from the action for an unknown id", async () => {
    await expect(
      addAs("01KH00000000000000000000ZZ", administratorGrants(), "Hello."),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("is Not found for a User who may not view the Worker", async () => {
    const id = await addWorker("Ivo Novak");
    await addNote(asAlice, id, "Secret.");

    await expect(notesAs(id, workerSelf("someone-else"))).rejects.toMatchObject(
      { init: { status: 404 } },
    );
    await expect(
      addAs(id, workerSelf("someone-else"), "Sneaked in."),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});
