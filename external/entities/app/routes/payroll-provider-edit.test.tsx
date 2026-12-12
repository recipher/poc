import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import type { PayrollProviderInput } from "../data/payroll-provider-input.server";
import { expectNoSuggestions } from "../test/no-suggestions";
import { location, renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";

// The tests add and edit Payroll providers, so they get their own database.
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

/** Adds a Payroll provider, returning its id. */
async function add(input: PayrollProviderInput) {
  const added = await data.addPayrollProvider(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

const paieParisienne = {
  name: "Paie Parisienne",
  kind: "external",
  country: "FR",
  region: null,
} as const;

const form = () =>
  within(screen.getByRole("region", { name: "Selected payroll provider" }));
const field = (label: string) => form().getByLabelText(label);
const radio = (name: string) => form().getByRole("radio", { name });

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const save = () =>
  fireEvent.click(form().getByRole("button", { name: /^Save/ }));

/** The error shown for, and describing, the field labelled `label`. */
function errorFor(label: string) {
  const control = field(label);
  expect(control).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(control.getAttribute("aria-describedby")!)
    ?.textContent;
}

/** Opens Edit at `url`, once its form titled `title` shows. */
async function openEdit(url: string, title: string) {
  renderAt(url, data);
  await screen.findByRole("heading", { name: title });
}

/** A Change's fields, by label. */
function fieldsOf(change: HTMLElement) {
  const fields = change.querySelector('dl[aria-label="Fields"]')!;
  return Object.fromEntries(
    [...fields.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("/providers/:id/edit", () => {
  it("opens from the Payroll provider's Edit, keeping the list's search", async () => {
    const id = await add(paieParisienne);
    renderAt(`/providers/${id}?q=paie`, data);

    const edit = await screen.findByRole("link", { name: "Edit" });
    expect(edit).toHaveAttribute("href", `/providers/${id}/edit?q=paie`);
    fireEvent.click(edit);

    expect(
      await screen.findByRole("heading", { name: "Edit Paie Parisienne" }),
    ).toBeVisible();
    expect(location()).toBe(`/providers/${id}/edit?q=paie`);
  });

  it("fills in the form", async () => {
    const id = await add(paieParisienne);
    await openEdit(`/providers/${id}/edit`, "Edit Paie Parisienne");

    expect(field("Name")).toHaveValue("Paie Parisienne");
    expect(radio("External")).toBeChecked();
    expect(radio("Internal")).not.toBeChecked();
    expect(field("Country")).toHaveTextContent("France");
    expectNoSuggestions(field("Name"));
  });

  it("saves, opening it with a toast and keeping the search, and its Changes tab shows what changed", async () => {
    const id = await add(paieParisienne);
    await openEdit(`/providers/${id}/edit?q=paie`, "Edit Paie Parisienne");

    type("Name", "  Paie de Bruxelles ");
    fireEvent.click(radio("Internal"));
    await choose("Country", "Belgium");
    save();

    const page = await screen.findByRole("article");
    expect(
      await within(page).findByRole("heading", {
        level: 2,
        name: "Paie de Bruxelles",
      }),
    ).toBeVisible();
    expect(location()).toBe(`/providers/${id}?q=paie`);
    expect(await screen.findByText("Saved Paie de Bruxelles")).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(/^Edited\s*Alice/);
    expect(fieldsOf(edited!)).toEqual({
      Name: "Paie Parisienne → Paie de Bruxelles",
      Kind: "External → Internal",
      Country: "France → Belgium",
    });
  });

  it("records nothing for a save that changes nothing", async () => {
    const id = await add(paieParisienne);
    await openEdit(`/providers/${id}/edit`, "Edit Paie Parisienne");

    save();

    expect(await screen.findByText("Saved Paie Parisienne")).toBeVisible();
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes.map(({ kind }) => kind)).toEqual(["added"]);
  });

  it("checks each field as Add does, counting what's left to fix on Save", async () => {
    const id = await add(paieParisienne);
    await openEdit(`/providers/${id}/edit`, "Edit Paie Parisienne");

    type("Name", "  ");
    save();

    expect(
      form().getByRole("button", { name: "Save (1 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Name")).toBe("Enter a name");
    expect(location()).toBe(`/providers/${id}/edit`);
  });

  it("names a name already used in its Country, as Add does", async () => {
    const id = await add({ ...paieParisienne, country: "GB" });
    await openEdit(`/providers/${id}/edit`, "Edit Paie Parisienne");

    type("Name", "recipher payroll");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There’s already a payroll provider called Recipher Payroll in United Kingdom",
      ),
    );
    expect(field("Name")).toHaveValue("recipher payroll");
  });

  it("says when the holder is Archived", async () => {
    const held = await add({ ...paieParisienne, name: "Paie Fermée" });
    await data.archivePayrollProvider(held);
    const id = await add(paieParisienne);
    await openEdit(`/providers/${id}/edit`, "Edit Paie Parisienne");

    type("Name", "Paie fermée");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There’s already a payroll provider called Paie Fermée in France (archived)",
      ),
    );
  });

  it("goes to an Archived one's page, keeping the search", async () => {
    const id = await add(paieParisienne);
    await data.archivePayrollProvider(id);
    renderAt(`/providers/${id}/edit?q=paie&archived`, data);

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Paie Parisienne",
      }),
    ).toBeVisible();
    expect(location()).toBe(`/providers/${id}?q=paie&archived`);
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "isn't found for %s",
    async (id) => {
      renderAt(`/providers/${id}/edit`, data);

      expect(
        await screen.findByRole("heading", {
          name: "Payroll provider not found",
        }),
      ).toBeVisible();
    },
  );
});

describe("saving a Payroll provider's Edit", () => {
  it("goes to its page with an error toast if it was Archived meanwhile", async () => {
    const id = await add(paieParisienne);
    await openEdit(`/providers/${id}/edit?q=paie`, "Edit Paie Parisienne");
    type("Name", "Paie de Paris");
    await data.archivePayrollProvider(id);

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Paie Parisienne: it was archived by someone else",
      ),
    ).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/providers/${id}?q=paie`));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Paie Parisienne" }),
    ).toBeVisible();
    expect(await data.findPayrollProvider(id)).toMatchObject({
      name: "Paie Parisienne",
    });
  });

  it("keeps the form with an error toast when the network fails", async () => {
    const id = await add(paieParisienne);
    renderAt(`/providers/${id}/edit`, data, { server: networkFailure });
    await screen.findByRole("heading", { name: "Edit Paie Parisienne" });
    type("Name", "Paie de Paris");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Paie de Paris: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("Paie de Paris");
  });
});
