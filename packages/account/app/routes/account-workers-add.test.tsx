import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, type Grants, fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { render, screen, within } from "@testing-library/react";
import { createRoutesStub, Outlet, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import { ownerOf } from "../test/fga";
import Account, { loader as accountLoader } from "./account";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests add an Account with no Workers, so they get their own database.
const db = await testDb<DB>();

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());

const shell = "https://shell.example";
const brightside = accounts.find(
  (account) => account.name === "Brightside Homes",
)!;

// An Account with no Workers.
const added = await data.addAccount({
  name: "Empty Builds",
  ownerEmail: "tomhughes@recipher.co.uk",
  plan: "Team",
  status: "Active",
  country: "GB",
  region: null,
  customerSince: "2026-02-02",
  seats: 5,
});
if (!added.ok) throw new Error("Couldn't add Empty Builds");
const empty = added.value;

/** Renders the Account `id`'s Workers tab for a User asking FGA with `grants`. */
function renderTab(id: string, grants: Grants) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin: shell }),
        Component: () => <Outlet />,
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
                    index: true,
                    Component: AccountWorkers,
                    loader: workersLoader,
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    withFga(context, grants),
  );
  render(<Stub initialEntries={[`/accounts/${id}`]} />);
}

/** The Workers tab's Add, once the tab has loaded. */
const add = () => screen.findByRole("link", { name: "Add Worker" });
const newWorkerFor = (id: string) =>
  `${shell}/worker/workers/new?account=${id}`;

describe("the Workers tab's Add", () => {
  it("opens Worker's new Worker form through the Shell, with the Account filled in", async () => {
    renderTab(brightside.id, ownerOf(brightside.id, empty.id));

    expect(await add()).toHaveAttribute("href", newWorkerFor(brightside.id));
  });

  it("sits under the paging", async () => {
    renderTab(brightside.id, ownerOf(brightside.id, empty.id));
    const link = await add();

    const pager = screen.getByRole("navigation", { name: "Workers pages" });
    expect(
      pager.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows on an Account with no Workers, so its Owner can add the first", async () => {
    renderTab(empty.id, ownerOf(brightside.id, empty.id));

    expect(await screen.findByText("No Workers yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a Worker" })).toHaveAttribute(
      "href",
      newWorkerFor(empty.id),
    );
  });

  it("shows for an Administrator", async () => {
    renderTab(brightside.id, administratorGrants());

    expect(await add()).toHaveAttribute("href", newWorkerFor(brightside.id));
  });

  it("is missing without can_add_worker on the Account", async () => {
    renderTab(brightside.id, {
      "app:account": ["can_view"],
      [`account:${brightside.id}`]: ["can_view", "can_view_workers"],
    });

    const list = await screen.findByRole("list", { name: "Workers" });
    expect(within(list).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("link", { name: "Add Worker" }),
    ).not.toBeInTheDocument();
  });
});
