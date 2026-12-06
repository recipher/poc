import { memoryPublisher } from "@poc/events/server";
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

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, {
  action as accountAction,
  loader as accountLoader,
} from "./account";
import AccountDetails from "./account-details";
import AccountEdit, {
  action as editAction,
  loader as editLoader,
} from "./account-edit";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// Archiving writes, so it gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
};
const data = createAccountData(db, user, memoryPublisher());

const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  return context;
}

function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        Component: Accounts,
        loader: accountsLoader,
        children: [
          { index: true, Component: AccountsIndex },
          {
            path: "/accounts/:id",
            Component: Account,
            loader: accountLoader,
            action: accountAction,
            children: [{ index: true, Component: AccountDetails }],
          },
          {
            path: "/accounts/:id/edit",
            Component: AccountEdit,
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

const pane = () => screen.getByRole("region", { name: "Selected account" });
const list = () => screen.getByRole("region", { name: "Accounts" });
const listed = () =>
  within(list())
    .queryAllByRole("listitem")
    .map((item) => item.textContent);

describe("archiving an Account", () => {
  it("asks to confirm, then shows it Archived, read-only and gone from the list", async () => {
    const cobalt = seeded("Cobalt Facilities");
    renderAt(`/accounts/${cobalt.id}`);
    await screen.findByRole("heading", { name: "Cobalt Facilities" });
    expect(listed().join()).toContain("Cobalt Facilities");

    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Cobalt Facilities?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();

    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );

    // While the dialog is open, the rest of the page is hidden from queries.
    await waitFor(() =>
      expect(within(pane()).getByText("Archived")).toBeInTheDocument(),
    );
    expect(
      within(pane()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(
      within(pane()).queryByRole("link", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      within(pane()).queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(listed().join()).not.toContain("Cobalt Facilities"),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("showing archived Accounts", () => {
  it("lists only Archived Accounts behind Show archived, and searches them", async () => {
    await data.archiveAccount(seeded("Dunmore Estates").id);
    await data.archiveAccount(seeded("Evergreen Maintenance").id);
    renderAt("/");
    await screen.findByRole("heading", { name: "Accounts" });

    const show = within(list()).getByRole("link", { name: "Show archived" });
    expect(show).toHaveAttribute("href", "/?archived");
    fireEvent.click(show);

    await waitFor(() =>
      expect(listed().join()).not.toContain("Acme Construction"),
    );
    expect(listed().join()).toContain("Dunmore Estates");
    expect(listed().join()).toContain("Evergreen Maintenance");
    expect(
      within(list()).getByRole("link", { name: /Dunmore Estates/ }),
    ).toHaveAttribute(
      "href",
      `/accounts/${seeded("Dunmore Estates").id}?archived`,
    );

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "estates" },
    });
    fireEvent.submit(screen.getByRole("search"));

    await waitFor(() => expect(listed()).toHaveLength(1));
    expect(listed()[0]).toContain("Dunmore Estates");
    expect(
      within(list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/?q=estates");
  });

  it("says when no Archived Account matches", async () => {
    renderAt("/?q=zzz&archived");

    expect(
      (await screen.findByText("zzz", { selector: "strong" })).closest("p"),
    ).toHaveTextContent(/^No archived accounts match zzz\.$/);
  });
});

describe("restoring an Account", () => {
  it("restores it without asking, back into the list and editable", async () => {
    const fairway = seeded("Fairway Lettings");
    await data.archiveAccount(fairway.id);
    renderAt(`/accounts/${fairway.id}`);
    await screen.findByRole("heading", { name: "Fairway Lettings" });
    expect(listed().join()).not.toContain("Fairway Lettings");

    fireEvent.click(within(pane()).getByRole("button", { name: "Restore" }));

    await waitFor(() => expect(listed().join()).toContain("Fairway Lettings"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Edit" }),
    ).toBeInTheDocument();
  });
});

describe("an Archived Account's edit URL", () => {
  const granite = seeded("Granite & Co");

  it("redirects to its detail page, keeping the search", async () => {
    await data.archiveAccount(granite.id);
    renderAt(`/accounts/${granite.id}/edit?q=g`);

    expect(
      await screen.findByRole("heading", { name: "Granite & Co" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Edit Granite & Co" }),
    ).not.toBeInTheDocument();
  });

  it("redirects a save to its detail page without editing", async () => {
    await data.archiveAccount(granite.id);

    const { id, ...fields } = granite;
    const form = new URLSearchParams({
      ...fields,
      name: "Granite Renamed",
      ownerEmail: "lucy@x.test",
      seats: String(fields.seats),
    });

    const response = await editAction({
      request: new Request(`http://localhost/accounts/${id}/edit?q=g`, {
        method: "POST",
        body: form,
      }),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe(
      `/accounts/${id}?q=g`,
    );
    expect(await data.findAccount(id)).toMatchObject({ name: "Granite & Co" });
  });
});
