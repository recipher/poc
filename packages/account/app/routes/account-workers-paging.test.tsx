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
import {
  createRoutesStub,
  Outlet,
  RouterContextProvider,
  useLocation,
} from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, {
  action as accountAction,
  loader as accountLoader,
} from "./account";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountEdit, {
  action as editAction,
  loader as editLoader,
} from "./account-edit";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests add an Account and its Workers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

/** A request's context, as the root middleware leaves it, for an Administrator. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  return withFga(context);
}

// An Account with 23 Workers in use, so 3 pages, the last holding 3, and an
// Archived Worker the pages leave out.
const added = await data.addAccount({
  name: "Paged Builds",
  ownerEmail: "pat.pager@example.com",
  plan: "Team",
  status: "Active",
  country: "GB",
  region: null,
  customerSince: "2026-02-02",
  seats: 30,
});
if (!added.ok) throw new Error("Couldn't add Paged Builds");
const paged = added.value;
const workerName = (i: number) => `Worker ${String(i).padStart(2, "0")}`;
await owner
  .insertInto("workerCopies")
  .values([
    ...Array.from({ length: 23 }, (_, i) => ({
      id: `paged-worker-${i}`,
      name: workerName(i),
      role: "Carpenter",
      status: "Active",
      country: "GB",
      accountId: paged.id,
      archived: false,
      version: 1,
    })),
    {
      id: "paged-worker-archived",
      name: "Worker 00 Archived",
      role: "Carpenter",
      status: "Active",
      country: "GB",
      accountId: paged.id,
      archived: true,
      version: 1,
    },
  ])
  .execute();

/** The root: the page, and the address it's at, for `location()`. */
function Root() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

/** Where the page is, path and search. */
const location = () => screen.getByTestId("location").textContent;

/** Account's routes under a root whose loader gives `shellOrigin`. */
function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin: "https://shell.example" }),
        Component: Root,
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
                action: accountAction,
                children: [
                  {
                    index: true,
                    Component: AccountWorkers,
                    loader: workersLoader,
                  },
                  {
                    path: "notes",
                    Component: AccountNotes,
                    loader: notesLoader,
                  },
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
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () =>
  within(screen.getByRole("region", { name: "Selected Account" }));
const workersPager = () =>
  within(pane().getByRole("navigation", { name: "Workers pages" }));
/** The Workers tab's rows' names. */
async function names() {
  const list = await screen.findByRole("list", { name: "Workers" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector(".font-medium")!.textContent);
}

describe("the Workers tab's pages", () => {
  it("shows the first 10 Workers in use, then 1 to 10 of 23 with Next to workers-page=2", async () => {
    renderAt(`/accounts/${paged.id}`);

    expect(await names()).toEqual(
      Array.from({ length: 10 }, (_, i) => workerName(i)),
    );
    expect(workersPager().getByText("1 to 10 of 23")).toBeInTheDocument();
    expect(
      workersPager().getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(
      workersPager().getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", `/accounts/${paged.id}?workers-page=2`);
  });

  it("steps to the next page and back, keeping the list's search", async () => {
    renderAt(`/accounts/${paged.id}?q=paged&size=5&workers-page=2`);

    expect(await names()).toEqual(
      Array.from({ length: 10 }, (_, i) => workerName(i + 10)),
    );
    expect(workersPager().getByText("11 to 20 of 23")).toBeInTheDocument();
    const base = `/accounts/${paged.id}?q=paged&size=5`;
    expect(
      workersPager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", base);
    expect(
      workersPager().getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", `${base}&workers-page=3`);

    fireEvent.click(workersPager().getByRole("link", { name: "Next page" }));

    await waitFor(() =>
      expect(workersPager().getByText("21 to 23 of 23")).toBeInTheDocument(),
    );
    expect(await names()).toEqual([
      workerName(20),
      workerName(21),
      workerName(22),
    ]);
  });

  it("sits below the list", async () => {
    renderAt(`/accounts/${paged.id}`);
    await names();

    const list = pane().getByRole("list", { name: "Workers" });
    const nav = pane().getByRole("navigation", { name: "Workers pages" });
    expect(
      list.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the last page for one past the end", async () => {
    renderAt(`/accounts/${paged.id}?workers-page=9`);

    expect(await names()).toEqual([
      workerName(20),
      workerName(21),
      workerName(22),
    ]);
    expect(workersPager().getByText("21 to 23 of 23")).toBeInTheDocument();
    expect(
      workersPager().getByRole("button", { name: "Next page" }),
    ).toBeDisabled();
    expect(
      workersPager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", `/accounts/${paged.id}?workers-page=2`);
  });

  it.each(["abc", "0", "-1", "1.5", "1"])(
    "shows page 1, leaving workers-page out, for a malformed or first page: %s",
    async (page) => {
      renderAt(`/accounts/${paged.id}?workers-page=${page}`);

      expect((await names())[0]).toBe(workerName(0));
      expect(workersPager().getByText("1 to 10 of 23")).toBeInTheDocument();
      expect(
        workersPager().getByRole("link", { name: "Next page" }),
      ).toHaveAttribute("href", `/accounts/${paged.id}?workers-page=2`);
    },
  );
});

describe("the account pages' other links", () => {
  // The list's search is page 2 of 9 Accounts at 5 to a page.
  const at = `/accounts/${paged.id}?page=2&size=5&workers-page=2`;
  const list = () => within(screen.getByRole("region", { name: "Accounts" }));
  const tabs = () =>
    within(pane().getByRole("navigation", { name: "Account" }));

  it("keep the list's search on the rows and Add, dropping workers-page", async () => {
    renderAt(at);
    await names();

    const rows = within(list().getByRole("list")).getAllByRole("link");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.getAttribute("href")).toMatch(
        /^\/accounts\/\w+\?page=2&size=5$/,
      );
    }
    expect(screen.getByRole("link", { name: "Add Account" })).toHaveAttribute(
      "href",
      "/accounts/new?page=2&size=5",
    );
  });

  it("keep the list's search on the list's Pager and the Archived toggle, dropping workers-page", async () => {
    renderAt(at);
    await names();

    const pager = within(list().getByRole("navigation", { name: "Pages" }));
    expect(pager.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      `/accounts/${paged.id}?size=5`,
    );
    expect(list().getByRole("link", { name: "Show Archived" })).toHaveAttribute(
      "href",
      "/?archived&size=5",
    );
  });

  it("keep the list's search through a search, dropping workers-page", async () => {
    renderAt(at);
    await names();

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "paged" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(workersPager().getByText("1 to 10 of 23")).toBeInTheDocument(),
    );
    expect(
      workersPager().getByRole("link", { name: "Next page" }),
    ).toHaveAttribute(
      "href",
      `/accounts/${paged.id}?q=paged&size=5&workers-page=2`,
    );
  });

  it("keep the list's search on the tabs, Edit and the back arrow, dropping workers-page", async () => {
    renderAt(at);
    await names();

    expect(tabs().getByRole("link", { name: "Notes" })).toHaveAttribute(
      "href",
      `/accounts/${paged.id}/notes?page=2&size=5`,
    );
    expect(tabs().getByRole("link", { name: "Workers" })).toHaveAttribute(
      "href",
      `/accounts/${paged.id}?page=2&size=5`,
    );
    expect(tabs().getByRole("link", { name: "Changes" })).toHaveAttribute(
      "href",
      `/accounts/${paged.id}/changes?page=2&size=5`,
    );
    expect(pane().getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/accounts/${paged.id}/edit?page=2&size=5`,
    );
    expect(pane().getByRole("link", { name: "All Accounts" })).toHaveAttribute(
      "href",
      "/?page=2&size=5",
    );
  });

  it("start the Workers tab again at page 1 after Notes", async () => {
    renderAt(at);
    await names();
    expect(workersPager().getByText("11 to 20 of 23")).toBeInTheDocument();

    fireEvent.click(tabs().getByRole("link", { name: "Notes" }));
    await pane().findByText("No Notes yet.");
    fireEvent.click(tabs().getByRole("link", { name: "Workers" }));

    await waitFor(() =>
      expect(workersPager().getByText("1 to 10 of 23")).toBeInTheDocument(),
    );
  });

  it("keep the list's search after Archiving and restoring, dropping workers-page", async () => {
    const listSearch = "?page=2&size=5";
    renderAt(`/accounts/${paged.id}${listSearch}&workers-page=3`);
    await names();

    fireEvent.click(pane().getByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );
    await waitFor(() =>
      expect(pane().getByRole("button", { name: "Restore" })).toBeVisible(),
    );
    expect(location()).toBe(`/accounts/${paged.id}${listSearch}`);

    fireEvent.click(tabs().getByRole("link", { name: "Workers" }));
    await names();
    fireEvent.click(workersPager().getByRole("link", { name: "Next page" }));
    await waitFor(() =>
      expect(workersPager().getByText("11 to 20 of 23")).toBeInTheDocument(),
    );
    fireEvent.click(pane().getByRole("button", { name: "Restore" }));
    await waitFor(() =>
      expect(pane().getByRole("button", { name: "Archive" })).toBeVisible(),
    );
    expect(location()).toBe(`/accounts/${paged.id}${listSearch}`);
  });
});
