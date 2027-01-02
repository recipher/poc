import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { networkFailure, serverError } from "@poc/ui/react-router.testing";
import { expectNoToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { expectNoSuggestions } from "../test/no-suggestions";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

afterEach(async () => {
  await owner
    .deleteFrom("payrollProviders")
    .where("id", "not like", "01KJ4M8Z2B3W5Q6R7T8V9PP%")
    .execute();
});

const form = () =>
  within(screen.getByRole("region", { name: "Selected Payroll provider" }));
const field = (label: string) => form().getByLabelText(label);
const radio = (name: string) => form().getByRole("radio", { name });

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

const leave = (label: string) => fireEvent.focusOut(field(label));

// Radix returns focus to a list's trigger just after it closes, which would
// dismiss another list opened before then.
const focusReturnsTo = (label: string) =>
  waitFor(() => expect(field(label)).toHaveFocus());

async function choose(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
  await focusReturnsTo(label);
}

async function pick(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
  await focusReturnsTo(label);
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

function errorFor(label: string) {
  const control = field(label);
  expect(control).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(control.getAttribute("aria-describedby")!)
    ?.textContent;
}

async function openAdd(url = "/providers/new") {
  renderAt(url, data);
  await screen.findByRole("heading", { name: "Add a Payroll provider" });
}

async function fillIn(name: string) {
  type("Name", name);
  fireEvent.click(radio("External"));
  await choose("Country", "Germany");
}

describe("/providers/new", () => {
  it("opens from Add Payroll provider, keeping the list's search", async () => {
    renderAt("/providers?q=payroll&kind=external", data);

    const add = await screen.findByRole("link", {
      name: "Add Payroll provider",
    });
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "Add a Payroll provider" }),
    ).toBeVisible();
    expect(location()).toBe("/providers/new?q=payroll&kind=external");
  });

  it("asks for its name, kind and Country", async () => {
    await openAdd();

    expect(field("Name")).toHaveValue("");
    expect(form().getByText("Unique within its Country")).toBeVisible();
    expect(within(field("Kind")).getAllByRole("radio")).toEqual([
      radio("Internal"),
      radio("External"),
    ]);
    expect(radio("Internal")).not.toBeChecked();
    expect(radio("External")).not.toBeChecked();
    expect(field("Country")).toHaveTextContent("Choose a Country");
    expect(field("Region (optional)")).toBeDisabled();
    expect(field("Region (optional)")).toHaveAccessibleDescription(
      "Choose a Country first",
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
    expect(errorFor("Kind")).toBe("Choose Internal or External");
    expect(errorFor("Country")).toBe("Choose a Country");
  });

  it("goes to Kind when it's the first left out, and reads its error there", async () => {
    await openAdd();
    type("Name", "Kindless Payroll");

    save();

    const first = within(field("Kind")).getAllByRole("radio")[0]!;
    expect(first).toHaveFocus();
    fireEvent.click(first);
    await waitFor(() =>
      expect(field("Kind")).not.toHaveAttribute("aria-invalid"),
    );
  });

  it("shows the server's errors when the browser doesn't check", async () => {
    await openAdd();

    type("Name", "x".repeat(101));
    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Name")).toBe("Keep the name to 100 characters or fewer"),
    );
    expect(errorFor("Kind")).toBe("Choose Internal or External");
    expect(errorFor("Country")).toBe("Choose a Country");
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
        "There’s already a Payroll provider called Recipher Payroll in United Kingdom",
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
        "There’s already a Payroll provider called Defunct Payroll in Germany (Archived)",
      ),
    );
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/providers/new?kind=external", data, { server });
    await screen.findByRole("heading", { name: "Add a Payroll provider" });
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
