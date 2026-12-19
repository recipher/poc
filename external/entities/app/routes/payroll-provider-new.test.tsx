import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { expectNoSuggestions } from "../test/no-suggestions";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";

// The tests add Payroll providers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded Payroll providers. */
afterEach(async () => {
  await owner
    .deleteFrom("payrollProviders")
    .where("id", "not like", "01KJ4M8Z2B3W5Q6R7T8V9PP%")
    .execute();
});

const form = () =>
  within(screen.getByRole("region", { name: "Selected payroll provider" }));
const field = (label: string) => form().getByLabelText(label);
const radio = (name: string) => form().getByRole("radio", { name });

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Moves focus out of the field labelled `label`, as tabbing away does. */
const leave = (label: string) => fireEvent.focusOut(field(label));

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** Picks `option` from the searchable pick labelled `label`. */
async function pick(label: string, option: string) {
  fireEvent.click(field(label));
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
async function openAdd(url = "/providers/new") {
  renderAt(url, data);
  await screen.findByRole("heading", { name: "Add a payroll provider" });
}

/** Fills in a valid External Payroll provider in Germany. */
async function fillIn(name: string) {
  type("Name", name);
  fireEvent.click(radio("External"));
  await choose("Country", "Germany");
}

describe("/providers/new", () => {
  it("opens from Add payroll provider, keeping the list's search", async () => {
    renderAt("/providers?q=payroll&kind=external", data);

    const add = await screen.findByRole("link", {
      name: "Add payroll provider",
    });
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "Add a payroll provider" }),
    ).toBeVisible();
    expect(location()).toBe("/providers/new?q=payroll&kind=external");
  });

  it("asks for its name, kind and Country", async () => {
    await openAdd();

    expect(field("Name")).toHaveValue("");
    expect(form().getByText("Unique within its country")).toBeVisible();
    expect(within(field("Kind")).getAllByRole("radio")).toEqual([
      radio("Internal"),
      radio("External"),
    ]);
    expect(radio("Internal")).not.toBeChecked();
    expect(radio("External")).not.toBeChecked();
    expect(field("Country")).toHaveTextContent("Choose a country");
    expect(field("Region (optional)")).toBeDisabled();
    expect(field("Region (optional)")).toHaveAccessibleDescription(
      "Choose a country first",
    );
  });

  it("offers no browser suggestions on its name", async () => {
    await openAdd();

    expectNoSuggestions(field("Name"));
  });

  it("pre-selects the Country and kind from the list's filters", async () => {
    await openAdd("/providers/new?country=IE&kind=external");

    expect(radio("External")).toBeChecked();
    expect(field("Country")).toHaveTextContent("Ireland");
  });

  it("adds a Payroll provider, opening it with a toast and keeping the search", async () => {
    await openAdd("/providers/new?q=lohn");

    await fillIn("  Lohnbüro Berlin ");
    save();

    const page = await screen.findByRole("article");
    expect(
      within(page).getByRole("heading", {
        level: 2,
        name: "Lohnbüro Berlin",
      }),
    ).toBeVisible();
    expect(location()).toMatch(/^\/providers\/[0-9A-Z]{26}\?q=lohn$/);
    expect(await screen.findByText("Added Lohnbüro Berlin")).toBeVisible();
    expect(within(page).getByText("External")).toBeVisible();
    expect(within(page).getByText("Germany")).toBeVisible();
  });

  it("adds one with a Region of its Country, showing them together", async () => {
    await openAdd();

    await fillIn("Lohnbüro München");
    await pick("State (optional)", "Bavaria");
    save();

    const page = await screen.findByRole("article");
    await within(page).findByRole("heading", {
      level: 2,
      name: "Lohnbüro München",
    });
    expect(within(page).getByText("Bavaria, Germany")).toBeVisible();
  });

  it("allows a name another Country already has", async () => {
    await openAdd();

    await fillIn("Recipher Payroll");
    save();

    expect(await screen.findByText("Added Recipher Payroll")).toBeVisible();
    await waitFor(() =>
      expect(location()).toMatch(/^\/providers\/[0-9A-Z]{26}$/),
    );
  });

  it("checks each field as it's left, and counts what's left to fix on Save", async () => {
    await openAdd();

    type("Name", "  ");
    leave("Name");
    expect(errorFor("Name")).toBe("Enter a name");

    save();

    expect(
      form().getByRole("button", { name: "Save (3 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Kind")).toBe("Choose internal or external");
    expect(errorFor("Country")).toBe("Choose a country");
  });

  it("shows the server's errors when the browser doesn't check", async () => {
    await openAdd();

    type("Name", "x".repeat(101));
    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Name")).toBe("Keep the name to 100 characters or fewer"),
    );
    expect(errorFor("Kind")).toBe("Choose internal or external");
    expect(errorFor("Country")).toBe("Choose a country");
    expect(location()).toBe("/providers/new");
    await expectNoToast();
  });

  it("names the Payroll provider already called that in the Country, ignoring case", async () => {
    await openAdd("/providers/new?country=GB");
    type("Name", "recipher payroll");
    fireEvent.click(radio("Internal"));

    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There’s already a payroll provider called Recipher Payroll in United Kingdom",
      ),
    );
    expect(field("Name")).toHaveValue("recipher payroll");
    await expectNoToast();
  });

  it("says when the one already called that is Archived", async () => {
    await owner
      .insertInto("payrollProviders")
      .values({
        id: newId(),
        name: "Defunct Payroll",
        kind: "external",
        country: "DE",
        archived: true,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await openAdd();
    await fillIn("Defunct payroll");

    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There’s already a payroll provider called Defunct Payroll in Germany (archived)",
      ),
    );
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/providers/new?kind=external", data, { server });
    await screen.findByRole("heading", { name: "Add a payroll provider" });
    await fillIn("Lohnbüro Berlin");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Lohnbüro Berlin: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(location()).toBe("/providers/new?kind=external");
    expect(field("Name")).toHaveValue("Lohnbüro Berlin");
  });
});
