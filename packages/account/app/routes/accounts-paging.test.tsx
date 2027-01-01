import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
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
import type { AccountInput } from "../data/account-input.server";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, {
  action as accountAction,
  loader as accountLoader,
} from "./account";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import AccountEdit, {
  action as editAction,
  loader as editLoader,
} from "./account-edit";
import AccountNew, { action as newAction } from "./account-new";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// Some cases add and Archive Accounts, so paging gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

const acme = accounts.find((account) => account.name === "Acme Construction")!;

/** A request's context, as the root middleware leaves it, for an Administrator. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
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
            path: "/accounts/new",
            Component: AccountNew,
            action: newAction,
          },
          {
            path: "/accounts/:id",
            Component: Account,
            loader: accountLoader,
            action: accountAction,
            children: [
              { index: true, Component: AccountWorkers, loader: workersLoader },
              { path: "notes", Component: AccountNotes, loader: notesLoader },
            ],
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

const list = () => within(screen.getByRole("region", { name: "Accounts" }));
const pager = () => within(list().getByRole("navigation", { name: "Pages" }));
/** The rows' links. */
const rows = () => within(list().getByRole("list")).getAllByRole("link");
const names = () =>
  rows().map((row) => row.querySelector(".font-medium")!.textContent);

/** Adds an Account named `name`, owned by `ownerEmail`, returning its id. */
async function add(name: string, ownerEmail: string) {
  const input: AccountInput = {
    name,
    ownerEmail,
    plan: "Team",
    status: "Active",
    country: "GB",
    region: null,
    customerSince: "2026-02-02",
    seats: 5,
  };
  const added = await data.addAccount(input);
  return added.value.id;
}

// 20 more beside the 8 seeded: 28 in use, so 3 pages, the last holding 8.
for (let i = 0; i < 20; i++) {
  await add(`Paged ${String(i).padStart(2, "0")}`, "Pat Pager");
}

// Before the cases that add Accounts, so the 28 in use fill the pages.
describe("the Accounts list's page size", () => {
  it("shows the size asked for, keeping it on Previous and Next", async () => {
    renderAt("/?page=2&size=5");

    expect(await screen.findByText("6 to 10 of 28")).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?size=5");
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=3&size=5",
    );
  });

  it.each([
    "/?size=",
    "/?size=abc",
    "/?size=0",
    "/?size=-5",
    "/?size=2.5",
    "/?size=0x14",
    "/?size=2e1",
    "/?size=%2020",
    "/?size=10",
  ])(
    "shows 10 to a page, leaving size out, for a missing, malformed, non-decimal, zero, negative or default size: %s",
    async (url) => {
      renderAt(url);

      expect(await screen.findByText("1 to 10 of 28")).toBeInTheDocument();
      expect(rows()).toHaveLength(10);
      expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/?page=2",
      );
    },
  );

  it("caps the size at 100", async () => {
    renderAt("/?size=500");

    expect(await screen.findByText("1 to 28 of 28")).toBeInTheDocument();
    expect(rows()).toHaveLength(28);
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?archived&size=100",
    );
  });

  it("keeps the size on the rows, Add and the Archived toggle", async () => {
    renderAt("/?q=paged&page=2&size=5");
    await screen.findByText("6 to 10 of 20");

    expect(rows()).toHaveLength(5);
    for (const row of rows()) {
      expect(row.getAttribute("href")).toMatch(
        /^\/accounts\/\w+\?q=paged&page=2&size=5$/,
      );
    }
    expect(screen.getByRole("link", { name: "Add Account" })).toHaveAttribute(
      "href",
      "/accounts/new?q=paged&page=2&size=5",
    );
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?q=paged&archived&size=5",
    );

    fireEvent.click(rows()[0]!);

    await screen.findByRole("region", { name: "Selected Account" });
    await waitFor(() =>
      expect(rows()[0]).toHaveAttribute("aria-current", "page"),
    );
    expect(rows()).toHaveLength(5);
    expect(pager().getByText("6 to 10 of 20")).toBeInTheDocument();
  });

  it("keeps the size through a search, starting at page 1", async () => {
    renderAt("/?page=3&size=5");
    await screen.findByText("11 to 15 of 28");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "paged" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/?q=paged&page=2&size=5",
      ),
    );
    expect(pager().getByText("1 to 5 of 20")).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
  });
});

describe("the Accounts list's pages", () => {
  it("shows 10 Accounts, then 1 to 10 of 28 with Next to page 2", async () => {
    renderAt("/");

    expect(await screen.findByText("1 to 10 of 28")).toBeInTheDocument();
    expect(rows()).toHaveLength(10);
    expect(
      pager().getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=2",
    );
  });

  it("sits below the list and above Show Archived", async () => {
    renderAt("/");

    const nav = await screen.findByRole("navigation", { name: "Pages" });
    const showArchived = list().getByRole("link", { name: "Show Archived" });
    expect(
      list().getByRole("list").compareDocumentPosition(nav) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      nav.compareDocumentPosition(showArchived) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("steps to the next page and back, keeping the selected Account open", async () => {
    renderAt(`/accounts/${acme.id}?page=2`);
    await screen.findByRole("heading", { name: "Acme Construction" });
    expect(pager().getByText("11 to 20 of 28")).toBeInTheDocument();
    const second = names();

    const previous = pager().getByRole("link", { name: "Previous page" });
    const next = pager().getByRole("link", { name: "Next page" });
    expect(previous).toHaveAttribute("href", `/accounts/${acme.id}`);
    expect(next).toHaveAttribute("href", `/accounts/${acme.id}?page=3`);

    fireEvent.click(next);

    await waitFor(() =>
      expect(pager().getByText("21 to 28 of 28")).toBeInTheDocument(),
    );
    expect(names()).not.toEqual(second);
    expect(
      screen.getByRole("heading", { name: "Acme Construction" }),
    ).toBeInTheDocument();

    fireEvent.click(pager().getByRole("link", { name: "Previous page" }));

    await waitFor(() =>
      expect(pager().getByText("11 to 20 of 28")).toBeInTheDocument(),
    );
    expect(names()).toEqual(second);
  });

  it.each([
    "/?page=",
    "/?page=abc",
    "/?page=0",
    "/?page=-2",
    "/?page=1.5",
    "/?page=0x2",
    "/?page=2e0",
    "/?page=%202",
  ])(
    "shows page 1 for a missing, malformed, non-decimal, zero or negative page: %s",
    async (url) => {
      renderAt(url);

      expect(await screen.findByText("1 to 10 of 28")).toBeInTheDocument();
      expect(names()[0]).toBe("Acme Construction");
    },
  );

  it("shows the last page for one past the end", async () => {
    renderAt("/?page=9");

    expect(await screen.findByText("21 to 28 of 28")).toBeInTheDocument();
    expect(names()).toHaveLength(8);
    expect(names().at(-1)).toBe("Paged 19");
    expect(pager().getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?page=2");
  });

  it("leaves the paging out beside the empty message", async () => {
    renderAt("/?q=zzz&page=2");

    expect(
      (await screen.findByText("zzz", { selector: "strong" })).closest("p"),
    ).toHaveTextContent(/^No Accounts match zzz\.$/);
    expect(list().queryByRole("navigation", { name: "Pages" })).toBeNull();
  });

  it("keeps the page on the rows and Add", async () => {
    renderAt("/?page=2");
    await screen.findByText("11 to 20 of 28");

    for (const row of rows()) {
      expect(row.getAttribute("href")).toMatch(/^\/accounts\/\w+\?page=2$/);
    }
    expect(screen.getByRole("link", { name: "Add Account" })).toHaveAttribute(
      "href",
      "/accounts/new?page=2",
    );

    fireEvent.click(rows()[0]!);

    await screen.findByRole("region", { name: "Selected Account" });
    await waitFor(() =>
      expect(rows()[0]).toHaveAttribute("aria-current", "page"),
    );
    expect(pager().getByText("11 to 20 of 28")).toBeInTheDocument();
  });

  it("starts a search at page 1", async () => {
    renderAt("/?page=3");
    await screen.findByText("21 to 28 of 28");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "paged" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(pager().getByText("1 to 10 of 20")).toBeInTheDocument(),
    );
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?q=paged&page=2",
    );
  });

  it("pages same-named Accounts in id order across a page boundary", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++)
      ids.push(await add("Kestrel", "kim.cooper@x.test"));
    const sorted = [...ids].sort();

    renderAt("/?q=cooper");
    await screen.findByText("1 to 10 of 12");
    expect(rows().map((row) => row.getAttribute("href"))).toEqual(
      sorted.slice(0, 10).map((id) => `/accounts/${id}?q=cooper`),
    );

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await screen.findByText("11 to 12 of 12");
    expect(rows().map((row) => row.getAttribute("href"))).toEqual(
      sorted.slice(10).map((id) => `/accounts/${id}?q=cooper&page=2`),
    );
  });

  it("pages Archived Accounts, and the toggle and a search start at page 1", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      ids.push(await add(`Thatch ${i}`, "Tess Thatcher"));
    }
    for (const id of ids) await data.archiveAccount(id);

    renderAt("/?q=thatch&page=2");
    await screen.findByText("thatch", { selector: "strong" });
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?q=thatch&archived",
    );

    fireEvent.click(list().getByRole("link", { name: "Show Archived" }));

    await screen.findByText("1 to 10 of 12");
    fireEvent.click(pager().getByRole("link", { name: "Next page" }));
    await screen.findByText("11 to 12 of 12");
    expect(list().getByRole("link", { name: "Hide Archived" })).toHaveAttribute(
      "href",
      "/?q=thatch",
    );

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "thatch 1" },
    });
    fireEvent.submit(list().getByRole("search"));

    // "Thatch 1", "Thatch 10" and "Thatch 11", still Archived.
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(pager().getByText("1 to 3 of 3")).toBeInTheDocument();
    expect(
      list().getByRole("link", { name: "Hide Archived" }),
    ).toBeInTheDocument();
  });
});

describe("the redirects after a write", () => {
  const post = (url: string, fields: Record<string, string>) =>
    new Request(url, { method: "POST", body: new URLSearchParams(fields) });
  const fields = (name: string) => ({
    name,
    ownerEmail: "ada@x.test",
    plan: "Team",
    status: "Active",
    country: "GB",
    customerSince: "2026-02-02",
    seats: "5",
  });
  const location = (response: unknown) =>
    (response as Response).headers.get("Location");

  it("keep the page after an add and an edit", async () => {
    const added = await newAction({
      request: post(
        "http://account.test/accounts/new?q=a&page=2",
        fields("Juniper Paged"),
      ),
      params: {},
      context: requestContext(),
    } as unknown as Parameters<typeof newAction>[0]);
    expect(location(added)).toMatch(/^\/accounts\/\w+\?q=a&page=2$/);

    const id = await add("Edit Me", "ed.mee@x.test");
    const edited = await editAction({
      request: post(
        `http://account.test/accounts/${id}/edit?page=3`,
        fields("Edited Me"),
      ),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);
    expect(location(edited)).toBe(`/accounts/${id}?page=3`);
  });

  it("keep the page after Archiving and restoring", async () => {
    const id = await add("Archive Me", "ari.kive@x.test");
    const act = (intent: string) =>
      accountAction({
        request: post(`http://account.test/accounts/${id}?archived&page=4`, {
          intent,
        }),
        params: { id },
        context: requestContext(),
      } as unknown as Parameters<typeof accountAction>[0]);

    expect(location(await act("archive"))).toBe(
      `/accounts/${id}?archived&page=4`,
    );
    expect(location(await act("restore"))).toBe(
      `/accounts/${id}?archived&page=4`,
    );
  });

  it("keep the size after an add, an edit, Archiving and restoring", async () => {
    const added = await newAction({
      request: post(
        "http://account.test/accounts/new?page=2&size=25",
        fields("Juniper Sized"),
      ),
      params: {},
      context: requestContext(),
    } as unknown as Parameters<typeof newAction>[0]);
    expect(location(added)).toMatch(/^\/accounts\/\w+\?page=2&size=25$/);

    const id = await add("Size Me", "si.zeme@x.test");
    const edited = await editAction({
      request: post(
        `http://account.test/accounts/${id}/edit?size=25`,
        fields("Sized Me"),
      ),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);
    expect(location(edited)).toBe(`/accounts/${id}?size=25`);

    const act = (intent: string) =>
      accountAction({
        request: post(`http://account.test/accounts/${id}?q=size&size=25`, {
          intent,
        }),
        params: { id },
        context: requestContext(),
      } as unknown as Parameters<typeof accountAction>[0]);
    expect(location(await act("archive"))).toBe(
      `/accounts/${id}?q=size&size=25`,
    );
    expect(location(await act("restore"))).toBe(
      `/accounts/${id}?q=size&size=25`,
    );
  });
});
