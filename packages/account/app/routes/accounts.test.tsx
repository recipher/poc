import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts, findAccount } from "../data/accounts";
import Account, { loader as accountLoader } from "./account";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";
import { loader as redirectLoader } from "./accounts-redirect";

const acme = accounts.find((account) => account.name === "Acme Construction")!;

function renderAt(url: string) {
  const Stub = createRoutesStub([
    {
      Component: Accounts,
      loader: accountsLoader,
      children: [
        { index: true, Component: AccountsIndex },
        {
          path: "/accounts/:id",
          Component: Account,
          loader: accountLoader,
        },
      ],
    },
  ] as Parameters<typeof createRoutesStub>[0]);
  render(<Stub initialEntries={[url]} />);
}

describe("Accounts", () => {
  it("lists every account with nothing selected", async () => {
    renderAt("/");

    const list = await screen.findByRole("list");
    expect(within(list).getAllByRole("link")).toHaveLength(accounts.length);
    expect(
      screen.getByRole("heading", { name: "Accounts" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Select an account")).toBeInTheDocument();
  });

  it("shows the selected account beside the list, keeping the search", async () => {
    renderAt(`/accounts/${acme.id}?q=acme`);

    expect(
      await screen.findByRole("heading", { name: "Acme Construction" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Owned by Priya Shah")).toBeInTheDocument();
    expect(screen.getByText("11 Feb 2020")).toBeInTheDocument();

    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `/accounts/${acme.id}?q=acme`);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All accounts" })).toHaveAttribute(
      "href",
      "/?q=acme",
    );
  });

  it("says when nothing matches", async () => {
    renderAt("/?q=zzz");

    expect(
      await screen.findByText("No accounts match ‘zzz’."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("searches without losing the selection", async () => {
    renderAt(`/accounts/${acme.id}`);
    await screen.findByRole("heading", { name: "Acme Construction" });

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "estates" },
    });
    fireEvent.submit(screen.getByRole("search"));

    expect(await screen.findByText("Dunmore Estates")).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("link")).toHaveLength(
      1,
    );
    expect(
      screen.getByRole("heading", { name: "Acme Construction" }),
    ).toBeInTheDocument();
  });
});

describe("an account's loader", () => {
  it("responds 404 for an unknown account", () => {
    expect(() =>
      accountLoader({ params: { id: "nope" } } as Parameters<
        typeof accountLoader
      >[0]),
    ).toThrow(expect.objectContaining({ init: { status: 404 } }));
  });

  it("finds a known account", () => {
    expect(
      accountLoader({ params: { id: acme.id } } as Parameters<
        typeof accountLoader
      >[0]),
    ).toEqual({ account: findAccount(acme.id) });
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
