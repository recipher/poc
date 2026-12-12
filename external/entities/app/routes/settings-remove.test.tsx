import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";

// The cases add and remove Working weeks, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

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
    renderAt("/settings/working-weeks", data);

    const button = await removeButton("Saudi Arabia");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg")).toHaveClass("size-4");
    expect(
      within(await grid()).getAllByRole("button", { name: /^Remove / }),
    ).toHaveLength(13);
  });

  it("takes the Country off the grid, with a toast, and asks nothing", async () => {
    await listedMeanwhile("GB", [1, 2, 3, 4, 7]);
    renderAt("/settings/working-weeks", data);

    fireEvent.click(await removeButton("United Kingdom"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Removed United Kingdom",
    );
    await waitFor(async () =>
      expect(await listed()).not.toContain("United Kingdom"),
    );
    expect(await data.workingWeekOf("GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
  });

  it("records a Removed Change by the Administrator", async () => {
    await listedMeanwhile("FR", [1, 2, 3, 4, 7]);
    renderAt("/settings/working-weeks", data);

    fireEvent.click(await removeButton("France"));

    await screen.findByRole("status");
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
    renderAt("/settings/working-weeks", data);
    fireEvent.click(await removeButton("United Kingdom"));
    await waitFor(async () =>
      expect(await listed()).not.toContain("United Kingdom"),
    );

    const select = within(
      await screen.findByRole("form", { name: "Add a country" }),
    ).getByRole("combobox", { name: "Country" });
    fireEvent.click(select);
    fireEvent.keyDown(select, { key: "Enter" });
    fireEvent.click(
      await screen.findByRole("option", { name: "United Kingdom" }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("form", { name: "Add a country" }),
      ).getByRole("button", { name: "Add" }),
    );

    await waitFor(async () =>
      expect(await listed()).toContain("United Kingdom"),
    );
    expect(await data.workingWeekOf("GB")).toEqual({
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
    renderAt("/settings/working-weeks", data);
    const button = await removeButton("United Kingdom");
    await data.removeWorkingWeek("GB");

    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove United Kingdom: it isn’t listed",
    );
    await waitFor(async () =>
      expect(await listed()).not.toContain("United Kingdom"),
    );
    expect(await changesOf("GB")).toHaveLength(1);
  });

  it("keeps the page as it was when the network fails, with an error toast", async () => {
    await listedMeanwhile("FR");
    renderAt("/settings/working-weeks", data, { server: networkFailure });

    fireEvent.click(await removeButton("France"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove France: something went wrong. Try again.",
    );
    expect(await listed()).toContain("France");
  });
});
