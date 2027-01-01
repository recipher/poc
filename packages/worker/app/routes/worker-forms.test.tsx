import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import { createRoutesStub, data, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { TestRoot } from "../test/test-root";
import { expectNoToast, findToast, queryToast } from "../test/toasts";
import Worker, { loader as workerLoader } from "./worker";
import {
  networkFailure,
  overTheNetwork,
  serverError,
  withServer,
} from "../test/server-action";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import WorkerEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "./worker-edit";
import WorkerNew, {
  action as newAction,
  clientAction as newClientAction,
  loader as newLoader,
} from "./worker-new";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// Writes get their own database, so they don't disturb the other tests'.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const byName = (name: string) => workers.find((w) => w.name === name)!;
const sanne = byName("Sanne Visser");
const luka = byName("Luka Kovačević");
const lotte = byName("Lotte Peeters");

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(
    workerDataContext,
    createWorkerData(db, user, memoryPublisher(), fakeWriter()),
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
            Component: Workers,
            loader: workersLoader,
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "/workers/new",
                Component: WorkerNew,
                loader: newLoader,
                action: withServer(newClientAction, server ?? newAction),
              },
              {
                path: "/workers/:id",
                Component: Worker,
                // Slow, so a form sees its redirect load here.
                loader: overTheNetwork(workerLoader),
                children: [
                  { index: true, Component: WorkerNotes, loader: notesLoader },
                ],
              },
              {
                path: "/workers/:id/edit",
                Component: WorkerEdit,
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

const pane = () => screen.getByRole("region", { name: "Selected Worker" });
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

describe("adding a Worker", () => {
  it("opens a blank form beside the list from Add Worker, keeping the search", async () => {
    renderAt("/?q=e");

    const add = await screen.findByRole("link", { name: "Add Worker" });
    expect(add).toHaveAttribute("href", "/workers/new?q=e");
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "New Worker" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Workers" })).toBeVisible();
    for (const label of ["Name", "Role", "Location", "Email"]) {
      expect(field(label)).toHaveValue("");
      expect(field(label)).toBeRequired();
    }
    expect(field("Start date")).toHaveTextContent("Choose a date");
    for (const label of ["Status", "Country"]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveTextContent(/^Choose a/);
    }
    expect(
      within(pane()).getByRole("link", { name: "Cancel" }),
    ).toHaveAttribute("href", "/?q=e");
  });

  it("saves a valid Worker, showing it and listing it, keeping the search, with a toast", async () => {
    renderAt("/workers/new?q=mia");
    await screen.findByRole("heading", { name: "New Worker" });

    type("Name", "Mia Novak");
    type("Role", "Painter");
    type("Location", "York");
    await choose("Status", "On leave");
    await choose("Country", "United Kingdom");
    type("Email", "mia.novak@example.com");
    await pickDate(field("Start date"), "2026-02-02");
    save();

    expect(
      await screen.findByRole("heading", { name: "Mia Novak" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Painter")).toBeInTheDocument();
    expect(within(pane()).getByText("2 Feb 2026")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Workers" });
    const listed = within(list).getByRole("link", {
      name: /Mia Novak/,
    });
    expect(listed).toHaveAttribute("aria-current", "page");
    expect(listed.getAttribute("href")).toMatch(
      /^\/workers\/[0-9A-Z]{26}\?q=mia$/,
    );
    expect(await findToast("status")).toHaveTextContent("Saved Mia Novak");
  });

  it("asks for a Region once a country is chosen, in its word, and clears it for a new country", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    const region = (label: string) =>
      within(pane()).getByRole("combobox", { name: label });
    expect(region("Region (optional)")).toBeDisabled();
    expect(region("Region (optional)")).toHaveAccessibleDescription(
      "Choose a Country first",
    );

    await choose("Country", "United Kingdom");
    await pick("Nation (optional)", "Wales");
    expect(region("Nation (optional)")).toHaveTextContent(/^Wales$/);

    await choose("Country", "Canada");
    expect(region("Province or territory (optional)")).toHaveTextContent(
      /^No province or territory$/,
    );
  });

  it("saves a Region with the country, showing them together", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    type("Name", "Mia Novak Wales");
    type("Role", "Painter");
    type("Location", "Cardiff");
    await choose("Status", "Active");
    await choose("Country", "United Kingdom");
    await pick("Nation (optional)", "Wales");
    type("Email", "mia.novak.wales@example.com");
    await pickDate(field("Start date"), "2026-02-02");
    save();

    expect(
      await screen.findByRole("heading", { name: "Mia Novak Wales" }),
    ).toBeInTheDocument();
    expect(
      within(pane()).getByText("Wales, United Kingdom"),
    ).toBeInTheDocument();
    expect(
      await owner
        .selectFrom("workers")
        .select(["country", "region"])
        .where("name", "=", "Mia Novak Wales")
        .executeTakeFirst(),
    ).toEqual({ country: "GB", region: "GB-WLS" });
  });

  it("shows each invalid field's error, keeping what was typed, without a toast", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    type("Role", "Painter");
    type("Email", "mia@");
    saveUnchecked();

    expect(await within(pane()).findByText("Enter a name")).toBeInTheDocument();
    expect(field("Name")).toHaveAccessibleDescription("Enter a name");
    expect(field("Name")).toHaveAttribute("aria-invalid", "true");
    expect(field("Location")).toHaveAccessibleDescription("Enter a location");
    for (const [label, error] of [
      ["Status", "Choose a status"],
      ["Country", "Choose a Country"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveAccessibleDescription(error);
    }
    expect(field("Email")).toHaveAccessibleDescription("Enter a valid email");
    expect(field("Start date")).toHaveAccessibleDescription(
      expect.stringContaining("Choose a date"),
    );
    expect(within(pane()).queryByText("Enter a role")).toBeNull();
    expect(field("Role")).toHaveValue("Painter");
    expect(field("Email")).toHaveValue("mia@");
    await expectNoToast();
  });
});

describe("the form's inline errors", () => {
  it("shows a field's error in place of its hint once the User leaves it wrong", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    expect(field("Name")).toHaveAccessibleDescription(
      "As it appears on their contract",
    );
    leave("Name");

    expect(field("Name")).toHaveAccessibleDescription("Enter a name");
    expect(field("Name")).toHaveAttribute("aria-invalid", "true");
    // Fields the User hasn't been to stay quiet.
    expect(field("Role")).toHaveAccessibleDescription("e.g. Site engineer");

    type("Name", "Mia Novak");
    leave("Name");

    expect(field("Name")).toHaveAccessibleDescription(
      "As it appears on their contract",
    );
    expect(field("Name")).not.toHaveAttribute("aria-invalid");
  });

  it("gives no field an id or autocomplete a browser would fill with the User's own details", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    for (const [label, id] of [
      ["Name", "worker-name"],
      ["Email", "worker-email"],
      ["Location", "worker-location"],
      ["Role", "worker-role"],
    ]) {
      expect(field(label)).toHaveAttribute("id", id);
      expect(field(label)).toHaveAttribute("autocomplete", `off-${id}`);
    }
    expect(field("Start date")).toHaveAttribute("id", "worker-startDate");
    for (const [label, id] of [
      ["Country", "worker-country"],
      ["Region (optional)", "worker-region"],
      ["Status", "worker-status"],
      ["Account", "worker-accountId"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveAttribute("id", id);
    }
  });

  it("doesn't count opening a list as leaving its field", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });
    const status = within(pane()).getByRole("combobox", { name: "Status" });

    status.focus();
    fireEvent.keyDown(status, { key: "Enter" });
    within(await screen.findByRole("listbox")).getByRole("option", {
      name: "On leave",
    });

    expect(status).not.toHaveAttribute("aria-invalid");
  });

  it("doesn't send a Save with errors, but shows them all, counts them on Save and goes to the first", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    type("Name", "Mia Novak");
    type("Email", "mia@");
    save();

    expect(field("Email")).toHaveFocus();
    expect(field("Email")).toHaveAccessibleDescription("Enter a valid email");
    expect(field("Location")).toHaveAccessibleDescription("Enter a location");
    expect(field("Name")).not.toHaveAttribute("aria-invalid");
    expect(
      within(pane()).getByRole("button", { name: "Save (6 to fix)" }),
    ).toBeInTheDocument();
    await expectNoToast();
  });

  it("rechecks as the User types or chooses once they've tried to Save", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    save();
    type("Location", "York");
    expect(field("Location")).toHaveAccessibleDescription("Town or city");
    type("Location", " ");
    expect(field("Location")).toHaveAccessibleDescription("Enter a location");
    await choose("Status", "On leave");

    await waitFor(() =>
      expect(
        within(pane()).getByRole("combobox", { name: "Status" }),
      ).not.toHaveAttribute("aria-invalid"),
    );
    expect(
      within(pane()).getByRole("button", { name: "Save (6 to fix)" }),
    ).toBeInTheDocument();
  });
});

describe("a Worker's Leaving date on the form", () => {
  it("is offered, optional, last of the dates, with its hint", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    expect(field("Leaving date")).toHaveTextContent("Choose a date");
    expect(field("Start date")).toHaveAccessibleDescription(
      expect.stringContaining("Their first working day"),
    );
    expect(field("Leaving date")).toHaveAccessibleDescription(
      expect.stringContaining("Optional: their last working day"),
    );
    const labels = [...pane().querySelectorAll("label")].map(
      (label) => label.textContent,
    );
    expect(labels.slice(labels.indexOf("Start date"))).toEqual([
      "Start date",
      "Service date",
      "Leaving date",
    ]);
  });

  it("is saved with a new Worker, and shown beside the Start date", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    type("Name", "Mia Leaving");
    type("Role", "Painter");
    type("Location", "York");
    await choose("Status", "Active");
    await choose("Country", "United Kingdom");
    type("Email", "mia.leaving@example.com");
    await pickDate(field("Start date"), "2026-02-02");
    await pickDate(field("Leaving date"), "2027-03-31");
    save();

    expect(
      await screen.findByRole("heading", { name: "Mia Leaving" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("31 Mar 2027")).toBeInTheDocument();
  });

  it("refuses, before it's sent, moving the Start date past the Leaving date, on the Start date", async () => {
    const kenji = byName("Kenji Watanabe");
    renderAt(`/workers/${kenji.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Kenji Watanabe" });

    expect(field("Leaving date")).toHaveTextContent("31 Mar 2027");
    expect(field("Start date")).toHaveAccessibleDescription(
      expect.stringContaining(
        "Their first working day. Changing it may also change their Leave years and Balances in Time.",
      ),
    );
    await pickDate(field("Start date"), "2027-04-01");
    save();

    expect(field("Start date")).toHaveAccessibleDescription(
      expect.stringContaining("Choose a date on or before their Leaving date"),
    );
    expect(field("Leaving date")).toHaveAccessibleDescription(
      expect.stringContaining("Optional: their last working day"),
    );
  });
});

describe("a Worker's Service date on the form", () => {
  it("is offered, optional, with how to work it out from credited years", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    expect(field("Service date")).toHaveTextContent("Choose a date");
    expect(field("Service date")).toHaveAccessibleDescription(
      expect.stringContaining(
        "Optional: the day their service counts from, if it’s before their Start date. Some Countries’ laws count earlier employers or education too. For credited years, count back from the Start date: 1 Mar 2026 with 5 years credited is 1 Mar 2021. Work it out again if the Start date is corrected.",
      ),
    );
  });

  it("is set on a Worker, shown on their page, then cleared, and shown no more", async () => {
    const { id } = byName("Kenji Watanabe");
    renderAt(`/workers/${id}/edit`);
    await screen.findByRole("heading", { name: "Edit Kenji Watanabe" });

    await pickDate(field("Service date"), "2016-09-02");
    save();
    const edit = await within(pane()).findByRole("link", { name: "Edit" });
    expect(
      within(pane()).getByText("Service date").nextElementSibling,
    ).toHaveTextContent("2 Sep 2016");

    fireEvent.click(edit);
    await screen.findByRole("heading", { name: "Edit Kenji Watanabe" });
    expect(field("Service date")).toHaveTextContent("2 Sep 2016");
    fireEvent.click(field("Service date"));
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
    save();
    await within(pane()).findByRole("link", { name: "Edit" });
    expect(within(pane()).queryByText("Service date")).toBeNull();
  });

  it("refuses, before it's sent, one on the Start date, on the Service date", async () => {
    const { id } = byName("Kenji Watanabe");
    renderAt(`/workers/${id}/edit`);
    await screen.findByRole("heading", { name: "Edit Kenji Watanabe" });

    await pickDate(field("Service date"), "2019-09-02");
    save();

    expect(field("Service date")).toHaveAccessibleDescription(
      expect.stringContaining("Choose a date before their Start date"),
    );
  });
});

describe("editing a Worker", () => {
  it("opens a filled form from the detail page's Edit, keeping the search", async () => {
    renderAt(`/workers/${luka.id}?q=lu`);

    const edit = await screen.findByRole("link", { name: "Edit" });
    expect(edit).toHaveAttribute("href", `/workers/${luka.id}/edit?q=lu`);
    fireEvent.click(edit);

    expect(
      await screen.findByRole("heading", { name: "Edit Luka Kovačević" }),
    ).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Luka Kovačević");
    expect(field("Role")).toHaveValue("Electrician");
    expect(field("Location")).toHaveValue("Split");
    expect(field("Email")).toHaveValue("lukakovacevic@recipher.co.uk");
    expect(field("Start date")).toHaveTextContent("4 Jul 2022");
    for (const [label, value] of [
      ["Status", "Active"],
      ["Country", "Croatia"],
      ["Region (optional)", "Split-Dalmatia"],
    ]) {
      expect(
        within(pane()).getByRole("combobox", { name: label }),
      ).toHaveTextContent(value);
    }
    expect(
      within(pane()).getByRole("link", { name: "Cancel" }),
    ).toHaveAttribute("href", `/workers/${luka.id}?q=lu`);
  });

  it("saves the change, showing it with a toast, by the User, keeping the search", async () => {
    renderAt(`/workers/${sanne.id}/edit?q=sanne`);
    await screen.findByRole("heading", { name: "Edit Sanne Visser" });

    type("Role", "Site manager");
    await choose("Status", "Inactive");
    save();

    expect(
      await screen.findByRole("heading", { name: "Sanne Visser" }),
    ).toBeInTheDocument();
    expect(await findToast("status")).toHaveTextContent("Saved Sanne Visser");
    expect(within(pane()).getByText("Site manager")).toBeInTheDocument();
    expect(within(pane()).getByText("Inactive")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Back to Workers" }),
    ).toHaveAttribute("href", "/?q=sanne");
    expect(
      await owner
        .selectFrom("workers")
        .select("updatedBy")
        .where("id", "=", sanne.id)
        .executeTakeFirst(),
    ).toEqual({
      updatedBy: { id: user.id, name: user.name, email: user.email },
    });
  });

  it("can't be saved twice: Save is disabled until the saved Worker shows, keeping its label", async () => {
    renderAt(`/workers/${lotte.id}/edit`);
    await screen.findByRole("heading", { name: `Edit ${lotte.name}` });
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

  it("saves with a toast from the edit form's address with a trailing slash", async () => {
    renderAt(`/workers/${lotte.id}/edit/`);
    await screen.findByRole("heading", { name: "Edit Lotte Peeters" });

    type("Role", "Site lead");
    save();

    expect(
      await screen.findByRole("heading", { name: "Lotte Peeters" }),
    ).toBeInTheDocument();
    expect(await findToast("status")).toHaveTextContent("Saved Lotte Peeters");
    expect(within(pane()).getByText("Site lead")).toBeInTheDocument();
  });

  it("shows a field error for an email another Worker has, keeping the input, without a toast", async () => {
    renderAt(`/workers/${lotte.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Lotte Peeters" });

    type("Location", "Ghent");
    type("Email", "LUKAKovacevic@recipher.co.uk");
    save();

    expect(
      await within(pane()).findByText("Another Worker has this email"),
    ).toBeInTheDocument();
    expect(field("Email")).toHaveAccessibleDescription(
      "Another Worker has this email",
    );
    expect(field("Email")).toHaveValue("LUKAKovacevic@recipher.co.uk");
    expect(field("Location")).toHaveValue("Ghent");
    await expectNoToast();

    // It stays while the User changes other fields, and goes once they change the email.
    type("Location", "Bruges");
    expect(field("Email")).toHaveAccessibleDescription(
      "Another Worker has this email",
    );
    type("Email", "lotte.peeters@example.org");
    expect(field("Email")).toHaveAccessibleDescription(
      "The email they sign in with",
    );
  });
});

describe("a save that fails unexpectedly", () => {
  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])(
    "keeps the edit form and its input when %s, with an error toast",
    async (_, server) => {
      renderAt(`/workers/${luka.id}/edit`, server);
      await screen.findByRole("heading", { name: "Edit Luka Kovačević" });

      type("Name", "Luka K.");
      type("Location", "Zagreb");
      save();

      expect(await findToast("alert")).toHaveTextContent(
        "Couldn’t save Luka K.: something went wrong. Try again.",
      );
      expect(queryToast("status")).not.toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Edit Luka Kovačević" }),
      ).toBeInTheDocument();
      expect(field("Name")).toHaveValue("Luka K.");
      expect(field("Location")).toHaveValue("Zagreb");
    },
  );

  it("keeps the new form and its input when the server's gateway errs, with an error toast", async () => {
    renderAt("/workers/new", () => {
      throw data(null, { status: 502 });
    });
    await screen.findByRole("heading", { name: "New Worker" });

    type("Name", "Mia Novak");
    type("Role", "Painter");
    type("Location", "York");
    await choose("Status", "On leave");
    await choose("Country", "United Kingdom");
    type("Email", "mia.novak@example.com");
    await pickDate(field("Start date"), "2026-02-02");
    save();

    expect(await findToast("alert")).toHaveTextContent(
      "Couldn’t save Mia Novak: something went wrong. Try again.",
    );
    expect(screen.getByRole("heading", { name: "New Worker" })).toBeVisible();
    expect(field("Name")).toHaveValue("Mia Novak");
    expect(field("Email")).toHaveValue("mia.novak@example.com");
    expect(
      within(pane()).getByRole("combobox", { name: "Status" }),
    ).toHaveTextContent("On leave");
  });

  it("still shows the error page for a 404, without a toast", async () => {
    renderAt(`/workers/${luka.id}/edit`, () => {
      throw data(null, { status: 404 });
    });
    await screen.findByRole("heading", { name: "Edit Luka Kovačević" });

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
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  email: "mia.novak@example.org",
  startDate: "2026-02-02",
};

describe("the new and edit actions", () => {
  const add = (fields: Record<string, string>) =>
    newAction({
      request: post(fields, "http://worker.test/workers/new?q=x"),
      params: {},
      context: requestContext(),
    } as unknown as Parameters<typeof newAction>[0]);
  const edit = (id: string, fields: Record<string, string>) =>
    editAction({
      request: post(fields, `http://worker.test/workers/${id}/edit`),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);

  it("refuses a status or country not in its list, or a bad date, keeping the input", async () => {
    const fields = {
      ...valid,
      status: "Retired",
      country: "XX",
      startDate: "2026-02-30",
    };

    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: {
          status: "Choose a status",
          country: "Choose a Country",
          startDate: "Choose a date",
        },
        values: fields,
      },
    });
  });

  it("refuses a Region that isn't the country's, keeping the input", async () => {
    const fields = { ...valid, region: "US-TX" };

    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { region: "Choose one of the Country’s Regions" },
        values: fields,
      },
    });
  });

  it("refuses an email another Worker has, in any case, keeping the input", async () => {
    const fields = { ...valid, email: "SANNEVISSER@recipher.co.uk" };

    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { email: "Another Worker has this email" },
        values: fields,
      },
    });
  });

  it("redirects to the new Worker, keeping the search", async () => {
    const response = (await add(valid)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(
      /^\/workers\/[0-9A-Z]{26}\?q=x$/,
    );
  });

  it("refuses a new Worker's Leaving date before their Start date, on the Leaving date", async () => {
    const fields = {
      ...valid,
      email: "early.leaver@example.org",
      leavingDate: "2026-02-01",
    };

    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { leavingDate: "Choose a date on or after their Start date" },
        values: fields,
      },
    });
  });

  it("refuses moving a Worker's Start date past their Leaving date, on the Start date", async () => {
    const response = (await add({
      ...valid,
      email: "leaving.soon@example.org",
      leavingDate: "2026-06-30",
    })) as Response;
    const id = response.headers.get("Location")!.split(/[/?]/)[2]!;
    const fields = {
      ...valid,
      email: "leaving.soon@example.org",
      startDate: "2026-07-01",
      leavingDate: "2026-06-30",
    };

    expect(await edit(id, fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { startDate: "Choose a date on or before their Leaving date" },
        values: fields,
      },
    });
  });

  it("refuses a Service date on or after the Start date, on the field changed", async () => {
    const fields = {
      ...valid,
      email: "long.service@example.org",
      serviceDate: valid.startDate,
    };
    expect(await add(fields)).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { serviceDate: "Choose a date before their Start date" },
        values: fields,
      },
    });

    const saved = { ...fields, serviceDate: "2021-02-02" };
    const response = (await add(saved)) as Response;
    const id = response.headers.get("Location")!.split(/[/?]/)[2]!;
    expect(await edit(id, { ...saved, startDate: "2021-02-02" })).toMatchObject(
      {
        init: { status: 400 },
        data: {
          errors: { startDate: "Choose a date after their Service date" },
        },
      },
    );
  });

  it("responds 404 for an unknown Worker", async () => {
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
