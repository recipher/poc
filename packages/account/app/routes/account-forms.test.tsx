import { memoryPublisher } from "@poc/events/server";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import Account, { loader as accountLoader } from "./account";
import AccountDetails from "./account-details";
import AccountEdit, {
  action as editAction,
  loader as editLoader,
} from "./account-edit";
import AccountNew, { action as newAction } from "./account-new";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// Writes get their own database, so they don't disturb the other tests'.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const acme = accounts.find((account) => account.name === "Acme Construction")!;
const cobalt = accounts.find(
  (account) => account.name === "Cobalt Facilities",
)!;

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
};

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(
    accountDataContext,
    createAccountData(db, user, memoryPublisher()),
  );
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
            path: "/accounts/new",
            Component: AccountNew,
            action: newAction,
          },
          {
            path: "/accounts/:id",
            Component: Account,
            loader: accountLoader,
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
const field = (label: string) => within(pane()).getByLabelText(label);

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Picks `option` from the Select labelled `label`. */
async function choose(label: string, option: string) {
  fireEvent.keyDown(within(pane()).getByRole("combobox", { name: label }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const save = () =>
  fireEvent.click(within(pane()).getByRole("button", { name: "Save" }));

/**
 * Saves as a browser that doesn't check the form's attributes would, so the
 * server's validation is what answers.
 */
function saveUnchecked() {
  pane().querySelector("form")!.noValidate = true;
  save();
}

describe("adding an Account", () => {
  it("opens a blank form beside the list from the list's Add, keeping the search", async () => {
    renderAt("/?q=e");

    const add = await screen.findByRole("link", { name: "Add" });
    expect(add).toHaveAttribute("href", "/accounts/new?q=e");
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "New account" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Accounts" })).toBeVisible();
    for (const label of ["Name", "Owner email", "Customer since"]) {
      expect(field(label)).toHaveValue("");
      expect(field(label)).toBeRequired();
    }
    // A number input with nothing in it has no value.
    expect(field("Seats")).toHaveValue(null);
    expect(field("Seats")).toBeRequired();
    for (const label of ["Plan", "Status", "Country"]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveTextContent(/^Choose a/);
    }
    expect(
      within(pane()).getByRole("link", { name: "Cancel" }),
    ).toHaveAttribute("href", "/?q=e");
  });

  it("saves a valid Account, showing it and listing it, keeping the search", async () => {
    renderAt("/accounts/new?q=juniper");
    await screen.findByRole("heading", { name: "New account" });

    type("Name", "Juniper Builds");
    type("Owner email", "ada@x.test");
    await choose("Plan", "Team");
    await choose("Status", "Trial");
    await choose("Country", "Ireland");
    type("Customer since", "2026-02-02");
    type("Seats", "5");
    save();

    expect(
      await screen.findByRole("heading", { name: "Juniper Builds" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Owned by ada@x.test")).toBeInTheDocument();
    expect(within(pane()).getByText("2 Feb 2026")).toBeInTheDocument();
    const listed = within(screen.getByRole("list")).getByRole("link", {
      name: /Juniper Builds/,
    });
    expect(listed).toHaveAttribute("aria-current", "page");
    expect(listed.getAttribute("href")).toMatch(
      /^\/accounts\/[0-9A-Z]{26}\?q=juniper$/,
    );
  });

  it("shows each missing field's error, keeping what was typed", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New account" });

    type("Owner email", "ada@x.test");
    type("Seats", "-1");
    saveUnchecked();

    expect(await within(pane()).findByText("Enter a name")).toBeInTheDocument();
    expect(field("Name")).toHaveAccessibleDescription("Enter a name");
    expect(field("Name")).toHaveAttribute("aria-invalid", "true");
    for (const [label, error] of [
      ["Plan", "Choose a plan"],
      ["Status", "Choose a status"],
      ["Country", "Choose a country"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveAccessibleDescription(error);
    }
    expect(field("Customer since")).toHaveAccessibleDescription(
      "Enter a real date",
    );
    expect(field("Seats")).toHaveAccessibleDescription(
      "Enter a whole number of 0 or more",
    );
    expect(within(pane()).queryByText("Enter the owner's email")).toBeNull();
    expect(field("Owner email")).toHaveValue("ada@x.test");
    expect(field("Seats")).toHaveValue(-1);
  });

  it("refuses an Owner email that doesn't look like one, by the field", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New account" });

    type("Owner email", "Ada Byrne");
    saveUnchecked();

    expect(
      await within(pane()).findByText("Enter a valid email"),
    ).toBeInTheDocument();
    expect(field("Owner email")).toHaveAccessibleDescription(
      "Enter a valid email",
    );
    expect(field("Owner email")).toHaveValue("Ada Byrne");
  });
});

describe("editing an Account", () => {
  it("opens a filled form from the detail page's Edit, keeping the search", async () => {
    await owner
      .updateTable("accounts")
      .set({ ownerEmail: "sara@x.test" })
      .where("id", "=", cobalt.id)
      .execute();
    renderAt(`/accounts/${cobalt.id}?q=co`);

    const edit = await screen.findByRole("link", { name: "Edit" });
    expect(edit).toHaveAttribute("href", `/accounts/${cobalt.id}/edit?q=co`);
    fireEvent.click(edit);

    expect(
      await screen.findByRole("heading", {
        name: "Edit Cobalt Facilities",
      }),
    ).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Cobalt Facilities");
    expect(field("Owner email")).toHaveValue("sara@x.test");
    expect(field("Customer since")).toHaveValue("2026-11-18");
    expect(field("Seats")).toHaveValue(10);
    for (const [label, value] of [
      ["Plan", "Team"],
      ["Status", "Trial"],
      ["Country", "Germany"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveTextContent(value);
    }
    expect(
      within(pane()).getByRole("link", { name: "Cancel" }),
    ).toHaveAttribute("href", `/accounts/${cobalt.id}?q=co`);
  });

  it("saves the change, showing it, by the User, keeping the search", async () => {
    renderAt(`/accounts/${acme.id}/edit?q=acme`);
    await screen.findByRole("heading", {
      name: "Edit Acme Construction",
    });

    type("Name", "Acme Building");
    type("Owner email", "priya@x.test");
    await choose("Plan", "Team");
    save();

    expect(
      await screen.findByRole("heading", { name: "Acme Building" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Team")).toBeInTheDocument();
    expect(
      within(pane()).getByText("Owned by priya@x.test"),
    ).toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "All accounts" }),
    ).toHaveAttribute("href", "/?q=acme");
    expect(
      await owner
        .selectFrom("accounts")
        .select("updatedBy")
        .where("id", "=", acme.id)
        .executeTakeFirst(),
    ).toEqual({
      updatedBy: { id: user.id, name: user.name, email: user.email },
    });
  });

  it("shows a field error for a bad change, keeping the input", async () => {
    renderAt(`/accounts/${cobalt.id}/edit`);
    await screen.findByRole("heading", {
      name: "Edit Cobalt Facilities",
    });

    type("Owner email", " ");
    type("Seats", "2.5");
    saveUnchecked();

    expect(
      await within(pane()).findByText("Enter the owner's email"),
    ).toBeInTheDocument();
    expect(field("Owner email")).toHaveAccessibleDescription(
      "Enter the owner's email",
    );
    expect(
      within(pane()).getByText("Enter a whole number of 0 or more"),
    ).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Cobalt Facilities");
    expect(field("Seats")).toHaveValue(2.5);
  });
});

const post = (fields: Record<string, string>, url: string) =>
  new Request(url, { method: "POST", body: new URLSearchParams(fields) });

const valid = {
  name: "Juniper Builds",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Trial",
  country: "IE",
  customerSince: "2026-02-02",
  seats: "5",
};

describe("the new and edit actions", () => {
  const add = (fields: Record<string, string>) =>
    newAction({
      request: post(fields, "http://account.test/accounts/new?q=x"),
      params: {},
      context: requestContext(),
    } as unknown as Parameters<typeof newAction>[0]);
  const edit = (id: string, fields: Record<string, string>) =>
    editAction({
      request: post(fields, `http://account.test/accounts/${id}/edit`),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);

  it("refuses a plan, status or country not in its list, or a bad date, keeping the input", async () => {
    const fields = {
      ...valid,
      plan: "Gold",
      status: "Paused",
      country: "XX",
      customerSince: "2026-02-30",
    };

    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: {
          plan: "Choose a plan",
          status: "Choose a status",
          country: "Choose a country",
          customerSince: "Enter a real date",
        },
        values: fields,
      },
    });
  });

  it("redirects to the new Account, keeping the search", async () => {
    const response = (await add(valid)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(
      /^\/accounts\/[0-9A-Z]{26}\?q=x$/,
    );
  });

  it("responds 404 for an unknown Account", async () => {
    await expect(edit("01KH00000000000000000000AA", valid)).rejects.toEqual(
      expect.objectContaining({ init: { status: 404 } }),
    );
    await expect(
      editLoader({
        params: { id: "nope" },
        context: requestContext(),
      } as unknown as Parameters<typeof editLoader>[0]),
    ).rejects.toEqual(expect.objectContaining({ init: { status: 404 } }));
  });
});
