import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import { createRoutesStub, data, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import {
  networkFailure,
  overTheNetwork,
  serverError,
  withServer,
} from "../test/server-action";
import { TestRoot } from "../test/test-root";
import { expectNoToast, findToast, queryToast } from "../test/toasts";
import Account, { loader as accountLoader } from "./account";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import AccountEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "./account-edit";
import AccountNew, {
  action as newAction,
  clientAction as newClientAction,
} from "./account-new";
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

/**
 * Renders the App at `url`. `server`, if given, answers both forms' server
 * actions in place of the real ones.
 */
function renderAt(url: string, server?: () => never) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          {
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/new",
                Component: AccountNew,
                action: withServer(newClientAction, server ?? newAction),
              },
              {
                path: "/accounts/:id",
                Component: Account,
                // Slow, so a form sees its redirect load here.
                loader: overTheNetwork(accountLoader),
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
                action: withServer(editClientAction, server ?? editAction),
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

const pane = () => screen.getByRole("region", { name: "Selected Account" });
const field = (label: string) => within(pane()).getByLabelText(label);

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/**
 * Lets a list just closed hand focus back to its trigger, a tick later,
 * before another opens: landing outside the new one, it would close it.
 */
const settled = () => new Promise((resolve) => setTimeout(resolve));

/**
 * Picks `option` from the Select or Combobox labelled `label`: a Combobox
 * opens on a click, a Select on Enter.
 */
async function choose(label: string, option: string) {
  await settled();
  const control = within(pane()).getByRole("combobox", { name: label });
  fireEvent.click(control);
  fireEvent.keyDown(control, { key: "Enter" });
  fireEvent.click(
    within(await screen.findByRole("listbox")).getByRole("option", {
      name: option,
    }),
  );
}

/** Picks `option` from the Combobox labelled `label`. */
async function pick(label: string, option: string) {
  await settled();
  fireEvent.click(within(pane()).getByRole("combobox", { name: label }));
  fireEvent.click(
    within(await screen.findByRole("listbox")).getByRole("option", {
      name: option,
    }),
  );
}

/** Moves focus out of the field labelled `label`, as tabbing away does. */
const leave = (label: string) => fireEvent.focusOut(field(label));

const save = () =>
  fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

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

    const add = await screen.findByRole("link", { name: "Add Account" });
    expect(add).toHaveAttribute("href", "/accounts/new?q=e");
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "New Account" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Accounts" })).toBeVisible();
    for (const label of ["Name", "Owner email"]) {
      expect(field(label)).toHaveValue("");
      expect(field(label)).toBeRequired();
    }
    expect(field("Customer since")).toHaveTextContent("Choose a date");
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

  it("saves a valid Account, showing it and listing it, keeping the search, with a toast", async () => {
    renderAt("/accounts/new?q=juniper");
    await screen.findByRole("heading", { name: "New Account" });

    type("Name", "Juniper Builds");
    type("Owner email", "ada@x.test");
    await choose("Plan", "Team");
    await choose("Status", "Trial");
    await choose("Country", "Ireland");
    await pickDate(field("Customer since"), "2026-02-02");
    type("Seats", "5");
    save();

    expect(
      await screen.findByRole("heading", { name: "Juniper Builds" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Owned by ada@x.test")).toBeInTheDocument();
    expect(within(pane()).getByText("2 Feb 2026")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Accounts" });
    const listed = within(list).getByRole("link", {
      name: /Juniper Builds/,
    });
    expect(listed).toHaveAttribute("aria-current", "page");
    expect(listed.getAttribute("href")).toMatch(
      /^\/accounts\/[0-9A-Z]{26}\?q=juniper$/,
    );
    expect(await findToast("status")).toHaveTextContent("Saved Juniper Builds");
  });

  it("asks for a Region once a country is chosen, in its word, and clears it for a new country", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

    const region = (label: string) =>
      within(pane()).getByRole("combobox", { name: label });
    expect(region("Region (optional)")).toBeDisabled();
    expect(region("Region (optional)")).toHaveAccessibleDescription(
      "Choose a Country first",
    );

    await choose("Country", "United Kingdom");
    expect(region("Nation (optional)")).toBeEnabled();
    await pick("Nation (optional)", "Scotland");
    expect(region("Nation (optional)")).toHaveTextContent(/^Scotland$/);

    await choose("Country", "United States");
    expect(region("State (optional)")).toHaveTextContent(/^No state$/);
  });

  it("saves a Region with the country, showing them together", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

    type("Name", "Juniper Builds Texas");
    type("Owner email", "ada@x.test");
    await choose("Plan", "Team");
    await choose("Status", "Trial");
    await choose("Country", "United States");
    await pick("State (optional)", "Texas");
    await pickDate(field("Customer since"), "2026-02-02");
    type("Seats", "5");
    save();

    expect(
      await screen.findByRole("heading", { name: "Juniper Builds Texas" }),
    ).toBeInTheDocument();
    expect(
      within(pane()).getByText("Texas, United States"),
    ).toBeInTheDocument();
    expect(
      await owner
        .selectFrom("accounts")
        .select(["country", "region"])
        .where("name", "=", "Juniper Builds Texas")
        .executeTakeFirst(),
    ).toEqual({ country: "US", region: "US-TX" });
  });

  it("shows each missing field's error, keeping what was typed, without a toast", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

    type("Owner email", "ada@x.test");
    type("Seats", "-1");
    saveUnchecked();

    expect(await within(pane()).findByText("Enter a name")).toBeInTheDocument();
    expect(field("Name")).toHaveAccessibleDescription("Enter a name");
    expect(field("Name")).toHaveAttribute("aria-invalid", "true");
    for (const [label, error] of [
      ["Plan", "Choose a plan"],
      ["Status", "Choose a status"],
      ["Country", "Choose a Country"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveAccessibleDescription(error);
    }
    expect(field("Customer since")).toHaveAccessibleDescription(
      "Choose a date Choose a date",
    );
    expect(field("Seats")).toHaveAccessibleDescription(
      "Enter a whole number of 0 or more",
    );
    expect(within(pane()).queryByText("Enter the Owner's email")).toBeNull();
    expect(field("Owner email")).toHaveValue("ada@x.test");
    expect(field("Seats")).toHaveValue(-1);
    await expectNoToast();
  });

  it("refuses an Owner email that doesn't look like one, by the field", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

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

describe("the form's inline errors", () => {
  it("shows a field's error in place of its hint once the User leaves it wrong, and the hint once it's fixed", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

    expect(field("Seats")).toHaveAccessibleDescription(
      "A whole number, 0 or more",
    );
    type("Seats", "2.5");
    leave("Seats");

    expect(field("Seats")).toHaveAccessibleDescription(
      "Enter a whole number of 0 or more",
    );
    expect(field("Seats")).toHaveAttribute("aria-invalid", "true");
    // Fields the User hasn't been to stay quiet.
    expect(field("Name")).not.toHaveAttribute("aria-invalid");
    leave("Name");
    expect(field("Name")).toHaveAccessibleDescription("Enter a name");

    type("Seats", "3");
    leave("Seats");

    expect(field("Seats")).toHaveAccessibleDescription(
      "A whole number, 0 or more",
    );
  });

  it("doesn't send a Save with errors, but goes to the first and counts them, then rechecks as the User types", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

    type("Name", "Ada Builders");
    type("Owner email", "Ada Byrne");
    save();

    expect(field("Owner email")).toHaveFocus();
    expect(field("Owner email")).toHaveAccessibleDescription(
      "Enter a valid email",
    );
    expect(field("Seats")).toHaveAccessibleDescription(
      "Enter a whole number of 0 or more",
    );
    expect(
      within(pane()).getByRole("button", { name: "Save (6 to fix)" }),
    ).toBeInTheDocument();
    await expectNoToast();

    type("Owner email", "ada@x.test");

    expect(field("Owner email")).toHaveAccessibleDescription(
      "The email of the User it belongs to",
    );
    expect(
      within(pane()).getByRole("button", { name: "Save (5 to fix)" }),
    ).toBeInTheDocument();
  });

  it("gives no field an id or autocomplete a browser would fill with the User's own details", async () => {
    renderAt("/accounts/new");
    await screen.findByRole("heading", { name: "New Account" });

    for (const [label, id] of [
      ["Name", "account-name"],
      ["Owner email", "account-ownerEmail"],
      ["Seats", "account-seats"],
    ]) {
      expect(field(label)).toHaveAttribute("id", id);
      expect(field(label)).toHaveAttribute("autocomplete", `off-${id}`);
    }
    expect(field("Customer since")).toHaveAttribute(
      "id",
      "account-customerSince",
    );
    for (const [label, id] of [
      ["Country", "account-country"],
      ["Region (optional)", "account-region"],
      ["Plan", "account-plan"],
      ["Status", "account-status"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveAttribute("id", id);
    }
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
    expect(field("Customer since")).toHaveTextContent("18 Nov 2026");
    expect(field("Seats")).toHaveValue(10);
    for (const [label, value] of [
      ["Plan", "Team"],
      ["Status", "Trial"],
      ["Country", "Germany"],
      ["State (optional)", "Bavaria"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveTextContent(value);
    }
    expect(
      within(pane()).getByRole("link", { name: "Cancel" }),
    ).toHaveAttribute("href", `/accounts/${cobalt.id}?q=co`);
  });

  it("saves the change, showing it with a toast, by the User, keeping the search", async () => {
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
    expect(await findToast("status")).toHaveTextContent("Saved Acme Building");
    expect(within(pane()).getByText("Team")).toBeInTheDocument();
    expect(
      within(pane()).getByText("Owned by priya@x.test"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Accounts" }),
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

  it("can't be saved twice: Save is disabled until the saved Account shows, keeping its label", async () => {
    renderAt(`/accounts/${cobalt.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Cobalt Facilities" });
    const button = within(pane()).getByRole("button", { name: "Save" });

    save();

    // Each state it passes through on the way, its redirect's loading included.
    const seen: string[] = [];
    while (button.isConnected) {
      seen.push(
        `${button.textContent}${button.hasAttribute("disabled") ? ", disabled" : ""}`,
      );
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect([...new Set(seen.slice(1))]).toEqual(["Save, disabled"]);
  });

  it("shows a field error for a bad change, keeping the input, without a toast", async () => {
    renderAt(`/accounts/${cobalt.id}/edit`);
    await screen.findByRole("heading", {
      name: "Edit Cobalt Facilities",
    });

    type("Owner email", " ");
    type("Seats", "2.5");
    saveUnchecked();

    expect(
      await within(pane()).findByText("Enter the Owner's email"),
    ).toBeInTheDocument();
    expect(field("Owner email")).toHaveAccessibleDescription(
      "Enter the Owner's email",
    );
    expect(
      within(pane()).getByText("Enter a whole number of 0 or more"),
    ).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Cobalt Facilities");
    expect(field("Seats")).toHaveValue(2.5);
    await expectNoToast();
  });
});

describe("a save that fails unexpectedly", () => {
  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])(
    "keeps the edit form and its input when %s, with an error toast",
    async (_, server) => {
      renderAt(`/accounts/${cobalt.id}/edit`, server);
      await screen.findByRole("heading", { name: "Edit Cobalt Facilities" });

      type("Name", "Cobalt FM");
      type("Seats", "12");
      save();

      expect(await findToast("alert")).toHaveTextContent(
        "Couldn’t save Cobalt FM: something went wrong. Try again.",
      );
      expect(queryToast("status")).not.toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Edit Cobalt Facilities" }),
      ).toBeInTheDocument();
      expect(field("Name")).toHaveValue("Cobalt FM");
      expect(field("Seats")).toHaveValue(12);
    },
  );

  it("keeps the new form and its input when the server's gateway errs, with an error toast", async () => {
    renderAt("/accounts/new", () => {
      throw data(null, { status: 502 });
    });
    await screen.findByRole("heading", { name: "New Account" });

    type("Name", "Juniper Builds");
    type("Owner email", "ada@x.test");
    await choose("Plan", "Team");
    await choose("Status", "Trial");
    await choose("Country", "Ireland");
    await pickDate(field("Customer since"), "2026-02-02");
    type("Seats", "5");
    save();

    expect(await findToast("alert")).toHaveTextContent(
      "Couldn’t save Juniper Builds: something went wrong. Try again.",
    );
    expect(screen.getByRole("heading", { name: "New Account" })).toBeVisible();
    expect(field("Name")).toHaveValue("Juniper Builds");
    expect(field("Owner email")).toHaveValue("ada@x.test");
    expect(
      within(pane()).getByRole("combobox", { name: "Plan" }),
    ).toHaveTextContent("Team");
  });

  it("still shows the error page for a 404, without a toast", async () => {
    renderAt(`/accounts/${cobalt.id}/edit`, () => {
      throw data(null, { status: 404 });
    });
    await screen.findByRole("heading", { name: "Edit Cobalt Facilities" });

    save();

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeInTheDocument();
    await expectNoToast();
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
          country: "Choose a Country",
          customerSince: "Choose a date",
        },
        values: fields,
      },
    });
  });

  it("refuses a Region that isn't the country's, keeping the input", async () => {
    const fields = { ...valid, region: "GB-SCT" };

    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { region: "Choose one of the Country’s Regions" },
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
