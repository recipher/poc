import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { networkFailure } from "@poc/ui/react-router.testing";
import { findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { renderAt } from "../test/render";
import { listedWeek } from "../test/working-weeks";

// The cases add Working weeks, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createHolidaysData(db, {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
});

/** Leaves only the seeded Working weeks. */
afterEach(async () => {
  await owner
    .deleteFrom("workingWeeks")
    .where("country", "in", ["GB", "FR"])
    .execute();
});

/** The Working weeks grid, once it shows. */
const grid = () => screen.findByRole("table", { name: "Working weeks" });

/** The names of the Countries the grid lists, in order. */
async function listed() {
  return within(await grid())
    .getAllByRole("rowheader")
    .map((header) => header.textContent);
}

/** The Add form, above the grid, once it shows. */
const addForm = async () =>
  within(await screen.findByRole("form", { name: "Add a Country" }));

/** The Add form's Country select. */
const countrySelect = async () =>
  (await addForm()).getByRole("combobox", { name: "Country" });

/** Opens the Country select's list. */
async function openSelect() {
  const select = await countrySelect();
  fireEvent.click(select);
  fireEvent.keyDown(select, { key: "Enter" });
}

/** The Countries the select offers, by name, once it's opened. */
async function offered() {
  await openSelect();
  const options = await screen.findAllByRole("option");
  const names = options.map((option) => option.textContent);
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  return names;
}

/** Chooses `country` in the select, then clicks Add. */
async function add(country: string) {
  await openSelect();
  fireEvent.click(await screen.findByRole("option", { name: country }));
  fireEvent.click(
    (await addForm()).getByRole("button", { name: "Add Country" }),
  );
}

/** Lists `country` at Monday to Friday, as another Administrator would. */
async function listedMeanwhile(country: "GB" | "FR") {
  await owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days: [1, 2, 3, 4, 5],
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
}

describe("Add, above the Working weeks grid", () => {
  it("offers only the Countries not listed, by name", async () => {
    await listedMeanwhile("GB");
    renderAt("/working-weeks", data);

    const names = await offered();
    expect(names).toContain("France");
    expect(names).toContain("Afghanistan");
    expect(names).not.toContain("United Kingdom");
    expect(names).not.toContain("Saudi Arabia");
    expect(names).toHaveLength(249 - 14);
  });

  it("lists the Country chosen at Monday to Friday, with a toast, and stops offering it", async () => {
    renderAt("/working-weeks", data);

    await add("United Kingdom");

    expect(await findToast("status")).toHaveTextContent("Added United Kingdom");
    await waitFor(async () =>
      expect(await listed()).toContain("United Kingdom"),
    );
    const names = await listed();
    expect(names.indexOf("United Kingdom")).toBe(names.indexOf("Syria") + 1);
    expect(await listedWeek(data, "GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
    expect(await offered()).not.toContain("United Kingdom");
  });

  it("waits for a Country to be chosen", async () => {
    renderAt("/working-weeks", data);
    const button = (await addForm()).getByRole("button", {
      name: "Add Country",
    });

    fireEvent.click(button);

    expect(await grid()).toBeVisible();
    expect(button).toBeDisabled();
    expect(screen.queryByRole("heading", { name: "Error page" })).toBeNull();
  });

  it("records an Added Change by the Administrator", async () => {
    renderAt("/working-weeks", data);

    await add("France");

    await findToast("status");
    const { id } = await owner
      .selectFrom("workingWeeks")
      .select("id")
      .where("country", "=", "FR")
      .executeTakeFirstOrThrow();
    const { changes } = await readHistory(db, {
      record: "working-week",
      id,
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: expect.objectContaining({ name: "Alice" }),
      }),
    ]);
  });

  it("refuses a Country listed since the page opened, with a toast, and shows it listed", async () => {
    renderAt("/working-weeks", data);
    await countrySelect();
    await listedMeanwhile("GB");

    await add("United Kingdom");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add United Kingdom: it’s already listed",
    );
    await waitFor(async () =>
      expect(await listed()).toContain("United Kingdom"),
    );
  });

  it("keeps the page as it was when the network fails, with an error toast", async () => {
    renderAt("/working-weeks", data, { server: networkFailure });

    await add("France");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save France: something went wrong. Try again.",
    );
    expect(await listed()).not.toContain("France");
  });
});
