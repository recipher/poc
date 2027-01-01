import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import {
  administratorGrants,
  type FakeAsker,
  fakeAsker,
  fakeWriter,
} from "@poc/fga/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { ownerOf } from "../test/fga";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, { loader as accountLoader } from "./account";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// Some cases add and Archive Accounts, so these get their own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|priya",
  name: "Priya Shah",
  email: "priyashah@recipher.co.uk",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

const named = (name: string) =>
  accounts.find((account) => account.name === name)!;
const acme = named("Acme Construction");
const granite = named("Granite & Co");
const brightside = named("Brightside Homes");

/** An asker for the Account Owner of the Accounts with `ids`. */
const asOwnerOf = (...ids: string[]) => fakeAsker(ownerOf(...ids));

function renderAt(url: string, asker: FakeAsker) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  context.set(fgaContext, asker);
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
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    context,
  );
  render(<Stub initialEntries={[url]} />);
}

const list = () => within(screen.getByRole("region", { name: "Accounts" }));
/** The list's region, once it shows. */
const shown = async () =>
  within(await screen.findByRole("region", { name: "Accounts" }));
/** The listed Accounts' names, once they show. */
const names = async () => {
  // The rows, after the chips of any filter in use.
  const lists = await (await shown()).findAllByRole("list");
  const rows = within(lists.at(-1)!).getAllByRole("link");
  return rows.map((row) => row.querySelector(".font-medium")!.textContent);
};

describe("the Accounts list, for an Administrator", () => {
  it("lists every Account", async () => {
    renderAt("/", fakeAsker(administratorGrants()));

    expect(await screen.findByText("Choose an Account")).toBeInTheDocument();
    expect(await names()).toHaveLength(accounts.length);
  });
});

describe("the Accounts list, for an Account Owner of two Accounts", () => {
  it("lists only theirs, on one page", async () => {
    renderAt("/", asOwnerOf(acme.id, granite.id));

    expect(await names()).toEqual(["Acme Construction", "Granite & Co"]);
    expect(list().getByText("1 to 2 of 2")).toBeInTheDocument();
  });

  it("pages only theirs", async () => {
    renderAt("/?size=1&page=2", asOwnerOf(acme.id, granite.id));

    expect(await names()).toEqual(["Granite & Co"]);
    expect(list().getByText("2 to 2 of 2")).toBeInTheDocument();
  });

  it("searches only theirs", async () => {
    renderAt("/?q=brightside", asOwnerOf(acme.id, granite.id));

    expect(
      await (await shown()).findByText("No Accounts match"),
    ).toBeInTheDocument();
    expect(
      list().getByText("You searched for “brightside”."),
    ).toBeInTheDocument();

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "granite" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(async () => expect(await names()).toEqual(["Granite & Co"]));
  });

  it("shows only their Archived ones behind Show Archived", async () => {
    const added = await data.addAccount({
      name: "Priya’s Old Firm",
      ownerEmail: user.email,
      plan: "Team",
      status: "Active",
      country: "GB",
      region: null,
      customerSince: "2026-02-02",
      seats: 5,
    });
    if (!added.ok) throw new Error("not added");
    await data.archiveAccount(added.value.id);

    renderAt("/?archived", asOwnerOf(acme.id, added.value.id));

    expect(await names()).toEqual(["Priya’s Old Firm"]);
  });

  it("still opens one of theirs beside the list", async () => {
    renderAt(`/accounts/${granite.id}`, asOwnerOf(acme.id, granite.id));

    expect(
      await screen.findByRole("heading", { name: "Granite & Co" }),
    ).toBeInTheDocument();
    expect(await names()).toEqual(["Acme Construction", "Granite & Co"]);
  });
});

describe("the Accounts list, for an Account Owner of one Account", () => {
  it("goes straight to it", async () => {
    renderAt("/", asOwnerOf(brightside.id));

    expect(
      await screen.findByRole("heading", { name: "Brightside Homes" }),
    ).toBeInTheDocument();
  });

  it("goes straight to it when it’s Archived", async () => {
    const added = await data.addAccount({
      name: "Lone Archived Ltd",
      ownerEmail: "lone@x.test",
      plan: "Team",
      status: "Active",
      country: "GB",
      region: null,
      customerSince: "2026-02-02",
      seats: 5,
    });
    if (!added.ok) throw new Error("not added");
    await data.archiveAccount(added.value.id);

    renderAt("/", asOwnerOf(added.value.id));

    expect(
      await screen.findByRole("heading", { name: "Lone Archived Ltd" }),
    ).toBeInTheDocument();
  });
});

describe("the Accounts list, when FGA doesn’t answer", () => {
  it("lists nothing and offers a retry", async () => {
    const asker = asOwnerOf(acme.id, granite.id);
    asker.unavailable = true;
    renderAt("/", asker);

    expect(
      await (await shown()).findByText("Couldn’t load Accounts"),
    ).toBeInTheDocument();
    expect(list().queryByRole("list")).not.toBeInTheDocument();

    asker.unavailable = false;
    fireEvent.click(list().getByRole("button", { name: "Try again" }));

    await waitFor(async () =>
      expect(await names()).toEqual(["Acme Construction", "Granite & Co"]),
    );
  });
});
