import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
  networkFailure,
  serverError,
  withServer,
} from "@poc/ui/react-router.testing";
import { findToast } from "@poc/ui/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AccountInput } from "../data/account-input.server";
import {
  accountDataContext,
  createAccountData,
  moveEmail,
} from "../data/accounts.server";
import { accountTeamMemberOf, ownerOf } from "../test/fga";
import { TestRoot } from "../test/test-root";
import Account, { loader as accountLoader } from "./account";
import AccountNotes, {
  action as notesAction,
  clientAction as notesClientAction,
  loader as notesLoader,
} from "./account-notes";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests add Accounts and Notes, so they get their own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

const publisher = memoryPublisher();
const asAlice = createAccountData(db, alice, publisher, fakeWriter());
const asBob = createAccountData(db, bob, memoryPublisher(), fakeWriter());

const juniper: AccountInput = {
  name: "Juniper Builds",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Trial",
  country: "IE",
  region: null,
  customerSince: "2026-02-02",
  seats: 5,
};

let added = 0;

/** Adds an Account, by Alice, and resolves to its id. */
async function addAccount(input: Partial<AccountInput> = {}) {
  added += 1;
  const account = await asAlice.addAccount({
    ...juniper,
    name: `Juniper ${added}`,
    ...input,
  });
  if (!account.ok) throw new Error("Couldn't add the Account");
  return account.value.id;
}

/** Adds a Note to the Account `id`, as `data`'s User. */
async function addNote(id: string, text: string, data = asAlice) {
  const note = await data.addNote(id, { text });
  if (!note.ok) throw new Error(`Couldn't add the Note: ${note.failure}`);
  return note.value;
}

/** A request's context for a User asking FGA with `grants`. */
function requestContext(grants?: Grants) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, asAlice);
  return withFga(context, grants);
}

/**
 * Renders the App at `url`, as an Administrator unless given `grants`.
 * `server`, if given, answers the Notes tab's server action in place of the
 * real one.
 */
function renderAt(
  url: string,
  { grants, server }: { grants?: Grants; server?: () => never } = {},
) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          {
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/:id",
                Component: Account,
                loader: accountLoader,
                children: [
                  {
                    path: "notes",
                    Component: AccountNotes,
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

const pane = () =>
  within(screen.getByRole("region", { name: "Selected Account" }));

/** Each Note shown, top to bottom. */
async function notes() {
  const list = await screen.findByRole("list", { name: "Notes" });
  return within(list).getAllByRole("listitem");
}

/** A Note's Author, then its text. */
const shown = (note: HTMLElement) => [
  note.querySelector("span")!.textContent,
  note.querySelector("p")!.textContent,
];

describe("an Account's Notes tab", () => {
  it("lists its Notes newest first, each with its Author and when it was written", async () => {
    const id = await addAccount();
    await addNote(id, "Signed the renewal.");
    await addNote(id, "Wants a call\nnext Tuesday.", asBob);
    renderAt(`/accounts/${id}/notes`);

    const [newest, oldest] = await notes();
    expect([newest, oldest].map(shown)).toEqual([
      ["Bob", "Wants a call\nnext Tuesday."],
      ["Alice", "Signed the renewal."],
    ]);
    const time = newest.querySelector("time")!;
    expect(time).toHaveAttribute(
      "dateTime",
      expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    );
    expect(time).toHaveAttribute("title", expect.stringMatching(/\d{4}/));
    expect(time.textContent).toMatch(/now|second|minute/);
  });

  it("shows a Note as plain text, interpreting nothing", async () => {
    const id = await addAccount();
    await addNote(id, "<b>Not bold</b> **nor this**");
    renderAt(`/accounts/${id}/notes`);

    const [note] = await notes();
    expect(shown(note)[1]).toBe("<b>Not bold</b> **nor this**");
    expect(note.querySelector("b")).toBeNull();
  });

  it("says “No Notes yet” when there are none", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/notes`);

    // Nothing to interrupt a screen reader for.
    expect(await screen.findByText("No Notes yet")).toBeInTheDocument();
    expect(pane().queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("list", { name: "Notes" })).toBeNull();
  });
});

describe("the Notes tab's pages", () => {
  const pager = () =>
    within(pane().getByRole("navigation", { name: "Notes pages" }));

  it("shows 10 Notes, then the next page from notes-page, keeping the list's search", async () => {
    const id = await addAccount();
    for (let n = 1; n <= 12; n++) await addNote(id, `Note ${n}`);
    renderAt(`/accounts/${id}/notes?q=juniper`);

    expect((await notes()).map((note) => shown(note)[1])).toEqual(
      Array.from({ length: 10 }, (_, n) => `Note ${12 - n}`),
    );
    expect(pager().getByText("1 to 10 of 12")).toBeInTheDocument();
    const next = pager().getByRole("link", { name: "Next page" });
    expect(next).toHaveAttribute(
      "href",
      `/accounts/${id}/notes?q=juniper&notes-page=2`,
    );

    fireEvent.click(next);

    await waitFor(() =>
      expect(pager().getByText("11 to 12 of 12")).toBeInTheDocument(),
    );
    expect((await notes()).map((note) => shown(note)[1])).toEqual([
      "Note 2",
      "Note 1",
    ]);
  });

  it("shows the last page for one past the end", async () => {
    const id = await addAccount();
    for (let n = 1; n <= 11; n++) await addNote(id, `Note ${n}`);
    renderAt(`/accounts/${id}/notes?notes-page=9`);

    expect(await notes()).toHaveLength(1);
    expect(pager().getByText("11 to 11 of 11")).toBeInTheDocument();
  });
});

// The whole screen: an Owner of one Account sees it without the list's pane.
const noteForm = () => screen.queryByRole("textbox", { name: "Add a Note" });
const noteField = () => screen.getByRole("textbox", { name: "Add a Note" });
const write = (text: string) =>
  fireEvent.change(noteField(), { target: { value: text } });
const addIt = () =>
  fireEvent.click(screen.getByRole("button", { name: "Add Note" }));

describe("adding a Note", () => {
  it("shows it at the top, by the User, and clears the form, with a toast", async () => {
    const id = await addAccount();
    await addNote(id, "Older.", asBob);
    renderAt(`/accounts/${id}/notes`);
    await notes();

    write("  Agreed a discount\nfor next year.  ");
    addIt();

    await waitFor(async () =>
      expect((await notes()).map(shown)).toEqual([
        ["Alice", "Agreed a discount\nfor next year."],
        ["Bob", "Older."],
      ]),
    );
    expect(noteField()).toHaveValue("");
    expect(await findToast("status")).toHaveTextContent(/^Added the Note to /);
  });

  it("lands on the first page, the new Note on top, when added from a later one", async () => {
    const id = await addAccount();
    for (let n = 1; n <= 11; n++) await addNote(id, `Note ${n}`);
    renderAt(`/accounts/${id}/notes?q=juniper&notes-page=2`);
    expect((await notes()).map((note) => shown(note)[1])).toEqual(["Note 1"]);

    write("The newest.");
    addIt();

    await waitFor(() =>
      expect(pane().getByText("1 to 10 of 12")).toBeInTheDocument(),
    );
    expect((await notes()).map((note) => shown(note)[1])).toEqual([
      "The newest.",
      ...Array.from({ length: 9 }, (_, n) => `Note ${11 - n}`),
    ]);
    expect(noteField()).toHaveValue("");
    expect(
      within(pane().getByRole("navigation", { name: "Notes pages" })).getByRole(
        "link",
        { name: "Next page" },
      ),
    ).toHaveAttribute("href", `/accounts/${id}/notes?q=juniper&notes-page=2`);
  });

  it("shows a Note added elsewhere on a Nudge, keeping what the User is typing", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/notes`);
    await screen.findByText("No Notes yet");
    write("Half written");

    await addNote(id, "From another tab.", asBob);
    fireEvent.click(screen.getByRole("button", { name: "Nudge" }));

    expect((await notes()).map(shown)).toEqual([["Bob", "From another tab."]]);
    expect(noteField()).toHaveValue("Half written");
  });

  it("announces one Account note added, naming the Note, its Author and the Account by id, without its text", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/notes`);
    await screen.findByText("No Notes yet");
    publisher.published.length = 0;

    write("Renewal call booked.");
    addIt();

    expect((await notes()).map(shown)).toEqual([
      ["Alice", "Renewal call booked."],
    ]);
    const [added] = (await asAlice.listNotes(id)).notes;
    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account note added",
        detail: { id: added.id, by: alice, account: id },
      },
    ]);
  });

  it("announces nothing for a Note it refuses", async () => {
    const id = await addAccount();
    publisher.published.length = 0;

    await post(id, " ");
    await asAlice.archiveAccount(id);
    publisher.published.length = 0;
    await post(id, "Too late.");

    expect(publisher.published).toEqual([]);
  });

  it("adds the first Note to an empty tab", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/notes`);
    await screen.findByText("No Notes yet");

    write("The first.");
    addIt();

    expect((await notes()).map(shown)).toEqual([["Alice", "The first."]]);
    expect(screen.queryByText("No Notes yet")).toBeNull();
  });

  it.each([
    ["blank", "   ", "Enter a Note"],
    [
      "over 2,000 characters",
      "x".repeat(2_001),
      "Keep the Note to 2,000 characters or fewer",
    ],
  ])(
    "refuses a %s Note by the field, keeping what was typed",
    async (_, text, error) => {
      const id = await addAccount();
      renderAt(`/accounts/${id}/notes`);
      await screen.findByText("No Notes yet");

      write(text);
      addIt();

      expect(await pane().findByText(error)).toBeInTheDocument();
      expect(noteField()).toHaveAttribute("aria-invalid", "true");
      expect(noteField()).toHaveValue(text);
      expect((await asAlice.listNotes(id)).notes).toEqual([]);
    },
  );

  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])("keeps what was typed when %s, with an error toast", async (_, server) => {
    const id = await addAccount({ name: "Larch Lane" });
    renderAt(`/accounts/${id}/notes`, { server });
    await screen.findByText("No Notes yet");

    write("Call back.");
    addIt();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add the Note to Larch Lane: something went wrong. Try again.",
    );
    expect(noteField()).toHaveValue("Call back.");
  });
});

/** The Notes tab's action, posting `text`, for a User asking FGA with `grants`. */
const post = (id: string, text: string, grants?: Grants) =>
  notesAction({
    request: new Request(`http://account.test/accounts/${id}/notes`, {
      method: "POST",
      body: new URLSearchParams({ name: "Juniper", text }),
    }),
    params: { id },
    context: requestContext(grants),
  } as unknown as Parameters<typeof notesAction>[0]);

describe("the Notes tab's action", () => {
  it.each([
    ["a blank Note", " \n ", "Enter a Note"],
    [
      "one over 2,000 characters",
      "x".repeat(2_001),
      "Keep the Note to 2,000 characters or fewer",
    ],
  ])(
    "refuses %s with a 400, its error and what was typed",
    async (_, text, error) => {
      const id = await addAccount();

      expect(await post(id, text)).toMatchObject({
        data: { errors: { text: error }, values: { text } },
        init: { status: 400 },
      });
      expect((await asAlice.listNotes(id)).notes).toEqual([]);
    },
  );

  it("keeps a Note of exactly 2,000 characters, trimmed, then shows the first page", async () => {
    const id = await addAccount();
    const text = "x".repeat(2_000);

    const added = (await post(id, `  ${text}  `)) as Response;
    expect(added.status).toBe(302);
    expect(added.headers.get("Location")).toBe(`/accounts/${id}/notes`);
    expect(
      (await asAlice.listNotes(id)).notes.map((note) => note.text),
    ).toEqual([text]);
  });

  it("responds 404 for an unknown Account", async () => {
    await expect(
      post("01KH00000000000000000000AA", "Hello."),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});

describe("who may read and add Notes", () => {
  it.each([
    ["an Owner", ownerOf],
    ["an Account team member who covers it", accountTeamMemberOf],
  ])("lets %s, with can_edit, add one", async (_, grantsOn) => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/notes`, { grants: grantsOn(id) });
    await screen.findByText("No Notes yet");

    write("From the form.");
    addIt();

    expect((await notes()).map(shown)).toEqual([["Alice", "From the form."]]);
  });

  it("shows a User with only can_view the Notes, but no form, and refuses their Note", async () => {
    const id = await addAccount();
    await addNote(id, "Readable.");
    const viewer: Grants = {
      "app:account": ["can_view"],
      [`account:${id}`]: ["can_view"],
    };
    renderAt(`/accounts/${id}/notes`, { grants: viewer });

    expect((await notes()).map(shown)).toEqual([["Alice", "Readable."]]);
    expect(noteForm()).toBeNull();
    await expect(post(id, "Sneaky.", viewer)).rejects.toMatchObject({
      init: { status: 403 },
    });
    expect((await asAlice.listNotes(id)).notes).toHaveLength(1);
  });

  it("keeps an Account's Notes from a User who can't see it: Not found, from the loader and the action", async () => {
    const id = await addAccount();
    await addNote(id, "Private.");
    const other = ownerOf("01KH00000000000000000000AA");

    await expect(
      notesLoader({
        request: new Request(`http://account.test/accounts/${id}/notes`),
        params: { id },
        context: requestContext(other),
      } as unknown as Parameters<typeof notesLoader>[0]),
    ).rejects.toMatchObject({ init: { status: 404 } });
    await expect(post(id, "Sneaky.", other)).rejects.toMatchObject({
      init: { status: 404 },
    });
  });
});

describe("an Archived Account's Notes", () => {
  it("stay readable, with no form", async () => {
    const id = await addAccount();
    await addNote(id, "Before it was Archived.");
    await asAlice.archiveAccount(id);
    renderAt(`/accounts/${id}/notes`);

    expect((await notes()).map(shown)).toEqual([
      ["Alice", "Before it was Archived."],
    ]);
    expect(noteForm()).toBeNull();
  });

  it("refuse a Note from a form opened before it was Archived, saying so, and drop the form", async () => {
    const id = await addAccount({ name: "Moss Lane" });
    renderAt(`/accounts/${id}/notes`);
    await screen.findByText("No Notes yet");

    // Someone else Archives it while the User types.
    await asAlice.archiveAccount(id);
    write("Too late.");
    addIt();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add the Note to Moss Lane: it was Archived by someone else",
    );
    await waitFor(() => expect(noteForm()).toBeNull());
    expect(screen.getByText("No Notes yet")).toBeInTheDocument();
    expect((await asAlice.listNotes(id)).notes).toEqual([]);
  });
});

describe("a Note", () => {
  it("is not a Change: no History, and the Account's version and last change stay as they were", async () => {
    const id = await addAccount();
    const before = await accountRow(id);
    const { changes } = await asAlice.listChanges(id);

    await addNote(id, "Not a Change.", asBob);

    expect(await accountRow(id)).toEqual(before);
    expect((await asAlice.listChanges(id)).changes).toEqual(changes);
  });

  it("keeps its Author as they were when they wrote it, after the Owner's email moves", async () => {
    const id = await addAccount({ ownerEmail: "wren@old.test" });
    const wren = {
      id: "auth0|wren",
      name: "Wren",
      email: "wren@old.test",
    };
    const asWren = createAccountData(db, wren, memoryPublisher(), fakeWriter());
    await addNote(id, "From Wren.", asWren);

    await moveEmail(db, memoryPublisher(), fakeWriter(), {
      from: "wren@old.test",
      to: "wren@new.test",
    });

    expect((await asAlice.findAccount(id))?.ownerEmail).toBe("wren@new.test");
    expect((await asAlice.listNotes(id)).notes.map((note) => note.by)).toEqual([
      wren,
    ]);
  });
});

/** The Account's row, with what a Change would bump. */
const accountRow = (id: string) =>
  db
    .selectFrom("accounts")
    .select(["version", "updatedAt", "updatedBy"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
