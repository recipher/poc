import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";

// The tests add Legal Entities and rename an Account, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** Adds a Legal Entity, returning its id. */
async function add(
  belongsTo: string,
  legalName: string,
  registrationNumber: string | null = null,
) {
  const added = await data.addLegalEntity({
    belongsTo,
    legalName,
    country: "FR",
    registrationNumber,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** The Changes the tab lists, once they show. */
async function changes() {
  return within(
    await screen.findByRole("list", { name: "Changes" }),
  ).getAllByRole("listitem");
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

describe("/entities/:id/changes, its Changes", () => {
  it("is the page's second tab, at its own address, keeping the list's search", async () => {
    const id = await add("internal", "Recipher SAS");
    renderAt(`/entities/${id}/changes?q=recipher`, data);

    expect(await changes()).toHaveLength(1);
    const tabs = within(
      screen.getByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Changes",
    ]);
    expect(tabs[1]).toHaveAttribute(
      "href",
      `/entities/${id}/changes?q=recipher`,
    );
    expect(tabs[1]).toHaveAttribute("aria-current", "page");
    expect(tabs[0]).not.toHaveAttribute("aria-current");
  });

  it("is the same tab with a trailing slash", async () => {
    const id = await add("internal", "Slashed SAS");
    renderAt(`/entities/${id}/changes/`, data);

    expect(await changes()).toHaveLength(1);
    expect(
      within(
        screen.getByRole("navigation", { name: "Legal entity" }),
      ).getByRole("link", { name: "Changes" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("is not found for an unknown Legal Entity", async () => {
    renderAt("/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZZZ/changes", data);

    expect(
      await screen.findByRole("heading", { name: /not found/i }),
    ).toBeVisible();
  });

  it("shows the Added Change, by whom, with every field and Internal", async () => {
    const id = await add("internal", "Recipher SAS", "RCS 123");
    renderAt(`/entities/${id}/changes`, data);

    const [added] = await changes();
    expect(added).toHaveTextContent(/^Added\s*Alice/);
    expect(fieldsOf(added!)).toEqual({
      "Belongs to": "Internal",
      "Legal name": "Recipher SAS",
      Country: "France",
      "Registration number": "RCS 123",
      Archived: "No",
    });
  });

  it("names the Account it belongs to by its current name, and a blank number None", async () => {
    const id = await add(brightside, "Brightside SAS");
    await owner
      .updateTable("accountCopies")
      .set({ name: "Brightside Living" })
      .where("id", "=", brightside)
      .execute();
    renderAt(`/entities/${id}/changes`, data);

    const [added] = await changes();
    expect(fieldsOf(added!)).toMatchObject({
      "Belongs to": "Brightside Living",
      "Registration number": "None",
    });
  });

  it("shows Archived and Restored Changes with Archived Yes or No", async () => {
    const id = await add("internal", "Archived SAS");
    await data.archiveLegalEntity(id);
    await data.restoreLegalEntity(id);
    renderAt(`/entities/${id}/changes`, data);

    const [restored, archived] = await changes();
    expect(restored).toHaveTextContent(/^Restored\s*Alice/);
    expect(fieldsOf(restored!)).toEqual({ Archived: "Yes → No" });
    expect(archived).toHaveTextContent(/^Archived\s*Alice/);
    expect(fieldsOf(archived!)).toEqual({ Archived: "No → Yes" });
  });

  it("lists the newest first, paged by changes-page", async () => {
    const id = await add("internal", "Paged SAS");
    for (let version = 2; version <= 11; version++) {
      await addChange(owner, {
        record: "legal-entity",
        kind: "edited",
        by: alice,
        before: { legalName: `Paged SAS ${version - 1}` },
        after: { id, version, legalName: `Paged SAS ${version}` },
      });
    }
    renderAt(`/entities/${id}/changes?q=paged`, data);

    const [newest] = await changes();
    expect(fieldsOf(newest!)).toEqual({
      "Legal name": "Paged SAS 10 → Paged SAS 11",
    });
    const next = within(
      screen.getByRole("navigation", { name: "Changes pages" }),
    ).getByRole("link", { name: /Next/ });
    expect(next).toHaveAttribute(
      "href",
      `/entities/${id}/changes?q=paged&changes-page=2`,
    );
    fireEvent.click(next);

    await screen.findByText("Added");
    expect(location()).toBe(`/entities/${id}/changes?q=paged&changes-page=2`);
  });
});
