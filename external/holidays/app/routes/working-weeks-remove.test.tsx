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

// The cases add and remove Working weeks, so they get their own database.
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

/** The Remove button of `country`'s row, by its name. */
const removeButton = async (country: string) =>
  within(await grid()).getByRole("button", { name: `Remove ${country}` });

/** Clicks `country`'s Remove, and returns the dialog it opens. */
async function openRemove(country: string) {
  fireEvent.click(await removeButton(country));
  return within(
    await screen.findByRole("dialog", { name: `Remove ${country}?` }),
  );
}

/** Clicks `country`'s Remove, then Remove in its dialog. */
async function remove(country: string) {
  const dialog = await openRemove(country);
  fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
}

/** Lists `country` as `days`, as another Administrator would. */
async function listedMeanwhile(country: "GB" | "FR", days = [1, 2, 3, 4, 5]) {
  await owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days: days as never,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
}

/** The Changes to `country`'s Working week, newest first. */
async function changesOf(country: "GB" | "FR") {
  const { id } = await owner
    .selectFrom("workingWeeks")
    .select("id")
    .where("country", "=", country)
    .executeTakeFirstOrThrow();
  const { changes } = await readHistory(db, { record: "working-week", id });
  return changes;
}

describe("Remove, at the end of each Working weeks row", () => {
  it("is an icon-only button labelled for its Country, on every row", async () => {
    renderAt("/working-weeks", data);

    const button = await removeButton("Saudi Arabia");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg")).toHaveClass("size-4");
    expect(
      within(await grid()).getAllByRole("button", { name: /^Remove / }),
    ).toHaveLength(13);
  });

  it("asks first, then takes the Country off the grid, with a toast", async () => {
    await listedMeanwhile("GB", [1, 2, 3, 4, 7]);
    renderAt("/working-weeks", data);

    const dialog = await openRemove("United Kingdom");
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "It goes back to Monday to Friday, for every day, past and future. You can add it again, then set its days.",
    );
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await listed()).toContain("United Kingdom");

    await remove("United Kingdom");

    expect(await findToast("status")).toHaveTextContent(
      "Removed United Kingdom",
    );
    await waitFor(async () =>
      expect(await listed()).not.toContain("United Kingdom"),
    );
    expect(await listedWeek(data, "GB")).toBeUndefined();
  });

  it("records a Removed Change by the Administrator", async () => {
    await listedMeanwhile("FR", [1, 2, 3, 4, 7]);
    renderAt("/working-weeks", data);

    await remove("France");

    await findToast("status");
    expect((await changesOf("FR"))[0]).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: expect.objectContaining({ name: "Alice" }),
        before: { days: [1, 2, 3, 4, 7], removed: false },
        after: { days: [1, 2, 3, 4, 5], removed: true },
      }),
    );
  });

  it("offers a removed Country to Add, which brings it back at Monday to Friday, its History continuing", async () => {
    await listedMeanwhile("GB", [1, 2, 3, 4, 7]);
    renderAt("/working-weeks", data);
    await remove("United Kingdom");
    await waitFor(async () =>
      expect(await listed()).not.toContain("United Kingdom"),
    );

    const select = within(
      await screen.findByRole("form", { name: "Add a Country" }),
    ).getByRole("combobox", { name: "Country" });
    fireEvent.click(select);
    fireEvent.keyDown(select, { key: "Enter" });
    fireEvent.click(
      await screen.findByRole("option", { name: "United Kingdom" }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("form", { name: "Add a Country" }),
      ).getByRole("button", { name: "Add Country" }),
    );

    await waitFor(async () =>
      expect(await listed()).toContain("United Kingdom"),
    );
    expect(await listedWeek(data, "GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
    // Listed meanwhile with no Change, so its History starts at Remove.
    expect((await changesOf("GB")).map(({ kind }) => kind)).toEqual([
      "added",
      "edited",
    ]);
  });

  it("refuses a Country removed since the page opened, with a toast, and shows it gone", async () => {
    await listedMeanwhile("GB");
    renderAt("/working-weeks", data);
    const dialog = await openRemove("United Kingdom");
    await data.removeWorkingWeek("GB");

    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove United Kingdom: it isn’t listed",
    );
    await waitFor(async () =>
      expect(await listed()).not.toContain("United Kingdom"),
    );
    expect(await changesOf("GB")).toHaveLength(1);
  });

  it("keeps its dialog open when the network fails, saying so inside", async () => {
    await listedMeanwhile("FR");
    renderAt("/working-weeks", data, { server: networkFailure });

    const dialog = await openRemove("France");
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove France: something went wrong. Try again.",
    );
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await listed()).toContain("France");
  });
});
