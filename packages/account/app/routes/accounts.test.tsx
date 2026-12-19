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
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, { loader as accountLoader } from "./account";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";
import { loader as redirectLoader } from "./accounts-redirect";

const db = await testDb<DB>();

const acme = accounts.find((account) => account.name === "Acme Construction")!;

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** A request's context, as the root middleware leaves it, for an Administrator. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(
    accountDataContext,
    createAccountData(db, user, memoryPublisher(), fakeWriter()),
  );
  return withFga(context);
}

function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: Accounts,
        loader: accountsLoader,
        children: [
          { index: true, Component: AccountsIndex },
          {
            path: "/accounts/:id",
            Component: Account,
            loader: accountLoader,
            children: [
              { index: true, Component: AccountWorkers, loader: workersLoader },
              { path: "notes", Component: AccountNotes, loader: notesLoader },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

/** The list of Accounts, beside the selected Account's page. */
const accountsList = () =>
  within(screen.getByRole("region", { name: "Accounts" })).getByRole("list");

describe("Accounts", () => {
  it("lists every account with nothing selected", async () => {
    renderAt("/");

    const list = await screen.findByRole("list");
    expect(within(list).getAllByRole("link")).toHaveLength(accounts.length);
    expect(
      screen.getByRole("heading", { level: 1, name: "Account" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Accounts" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Select an account")).toBeInTheDocument();
  });

  it("leads each account's row with its country's flag", async () => {
    renderAt("/");

    const list = await screen.findByRole("list");
    for (const [name, country] of [
      ["Acme Construction", "United Kingdom"],
      ["Brightside Homes", "United States"],
      ["Cobalt Facilities", "Germany"],
      ["Dunmore Estates", "South Africa"],
      ["Evergreen Maintenance", "Japan"],
      ["Fairway Lettings", "India"],
      ["Granite & Co", "Australia"],
      ["Harbour Property Group", "Brazil"],
    ]) {
      const row = within(list).getByText(name).closest("a")!;
      expect(
        await within(row).findByRole("img", { name: country }),
      ).toBeInTheDocument();
      expect(row).toHaveAccessibleName(new RegExp(`^${country}\\s*${name}`));
    }
  });

  it("shows the selected account beside the list, keeping the search", async () => {
    renderAt(`/accounts/${acme.id}?q=acme`);

    expect(
      await screen.findByRole("heading", { name: "Acme Construction" }),
    ).toBeInTheDocument();
    // Its Owner's email, and never the old owner name.
    expect(
      screen.getByText("Owned by priyashah@recipher.co.uk"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Priya Shah/)).not.toBeInTheDocument();
    expect(screen.getByText("Customer since")).toBeInTheDocument();
    expect(screen.getByText("11 Feb 2020")).toBeInTheDocument();

    const links = within(accountsList()).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `/accounts/${acme.id}?q=acme`);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All accounts" })).toHaveAttribute(
      "href",
      "/?q=acme",
    ); // On the name's line, as one row, not above the header.
    expect(
      screen.getByRole("link", { name: "All accounts" }).parentElement,
    ).toBe(
      screen.getByRole("heading", { level: 2 }).parentElement?.parentElement,
    );
  });

  it("shows the account's Region and country by name as its Country, its flag left unannounced", async () => {
    renderAt(`/accounts/${acme.id}`);

    const details = await screen.findByRole("article");
    const country = within(details).getByText("Country");
    expect(country.tagName).toBe("DT");
    const value = country.nextElementSibling as HTMLElement;
    expect(value).toHaveTextContent(/^England, United Kingdom$/);
    await waitFor(() =>
      expect(value.querySelector('[data-slot="flag"]')).toBeInTheDocument(),
    );
    expect(within(value).queryByRole("img")).not.toBeInTheDocument();
  });

  it("says when nothing matches", async () => {
    renderAt("/?q=zzz");

    expect(
      (await screen.findByText("zzz", { selector: "strong" })).closest("p"),
    ).toHaveTextContent(/^No accounts match zzz\.$/);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("searches without losing the selection", async () => {
    renderAt(`/accounts/${acme.id}`);
    await screen.findByRole("heading", { name: "Acme Construction" });

    expect(screen.getByRole("searchbox")).toHaveAttribute(
      "placeholder",
      "Name or owner email",
    );
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "estates" },
    });
    fireEvent.submit(screen.getByRole("search"));

    // Dunmore Estates is in the list before the search too.
    await waitFor(() =>
      expect(within(accountsList()).getAllByRole("link")).toHaveLength(1),
    );
    expect(
      within(accountsList()).getByText("Dunmore Estates"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Acme Construction" }),
    ).toBeInTheDocument();
  });
});

describe("an account's loader", () => {
  const load = (id: string) =>
    accountLoader({
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof accountLoader>[0]);

  it("responds 404 for an unknown account", async () => {
    await expect(load("nope")).rejects.toEqual(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });

  it("finds a known account", async () => {
    expect(await load(acme.id)).toEqual({
      account: { ...acme, archived: false },
      may: {
        can_edit: true,
        can_archive: true,
        can_change_owner: true,
        can_view_workers: true,
      },
    });
  });
});

describe("/accounts", () => {
  it("redirects to the list, keeping the search", () => {
    const response = redirectLoader({
      request: new Request("http://account.test/accounts?q=acme"),
    } as Parameters<typeof redirectLoader>[0]);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?q=acme");
  });
});
