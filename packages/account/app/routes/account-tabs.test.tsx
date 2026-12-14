import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { workers } from "@poc/worker/seed";
import { createRoutesStub, Outlet, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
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

// The tests archive Accounts and change the Copy, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;
const worker = (name: string) => workers.find((w) => w.name === name)!;
const acme = seeded("Acme Construction");

/** A request's context, as the root middleware leaves it, for an Administrator. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  return withFga(context);
}

/** Account's routes under a root whose loader gives `shellOrigin`. */
function renderAt(url: string, { isolated = false } = {}) {
  const shellOrigin = isolated ? undefined : "https://shell.example";
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin }),
        Component: Outlet,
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

const pane = () => screen.getByRole("region", { name: "Selected account" });
const tabs = () => within(pane()).getByRole("navigation", { name: "Account" });
const tab = (name: string) => within(tabs()).getByRole("link", { name });

/** The Workers tab's rows, as their text. */
async function rows() {
  const list = await screen.findByRole("list", { name: "Workers" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

describe("an Account's tabs", () => {
  it("opens Workers at the Account's address, marked as the current page, keeping the search", async () => {
    renderAt(`/accounts/${acme.id}?q=acme`);

    await rows();
    expect(
      within(tabs())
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
    expect(tab("Workers")).toHaveAttribute("aria-current", "page");
    expect(tab("Notes")).not.toHaveAttribute("aria-current");
    expect(tab("Workers")).toHaveAttribute(
      "href",
      `/accounts/${acme.id}?q=acme`,
    );
    expect(tab("Notes")).toHaveAttribute(
      "href",
      `/accounts/${acme.id}/notes?q=acme`,
    );
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/accounts/${acme.id}/changes?q=acme`,
    );
    expect(
      within(pane()).getByRole("heading", { name: "Acme Construction" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByRole("link", { name: "Edit" })).toBeVisible();
    expect(within(pane()).getByText("Customer since")).toBeInTheDocument();
    expect(within(pane()).queryByText("No notes yet.")).toBeNull();
  });

  it("marks Workers current at the Account's address with a trailing slash", async () => {
    renderAt(`/accounts/${acme.id}/`);

    await rows();
    expect(tab("Workers")).toHaveAttribute("aria-current", "page");
    expect(tab("Notes")).not.toHaveAttribute("aria-current");
  });

  it("opens Notes at the Account's address plus /notes, under the same header, with no heading of its own", async () => {
    renderAt(`/accounts/${acme.id}/notes`);

    const notes = await screen.findByRole("list", { name: "Notes" });
    expect(notes.closest("section")).toHaveAttribute("id", "notes");
    expect(within(pane()).queryByRole("alert")).toBeNull();
    expect(within(pane()).queryByRole("heading", { name: "Notes" })).toBeNull();
    expect(tab("Notes")).toHaveAttribute("aria-current", "page");
    expect(tab("Workers")).not.toHaveAttribute("aria-current");
    expect(within(pane()).getByText("Customer since")).toBeInTheDocument();
  });

  it("marks Notes current at /notes with a trailing slash", async () => {
    renderAt(`/accounts/${acme.id}/notes/`);

    await screen.findByRole("list", { name: "Notes" });
    expect(tab("Notes")).toHaveAttribute("aria-current", "page");
    expect(tab("Workers")).not.toHaveAttribute("aria-current");
  });

  it("moves between the tabs", async () => {
    renderAt(`/accounts/${acme.id}`);
    await rows();

    fireEvent.click(tab("Notes"));
    expect(
      await screen.findByRole("list", { name: "Notes" }),
    ).toBeInTheDocument();
    expect(tab("Notes")).toHaveAttribute("aria-current", "page");

    fireEvent.click(tab("Workers"));
    await rows();
    expect(tab("Workers")).toHaveAttribute("aria-current", "page");
  });

  it("shows every tab and the details for an Archived Account", async () => {
    const dunmore = seeded("Dunmore Estates");
    await data.archiveAccount(dunmore.id);
    renderAt(`/accounts/${dunmore.id}`);

    await rows();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(tab("Notes")).toBeInTheDocument();
    expect(tab("Workers")).toHaveAttribute("aria-current", "page");
    expect(tab("Changes")).toBeInTheDocument();
    expect(
      within(pane()).getByText(`Owned by ${dunmore.ownerEmail}`),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Customer since")).toBeInTheDocument();
  });

  it("leaves the tabs out while editing", async () => {
    renderAt(`/accounts/${acme.id}/edit`);

    await screen.findByRole("heading", {
      name: "Edit Acme Construction",
    });
    expect(
      within(pane()).queryByRole("navigation", { name: "Account" }),
    ).toBeNull();
  });
});

describe("an Account's Workers tab", () => {
  it("lists the Account's Workers by name, each with its flag, role and status", async () => {
    renderAt(`/accounts/${acme.id}`);

    expect(await rows()).toEqual([
      "Aoife ByrneElectricianActive",
      "Catalina MuñozSurveyorActive",
      "José AlvaradoCarpenterActive",
      "Moussa NdiayePlumberActive",
      "Nguyễn Thị LanSurveyorActive",
      "Oliver BennettSite supervisorActive",
      "Sanne VisserSite supervisorActive",
    ]);
    const sanne = within(pane())
      .getByText("Sanne Visser")
      .closest("a") as HTMLElement;
    expect(
      await within(sanne).findByRole("img", { name: "Netherlands" }),
    ).toBeInTheDocument();
  });

  it("links each Worker to its page in Worker through the Shell", async () => {
    renderAt(`/accounts/${acme.id}`);
    await rows();

    const sanne = worker("Sanne Visser");
    const link = within(pane())
      .getByText("Sanne Visser")
      .closest("a") as HTMLElement;
    expect(link).toHaveAttribute(
      "href",
      `https://shell.example/worker/workers/${sanne.id}`,
    );
    expect(link).toHaveAttribute("target", "_top");
  });

  it("disables each Worker's link in Isolation", async () => {
    renderAt(`/accounts/${acme.id}`, { isolated: true });
    await rows();

    const link = within(pane()).getByText("Sanne Visser").closest("a")!;
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
  });

  it("leaves Archived Workers out", async () => {
    const granite = seeded("Granite & Co");
    await owner
      .updateTable("workerCopies")
      .set({ archived: true, version: 2 })
      .where("id", "=", worker("Brice Ngono").id)
      .execute();
    renderAt(`/accounts/${granite.id}`);

    const names = await rows();
    expect(names).toHaveLength(4);
    expect(names.join()).not.toContain("Brice Ngono");
  });

  it("says when the Account has no Workers", async () => {
    const added = await data.addAccount({
      name: "Juniper Builds",
      ownerEmail: "ada.byrne@example.com",
      plan: "Team",
      status: "Active",
      country: "IE",
      region: null,
      customerSince: "2026-02-02",
      seats: 5,
    });
    if (!added.ok) throw new Error("Couldn't add Juniper Builds");
    renderAt(`/accounts/${added.value.id}`);

    expect(await screen.findByRole("note")).toHaveTextContent(
      "No workers for this account.",
    );
    expect(within(pane()).queryByRole("list", { name: "Workers" })).toBeNull();
  });
});
