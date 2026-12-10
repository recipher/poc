import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { expectNoSuggestions } from "../test/no-suggestions";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";

// The tests add Legal Entities and Archive Accounts, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";

/** Some cases Archive an Account or a Legal Entity. */
afterEach(async () => {
  await owner
    .updateTable("accountCopies")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
  await owner
    .updateTable("legalEntities")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
});

const archive = (id: string) =>
  owner
    .updateTable("accountCopies")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

const form = () =>
  within(screen.getByRole("region", { name: "Selected legal entity" }));
const field = (label: string) => form().getByLabelText(label);

/** The open Legal Entity's header, above its tabs. */
const header = () =>
  screen.getByRole("heading", { level: 2 }).closest("header")!;

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Moves focus out of the field labelled `label`, as tabbing away does. */
const leave = (label: string) => fireEvent.focusOut(field(label));

/** Opens the field labelled `label`'s list. */
async function open(label: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
}

/** Picks `option` from the combobox or select labelled `label`. */
async function choose(label: string, option: string) {
  await open(label);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const save = () =>
  fireEvent.click(form().getByRole("button", { name: /^Save/ }));

/**
 * Saves as a browser that doesn't check the form would, so the server's
 * validation is what answers.
 */
function saveUnchecked() {
  form().getByRole("button", { name: /^Save/ }).closest("form")!.noValidate =
    true;
  save();
}

/** The error shown for, and describing, the field labelled `label`. */
function errorFor(label: string) {
  const control = field(label);
  expect(control).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(control.getAttribute("aria-describedby")!)
    ?.textContent;
}

/** Opens Add at `url`, once its form shows. */
async function openAdd(url = "/entities/new") {
  renderAt(url, data);
  await screen.findByRole("heading", { name: "Add a legal entity" });
}

/** Fills in a valid Legal Entity, Belongs to aside. */
async function fillIn(legalName: string, registrationNumber = "") {
  type("Legal name", legalName);
  await choose("Country", "Germany");
  type("Registration number (optional)", registrationNumber);
}

describe("/entities/new", () => {
  it("opens from the list's Add, keeping the list's search", async () => {
    renderAt("/entities?q=acme&belongs-to=internal", data);

    const add = await screen.findByRole("link", { name: "Add" });
    expect(add).toHaveAttribute(
      "href",
      "/entities/new?q=acme&belongs-to=internal",
    );
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "Add a legal entity" }),
    ).toBeVisible();
    expect(location()).toBe("/entities/new?q=acme&belongs-to=internal");
  });

  it("asks whom it belongs to, its legal name, Country and registration number", async () => {
    await openAdd();

    expect(field("Belongs to")).toHaveTextContent("Choose who it belongs to");
    expect(field("Legal name")).toHaveValue("");
    expect(form().getByText("As registered")).toBeVisible();
    expect(field("Country")).toHaveTextContent("Choose a country");
    expect(field("Registration number (optional)")).toHaveValue("");
    expect(form().getByText("Unique within its country")).toBeVisible();
  });

  it.each(["Legal name", "Registration number (optional)"])(
    "offers no browser suggestions on %s",
    async (label) => {
      await openAdd();

      expectNoSuggestions(field(label));
    },
  );

  it("offers Internal first, then the open Accounts by name, leaving Archived ones out", async () => {
    await archive(cobalt);
    await openAdd();

    await open("Belongs to");
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Choose who it belongs to",
      "Internal",
      "Acme Construction",
      "Brightside Homes",
      "Dunmore Estates",
      "Evergreen Maintenance",
      "Fairway Lettings",
      "Granite & Co",
      "Harbour Property Group",
    ]);
  });

  it.each([
    ["Internal", "internal", "Internal"],
    ["an open Account", acme, "Acme Construction"],
  ])(
    "pre-selects %s from the list's belongs-to",
    async (_case, belongsTo, shown) => {
      await openAdd(`/entities/new?belongs-to=${belongsTo}`);

      expect(field("Belongs to")).toHaveTextContent(shown);
    },
  );

  it("pre-selects nothing for an Archived Account's belongs-to", async () => {
    await archive(cobalt);
    await openAdd(`/entities/new?belongs-to=${cobalt}`);

    expect(field("Belongs to")).toHaveTextContent("Choose who it belongs to");
  });

  it("adds an Internal Legal Entity, opening it with a toast and keeping the search", async () => {
    await openAdd("/entities/new?q=gmbh");

    await choose("Belongs to", "Internal");
    await fillIn("  Recipher GmbH ", " HRB 98765 ");
    save();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Recipher GmbH" }),
    ).toBeVisible();
    expect(location()).toMatch(/^\/entities\/[0-9A-Z]{26}\?q=gmbh$/);
    expect(await screen.findByText("Added Recipher GmbH")).toBeVisible();
    expect(
      within(header()).getByText("HRB 98765", { selector: "dd" }),
    ).toBeVisible();
  });

  it("adds an Account's Legal Entity, with no registration number", async () => {
    await openAdd(`/entities/new?belongs-to=${acme}`);

    await fillIn("Acme Bau GmbH");
    save();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Acme Bau GmbH" }),
    ).toBeVisible();
    expect(
      within(header()).getByText("Registration number", { selector: "dt" })
        .nextElementSibling,
    ).toHaveTextContent(/^None$/);
    expect(
      within(header()).getByRole("link", { name: "Acme Construction" }),
    ).toBeVisible();
  });

  it("checks each field as it's left, and counts what's left to fix on Save", async () => {
    await openAdd();

    type("Legal name", "  ");
    leave("Legal name");
    expect(errorFor("Legal name")).toBe("Enter a legal name");
    type("Registration number (optional)", "1".repeat(51));
    leave("Registration number (optional)");
    expect(errorFor("Registration number (optional)")).toBe(
      "Keep the registration number to 50 characters or fewer",
    );

    save();

    expect(
      form().getByRole("button", { name: "Save (4 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Belongs to")).toBe("Choose who it belongs to");
    expect(errorFor("Country")).toBe("Choose a country");
  });

  it("shows the server's errors when the browser doesn't check", async () => {
    await openAdd();

    type("Legal name", "x".repeat(201));
    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Legal name")).toBe(
        "Keep the legal name to 200 characters or fewer",
      ),
    );
    expect(errorFor("Belongs to")).toBe("Choose who it belongs to");
    expect(errorFor("Country")).toBe("Choose a country");
    expect(location()).toBe("/entities/new");
  });

  it("returns the form when the Account was Archived while adding", async () => {
    await openAdd(`/entities/new?belongs-to=${cobalt}`);
    await fillIn("Cobalt GmbH");
    await archive(cobalt);

    save();

    await waitFor(() =>
      expect(errorFor("Belongs to")).toBe("That account is archived now"),
    );
    expect(field("Legal name")).toHaveValue("Cobalt GmbH");
    await expectNoToast();
  });

  it("returns the form when the Account is no longer available", async () => {
    await openAdd(`/entities/new?belongs-to=${acme}`);
    await fillIn("Gone GmbH");
    // As if Entities' Copy never had it: a stale picker's choice.
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>('input[name="belongsTo"]')!.value =
      "01KJZZZZZZZZZZZZZZZZZZZZZZ";

    save();

    await waitFor(() =>
      expect(errorFor("Belongs to")).toBe(
        "That account is no longer available",
      ),
    );
  });

  it("names the holder of a registration number already held in the Country", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Recipher Scotland Ltd");
    await choose("Country", "United Kingdom");
    type("Registration number (optional)", "sc123456");

    save();

    await waitFor(() =>
      expect(errorFor("Registration number (optional)")).toBe(
        "Acme Construction (Scotland) Ltd already has this registration number in United Kingdom",
      ),
    );
  });

  it("says when the holder is Archived", async () => {
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("legalName", "=", "Recipher B.V.")
      .execute();
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Recipher Holland B.V.");
    await choose("Country", "Netherlands");
    type("Registration number (optional)", "81234567");

    save();

    await waitFor(() =>
      expect(errorFor("Registration number (optional)")).toBe(
        "Recipher B.V. already has this registration number in Netherlands (archived)",
      ),
    );
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/entities/new?belongs-to=internal", data, { server });
    await screen.findByRole("heading", { name: "Add a legal entity" });
    await fillIn("Recipher GmbH");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Recipher GmbH: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(location()).toBe("/entities/new?belongs-to=internal");
    expect(field("Legal name")).toHaveValue("Recipher GmbH");
  });
});
