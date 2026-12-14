import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import {
  administratorGrants,
  type FakeAsker,
  fakeAsker,
  fakeWriter,
} from "@poc/fga/testing";
import { platform } from "@poc/fga";
import { render, screen, within } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { ownerOf } from "../test/fga";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, { loader as accountLoader } from "./account";
import AccountEdit, { loader as editLoader } from "./account-edit";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

const db = await testDb<DB>();

const user = {
  id: "auth0|tom",
  name: "Tom Hughes",
  email: "tomhughes@recipher.co.uk",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

const named = (name: string) =>
  accounts.find((account) => account.name === name)!;
const acme = named("Acme Construction");
const granite = named("Granite & Co");
const brightside = named("Brightside Homes");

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
          {
            path: "/accounts/:id/edit",
            Component: AccountEdit,
            loader: editLoader,
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    context,
  );
  render(<Stub initialEntries={[url]} />);
}

/** The left pane: the Account's profile, where the list would be. */
const profile = async () =>
  within(await screen.findByRole("complementary", { name: "Account" }));

/** Nothing of the list: no list, search, Add or way back to it. */
function expectNoList() {
  expect(
    screen.queryByRole("region", { name: "Accounts" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Add" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "All accounts" }),
  ).not.toBeInTheDocument();
}

describe("an Account Owner of one Account", () => {
  it("gets its profile on the left and its tabs on the right", async () => {
    renderAt(`/accounts/${brightside.id}`, fakeAsker(ownerOf(brightside.id)));

    const left = await profile();
    expect(
      left.getByRole("heading", { level: 1, name: "Brightside Homes" }),
    ).toBeInTheDocument();
    expect(
      left.getByText(`Owned by ${brightside.ownerEmail}`),
    ).toBeInTheDocument();
    expect(left.getByText("Seats")).toBeInTheDocument();
    expect(left.getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/accounts/${brightside.id}/edit`,
    );
    expect(left.queryByRole("navigation")).not.toBeInTheDocument();

    const tabs = screen.getByRole("navigation", { name: "Account" });
    expect(left.queryByText("Workers")).not.toBeInTheDocument();
    expect(within(tabs).getByRole("link", { name: "Workers" })).toBeVisible();
    expectNoList();
  });

  it("keeps the profile on the left while editing it", async () => {
    renderAt(
      `/accounts/${brightside.id}/edit`,
      fakeAsker(ownerOf(brightside.id)),
    );

    const left = await profile();
    expect(
      left.getByRole("heading", { level: 1, name: "Brightside Homes" }),
    ).toBeInTheDocument();
    expect(left.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Edit Brightside Homes" }),
    ).toBeInTheDocument();
    expect(left.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
    expectNoList();
  });
});

describe("an Account Owner of two Accounts", () => {
  it("gets the list beside the one open", async () => {
    renderAt(
      `/accounts/${granite.id}`,
      fakeAsker(ownerOf(acme.id, granite.id)),
    );

    expect(
      await screen.findByRole("region", { name: "Accounts" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Granite & Co" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Account" }),
    ).not.toBeInTheDocument();
  });
});

describe("an Administrator who owns one Account", () => {
  it("gets the list", async () => {
    const grants = administratorGrants();
    renderAt(
      `/accounts/${brightside.id}`,
      fakeAsker({ ...ownerOf(brightside.id), [platform]: grants[platform]! }),
    );

    expect(
      await screen.findByRole("region", { name: "Accounts" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Account" }),
    ).not.toBeInTheDocument();
  });
});
