import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, Outlet, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import { legalEntities } from "../../db/seeded-legal-entities.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import {
  accountTeamMemberOf,
  ownerOf,
  payrollManagerOf,
  workforceManagerOf,
} from "../test/fga";
import Account, { loader as accountLoader } from "./account";
import AccountLegalEntities, {
  loader as legalEntitiesLoader,
} from "./account-legal-entities";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests add Accounts and Legal Entities, and Archive an Account, so they
// get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());

const shell = "https://shell.example";
const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;
const acme = seeded("Acme Construction");
const cobalt = seeded("Cobalt Facilities");

/** Adds an Account called `name`, owned by `ownerEmail`. */
async function addAccount(name: string) {
  const added = await data.addAccount({
    name,
    ownerEmail: "pat.legal@example.com",
    plan: "Team",
    status: "Active",
    country: "GB",
    region: null,
    customerSince: "2026-02-02",
    seats: 5,
  });
  if (!added.ok) throw new Error(`Couldn't add ${name}`);
  return added.value;
}

// An Account with an Archived Legal Entity whose name comes first.
const mixed = await addAccount("Mixed Builds");
await owner
  .insertInto("legalEntityCopies")
  .values(
    [
      ["01KJ0000000000000000000MX1", "Alpha Builds Ltd", true],
      ["01KJ0000000000000000000MX2", "Gamma Builds Ltd", false],
      ["01KJ0000000000000000000MX3", "Beta Builds Ltd", false],
    ].map(([id, legalName, archived]) => ({
      id: id as string,
      accountId: mixed.id,
      legalName: legalName as string,
      country: "GB",
      registrationNumber: null,
      archived: archived as boolean,
      version: 1,
    })),
  )
  .execute();

// An Account with 23 Legal Entities, so 3 pages, the last holding 3, the
// Archived one last of all.
const paged = await addAccount("Paged Builds");
const entityName = (i: number) => `Entity ${String(i).padStart(2, "0")} Ltd`;
await owner
  .insertInto("legalEntityCopies")
  .values(
    Array.from({ length: 23 }, (_, i) => ({
      id: `01KJ00000000000000000PG${String(i).padStart(3, "0")}`,
      accountId: paged.id,
      legalName: entityName(i),
      country: "GB",
      registrationNumber: String(10_000_000 + i),
      // The first by name is Archived, so it comes last.
      archived: i === 0,
      version: 1,
    })),
  )
  .execute();

/** Renders `url` for a User asking FGA with `grants`, an Administrator's unless given. */
function renderAt(url: string, grants: Grants = administratorGrants()) {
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
                  {
                    path: "legal-entities",
                    Component: AccountLegalEntities,
                    loader: legalEntitiesLoader,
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
  render(<Stub initialEntries={[url]} />);
}

const pane = () =>
  within(screen.getByRole("region", { name: "Selected Account" }));

/** The tab's list, once it has loaded. */
const list = () => screen.findByRole("list", { name: "Legal Entities" });

/** Each row's text, in order. */
async function rows() {
  return within(await list())
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

/** Each row's address, in order, `undefined` for a plain one. */
async function rowLinks() {
  return within(await list())
    .getAllByRole("listitem")
    .map((item) => within(item).queryByRole("link")?.getAttribute("href"));
}

/** Mixed Builds' rows in Entities, in order, the Archived one last. */
const mixedLinks = ["MX3", "MX2", "MX1"].map(
  (end) =>
    `${shell}/entities/entities/01KJ0000000000000000000${end}?belongs-to=${mixed.id}`,
);

/** The row holding `legalName`. */
const rowOf = (legalName: string) =>
  pane().getByText(legalName).closest("li") as HTMLElement;

/** The grants of the Owner of the Accounts `ids`, who isn't an Administrator. */
const accountOwner = (...ids: string[]) => ownerOf(...ids, cobalt.id);

describe("an Account's Legal Entities tab", () => {
  it("sits second among the tabs, at /legal-entities, marked current there", async () => {
    renderAt(`/accounts/${acme.id}/legal-entities?q=acme`);
    await list();

    const tabs = pane().getByRole("navigation", { name: "Account" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Workers",
      "Legal Entities",
      "Holidays",
      "Notes",
      "Account members",
      "Changes",
    ]);
    const tab = within(tabs).getByRole("link", { name: "Legal Entities" });
    expect(tab).toHaveAttribute(
      "href",
      `/accounts/${acme.id}/legal-entities?q=acme`,
    );
    expect(tab).toHaveAttribute("aria-current", "page");
  });

  it("lists the Account's Legal Entities by legal name, each with its flag and registration number", async () => {
    renderAt(`/accounts/${acme.id}/legal-entities`);

    // By the database's collation, which, as for Accounts' and Workers'
    // names, passes over punctuation.
    expect(await rows()).toEqual([
      "Acme Construction Ireland Ltd654321",
      "Acme Construction Ltd04567812",
      "Acme Construction (Scotland) LtdSC 123456",
    ]);
    const ireland = rowOf("Acme Construction Ireland Ltd");
    expect(
      await within(ireland).findByRole("img", { name: "Ireland" }),
    ).toBeInTheDocument();
    expect(within(ireland).getByText("654321")).toHaveClass(
      "text-muted-foreground",
    );
  });

  it("lists Archived Legal Entities last, badged", async () => {
    renderAt(`/accounts/${mixed.id}/legal-entities`);

    expect(await rows()).toEqual([
      "Beta Builds Ltd",
      "Gamma Builds Ltd",
      "Alpha Builds LtdArchived",
    ]);
    expect(within(rowOf("Beta Builds Ltd")).queryByText("Archived")).toBeNull();
  });

  it("links each row into Entities through the Shell, filtered to the Account, for an Administrator", async () => {
    renderAt(`/accounts/${acme.id}/legal-entities`);
    await list();

    const ireland = legalEntities.find(
      (each) => each.legalName === "Acme Construction Ireland Ltd",
    )!;
    const link = within(rowOf(ireland.legalName)).getByRole("link");
    expect(link).toHaveAttribute(
      "href",
      `${shell}/entities/entities/${ireland.id}?belongs-to=${acme.id}`,
    );
    expect(link).toHaveAttribute("target", "_top");
  });

  it("links every row, Archived ones included, for an Administrator", async () => {
    renderAt(`/accounts/${mixed.id}/legal-entities`);

    expect(await rowLinks()).toEqual(mixedLinks);
  });

  it("offers an Administrator Add Legal Entity below the list, opening Entities' Add for the Account", async () => {
    renderAt(`/accounts/${acme.id}/legal-entities`);
    const shown = await list();

    const add = pane().getByRole("link", { name: "Add Legal Entity" });
    expect(add).toHaveAttribute(
      "href",
      `${shell}/entities/entities/new?belongs-to=${acme.id}`,
    );
    expect(
      shown.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    ["an Account Owner", ownerOf],
    ["a Payroll manager", payrollManagerOf],
    ["an Account team member who covers it", accountTeamMemberOf],
  ])(
    "links every row, Archived ones included, for %s, with no Add",
    async (_who, grantsOf) => {
      renderAt(
        `/accounts/${mixed.id}/legal-entities`,
        grantsOf(mixed.id, cobalt.id),
      );

      expect(await rowLinks()).toEqual(mixedLinks);
      expect(
        pane().queryByRole("link", { name: "Add Legal Entity" }),
      ).not.toBeInTheDocument();
    },
  );

  it("shows a Workforce manager plain rows, with no links and no Add", async () => {
    renderAt(
      `/accounts/${mixed.id}/legal-entities`,
      workforceManagerOf(mixed.id, cobalt.id),
    );

    expect(await rows()).toHaveLength(3);
    expect(within(await list()).queryAllByRole("link")).toEqual([]);
    expect(
      pane().queryByRole("link", { name: "Add Legal Entity" }),
    ).not.toBeInTheDocument();
  });

  it("says when the Account has none, with Add below for an Administrator", async () => {
    renderAt(`/accounts/${cobalt.id}/legal-entities`);

    expect(await screen.findByRole("note")).toHaveTextContent(
      "No Legal Entities for this Account.",
    );
    expect(
      pane().queryByRole("list", { name: "Legal Entities" }),
    ).not.toBeInTheDocument();
    expect(
      pane().getByRole("link", { name: "Add Legal Entity" }),
    ).toHaveAttribute(
      "href",
      `${shell}/entities/entities/new?belongs-to=${cobalt.id}`,
    );
  });

  it("says when the Account has none, with no Add for anyone else", async () => {
    renderAt(`/accounts/${cobalt.id}/legal-entities`, accountOwner(acme.id));

    expect(await screen.findByRole("note")).toHaveTextContent(
      "No Legal Entities for this Account.",
    );
    expect(
      pane().queryByRole("link", { name: "Add Legal Entity" }),
    ).not.toBeInTheDocument();
  });

  it("hides Add on an Archived Account, still linking its rows", async () => {
    const archived = await addAccount("Archived Builds");
    await owner
      .insertInto("legalEntityCopies")
      .values({
        id: "01KJ0000000000000000000AR1",
        accountId: archived.id,
        legalName: "Archived Builds Ltd",
        country: "GB",
        registrationNumber: "07654321",
        archived: false,
        version: 1,
      })
      .execute();
    await data.archiveAccount(archived.id);
    renderAt(`/accounts/${archived.id}/legal-entities`);

    await list();
    expect(
      within(rowOf("Archived Builds Ltd")).getByRole("link"),
    ).toBeVisible();
    expect(
      pane().queryByRole("link", { name: "Add Legal Entity" }),
    ).not.toBeInTheDocument();
  });

  it("is Not found, asked alone, for an Account the User may not view", async () => {
    const context = new RouterContextProvider();
    context.set(accountDataContext, data);

    await expect(
      legalEntitiesLoader({
        request: new Request(
          `http://account.test/accounts/${acme.id}/legal-entities`,
        ),
        params: { id: acme.id },
        context: withFga(context, accountOwner(mixed.id)),
      } as unknown as Parameters<typeof legalEntitiesLoader>[0]),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});

describe("the Legal Entities tab's pages", () => {
  const pager = () =>
    within(pane().getByRole("navigation", { name: "Legal Entities pages" }));
  const base = `/accounts/${paged.id}/legal-entities`;

  it("shows the first 10, then 1 to 10 of 23 with Next to legal-entities-page=2", async () => {
    renderAt(base);

    expect((await rows()).map((row) => row.slice(0, 12))).toEqual(
      Array.from({ length: 10 }, (_, i) => entityName(i + 1).slice(0, 12)),
    );
    expect(pager().getByText("1 to 10 of 23")).toBeInTheDocument();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      `${base}?legal-entities-page=2`,
    );
  });

  it("steps to the last page, keeping the list's search, the Archived one last", async () => {
    renderAt(`${base}?q=paged&size=5&legal-entities-page=2`);

    expect(await list()).toBeInTheDocument();
    expect(pager().getByText("11 to 20 of 23")).toBeInTheDocument();
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", `${base}?q=paged&size=5`);

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await waitFor(() =>
      expect(pager().getByText("21 to 23 of 23")).toBeInTheDocument(),
    );
    expect((await rows()).map((row) => row.slice(0, 12))).toEqual([
      entityName(21).slice(0, 12),
      entityName(22).slice(0, 12),
      entityName(0).slice(0, 12),
    ]);
    expect(within(rowOf(entityName(0))).getByText("Archived")).toBeVisible();
  });
});
