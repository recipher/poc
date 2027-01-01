import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { snapshotsOf } from "../test/outbox";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";

// The tests Remove and restore Holidays, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);
const bob = createHolidaysData(db, {
  id: "auth0|bob",
  name: "Bob",
  email: "bob@example.com",
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

/** Adds a Holiday to `year` of the United Kingdom, as an Administrator would. */
function added(name: string, date: string, year = 2026) {
  return data.addHoliday("GB", year, { name, date, observed: null });
}

/** Adds a Holiday to `country`'s 2026 as Sync would, untouched since. */
async function synced(name: string, date: string, country: "GB" | "FR" = "GB") {
  const id = `01KC${String(Math.random()).slice(2, 24).padEnd(22, "0")}`;
  await owner
    .insertInto("holidays")
    .values({
      id,
      country,
      year: 2026,
      name,
      date,
      uuid: crypto.randomUUID(),
      syncedName: name,
      syncedDate: date,
      syncedRegions: [],
      syncedListed: true,
      createdBy: { id: "system", name: "System", email: "" },
      updatedBy: { id: "system", name: "System", email: "" },
    })
    .execute();
  return id;
}

const holiday = (name: string) => within(screen.getByRole("article", { name }));
const holidaysColumn = () =>
  within(screen.getByRole("region", { name: "United Kingdom" }));
/** The year's rows, as their text. */
const rows = () =>
  holidaysColumn()
    .queryAllByRole("listitem")
    .map((row) => row.textContent);

/** The Holiday's Changes, newest first, as kind, Author and fields. */
async function changes(id: string) {
  const { changes } = await data.listChanges(id);
  return changes.map(({ kind, by, before, after }) => ({
    change: `${kind} by ${by.name}`,
    before,
    after,
  }));
}

/** Clicks Remove, then Remove in its dialog. */
async function remove(name: string) {
  fireEvent.click(holiday(name).getByRole("button", { name: "Remove" }));
  fireEvent.click(
    within(
      await screen.findByRole("dialog", { name: `Remove ${name}?` }),
    ).getByRole("button", { name: "Remove" }),
  );
}

describe("removing a Holiday", () => {
  it("asks to confirm, then shows it Removed, read-only and gone from the list, with a toast", async () => {
    const christmas = await added("Christmas Day", "2026-12-25");
    renderAt(`/countries/gb/2026/holidays/${christmas.id}?q=uni`, data);
    await screen.findByRole("article", { name: "Christmas Day" });
    await waitFor(() => expect(rows().join()).toContain("Christmas Day"));

    fireEvent.click(
      holiday("Christmas Day").getByRole("button", { name: "Remove" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Remove Christmas Day?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "It leaves the year’s list but still opens by its link. You can restore it from Show removed.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      holiday("Christmas Day").queryByText("Removed"),
    ).not.toBeInTheDocument();

    await remove("Christmas Day");
    expect(
      within(
        screen.getByRole("dialog", { name: "Remove Christmas Day?" }),
      ).getByRole("button", { name: "Remove" }),
    ).toBeDisabled();

    // While the dialog is open, the rest of the page is hidden from queries.
    await waitFor(() =>
      expect(holiday("Christmas Day").getByText("Removed")).toBeInTheDocument(),
    );
    expect(
      holiday("Christmas Day").getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(
      holiday("Christmas Day").queryByRole("link", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      holiday("Christmas Day").queryByRole("button", { name: "Remove" }),
    ).not.toBeInTheDocument();
    // Remove went with the dialog that asked, so focus is on the Holiday.
    await waitFor(() =>
      expect(
        screen.getByRole("article", { name: "Christmas Day" }),
      ).toHaveFocus(),
    );
    await waitFor(() => expect(rows().join()).not.toContain("Christmas Day"));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Removed Christmas Day",
    );
    expect(location()).toBe(
      `/countries/gb/2026/holidays/${christmas.id}?q=uni`,
    );
    expect((await changes(christmas.id))[0]).toEqual({
      change: "edited by Alice",
      before: { removed: false },
      after: { removed: true },
    });
  });

  it("says Sync won’t bring a Synced Holiday back", async () => {
    const id = await synced("Spring Bank Holiday", "2026-05-25");
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Spring Bank Holiday" });

    fireEvent.click(
      holiday("Spring Bank Holiday").getByRole("button", { name: "Remove" }),
    );

    expect(
      await screen.findByRole("dialog", {
        name: "Remove Spring Bank Holiday?",
      }),
    ).toHaveAccessibleDescription(
      "It leaves the year’s list but still opens by its link. Sync won’t bring it back; you can restore it from Show removed.",
    );
  });

  it("succeeds quietly when someone else Removed it first, leaving one Change", async () => {
    const boxing = await added("Boxing Day", "2026-12-26");
    renderAt(`/countries/gb/2026/holidays/${boxing.id}`, data);
    await screen.findByRole("article", { name: "Boxing Day" });
    await bob.removeHoliday(boxing.id);

    await remove("Boxing Day");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Removed Boxing Day",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect((await changes(boxing.id)).map(({ change }) => change)).toEqual([
      "edited by Bob",
      "added by Alice",
    ]);
  });
});

describe("restoring a Holiday", () => {
  it("lifts an Added Holiday's Remove without asking, back in the list and editable, with a toast", async () => {
    const easter = await added("Easter Monday", "2026-04-06");
    await data.removeHoliday(easter.id);
    renderAt(`/countries/gb/2026/holidays/${easter.id}?q=uni`, data);
    await screen.findByRole("article", { name: "Easter Monday" });
    expect(rows().join()).not.toContain("Easter Monday");

    fireEvent.click(
      holiday("Easter Monday").getByRole("button", { name: "Restore" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Easter Monday",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        holiday("Easter Monday").getByRole("link", { name: "Edit" }),
      ).toBeInTheDocument(),
    );
    expect(
      holiday("Easter Monday").queryByText("Removed"),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(rows().join()).toContain("Easter Monday"));
    expect(location()).toBe(`/countries/gb/2026/holidays/${easter.id}?q=uni`);
    expect((await changes(easter.id))[0]).toEqual({
      change: "edited by Alice",
      before: { removed: true },
      after: { removed: false },
    });
  });

  it("succeeds quietly when someone else restored it first, leaving no Change", async () => {
    const goodFriday = await added("Good Friday", "2026-04-03");
    await data.removeHoliday(goodFriday.id);
    renderAt(`/countries/gb/2026/holidays/${goodFriday.id}`, data);
    await screen.findByRole("article", { name: "Good Friday" });
    await bob.restoreHoliday(goodFriday.id);

    fireEvent.click(
      holiday("Good Friday").getByRole("button", { name: "Restore" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Good Friday",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect((await changes(goodFriday.id)).map(({ change }) => change)).toEqual([
      "edited by Bob",
      "edited by Alice",
      "added by Alice",
    ]);
  });
});

describe("announcing a Remove and a restore", () => {
  it("bumps the Country-year and announces it without the Removed Holiday, then with it again", async () => {
    // Germany's 2026, which no other test here writes to.
    const unity = await data.addHoliday("DE", 2026, {
      name: "German Unity Day",
      date: "2026-10-03",
      observed: null,
    });
    renderAt(`/countries/de/2026/holidays/${unity.id}`, data);
    await screen.findByRole("article", { name: "German Unity Day" });

    await remove("German Unity Day");
    await waitFor(() =>
      expect(
        holiday("German Unity Day").getByText("Removed"),
      ).toBeInTheDocument(),
    );
    fireEvent.click(
      holiday("German Unity Day").getByRole("button", { name: "Restore" }),
    );
    await waitFor(() =>
      expect(
        holiday("German Unity Day").queryByText("Removed"),
      ).not.toBeInTheDocument(),
    );

    const unityDay = {
      name: "German Unity Day",
      date: "2026-10-03",
      regions: [],
    };
    expect(await snapshotsOf(db, "DE", 2026)).toEqual([
      expect.objectContaining({ version: 1, holidays: [unityDay] }),
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        country: "DE",
        year: 2026,
        version: 2,
        holidays: [],
      },
      expect.objectContaining({ version: 3, holidays: [unityDay] }),
    ]);
  });

  it("announces a Synced Holiday handed back to Sync with what Sync last said", async () => {
    // France's 2026, which no other test here writes to.
    const id = await synced("Fête nationale", "2026-07-14", "FR");
    await data.editHoliday(id, {
      name: "Bastille Day",
      date: "2026-07-14",
      observed: null,
    });

    await data.restoreHoliday(id);

    expect((await snapshotsOf(db, "FR", 2026)).at(-1)).toEqual(
      expect.objectContaining({
        version: 2,
        holidays: [{ name: "Fête nationale", date: "2026-07-14", regions: [] }],
      }),
    );
  });
});

describe("a Remove or restore that fails unexpectedly", () => {
  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])(
    "keeps Remove's dialog open when %s, saying so inside, for another try",
    async (_, server) => {
      const burns = await added("Burns Night", "2026-01-25");
      renderAt(`/countries/gb/2026/holidays/${burns.id}`, data, { server });
      await screen.findByRole("article", { name: "Burns Night" });

      await remove("Burns Night");

      const dialog = within(
        screen.getByRole("dialog", { name: "Remove Burns Night?" }),
      );
      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "Couldn’t remove Burns Night: something went wrong. Try again.",
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(dialog.getByRole("button", { name: "Remove" })).toBeEnabled();

      fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(
        holiday("Burns Night").getByRole("button", { name: "Remove" }),
      ).toBeInTheDocument();
    },
  );

  it("keeps a restore's page as it was when the server errs, with an error toast", async () => {
    const may = await added("May Day", "2026-05-04");
    await data.removeHoliday(may.id);
    renderAt(`/countries/gb/2026/holidays/${may.id}`, data, {
      server: serverError,
    });
    await screen.findByRole("article", { name: "May Day" });

    fireEvent.click(
      holiday("May Day").getByRole("button", { name: "Restore" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore May Day: something went wrong. Try again.",
    );
    expect(holiday("May Day").getByText("Removed")).toBeInTheDocument();
  });
});

describe("Show removed", () => {
  it("lists the Removed Holidays too, struck through with their badge, until Hide removed", async () => {
    const twelfthNight = await added("Twelfth Night", "2027-01-05", 2027);
    await added("Hogmanay", "2027-12-31", 2027);
    await data.removeHoliday(twelfthNight.id);
    renderAt(`/countries/gb/2027?q=uni`, data);
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toContain("Hogmanay");

    const show = holidaysColumn().getByRole("link", { name: "Show removed" });
    expect(show).toHaveAttribute("href", "/countries/gb/2027?q=uni&removed=1");
    fireEvent.click(show);

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(location()).toBe("/countries/gb/2027?q=uni&removed=1");
    const removed = holidaysColumn().getByRole("link", {
      name: /Twelfth Night/,
    });
    expect(
      within(removed).getByText("Twelfth Night", { selector: "s" }),
    ).toBeInTheDocument();
    expect(within(removed).getByText("Removed")).toBeInTheDocument();
    expect(removed).toHaveAttribute(
      "href",
      `/countries/gb/2027/holidays/${twelfthNight.id}?q=uni&removed=1`,
    );
    const kept = holidaysColumn().getByRole("link", { name: /Hogmanay/ });
    expect(
      within(kept).queryByText("Hogmanay", { selector: "s" }),
    ).not.toBeInTheDocument();
    expect(within(kept).queryByText("Removed")).not.toBeInTheDocument();
    expect(
      holidaysColumn().getByRole("link", { name: "Hide removed" }),
    ).toHaveAttribute("href", "/countries/gb/2027?q=uni");
  });

  it("opens a Removed Holiday's link, read-only with Restore only", async () => {
    const holiday2025 = await added("Armistice Day", "2025-11-11", 2025);
    await data.removeHoliday(holiday2025.id);
    renderAt(`/countries/gb/2025/holidays/${holiday2025.id}`, data);

    const page = within(
      await screen.findByRole("article", { name: "Armistice Day" }),
    );
    expect(page.getByText("Removed")).toBeInTheDocument();
    expect(page.getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(page.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(
      page.queryByRole("button", { name: "Remove" }),
    ).not.toBeInTheDocument();
  });

  it("closes the open Holiday when it's toggled", async () => {
    const id = await synced("Battle of the Boyne", "2026-07-13");
    renderAt(`/countries/gb/2026/holidays/${id}?q=uni`, data);
    await screen.findByRole("article", { name: "Battle of the Boyne" });

    fireEvent.click(
      holidaysColumn().getByRole("link", { name: "Show removed" }),
    );

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2026?q=uni&removed=1"),
    );
    expect(
      screen.queryByRole("article", { name: "Battle of the Boyne" }),
    ).not.toBeInTheDocument();
  });

  it("keeps Show removed, but closes the open Holiday, when the year changes", async () => {
    const id = await synced("St Andrew's Day", "2026-11-30");
    renderAt(`/countries/gb/2026/holidays/${id}?removed=1`, data);
    await screen.findByRole("article", { name: "St Andrew's Day" });

    fireEvent.keyDown(
      holidaysColumn().getByRole("combobox", { name: "Year" }),
      { key: "Enter" },
    );
    fireEvent.click(await screen.findByRole("option", { name: "2027" }));

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2027?removed=1"),
    );
    expect(
      screen.queryByRole("article", { name: "St Andrew's Day" }),
    ).not.toBeInTheDocument();
  });

  it("keeps Show removed when another Country is picked", async () => {
    renderAt("/countries/gb/2026?q=aus&removed=1", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    expect(
      within(screen.getByRole("region", { name: "Holidays" })).getByRole(
        "link",
        { name: /Austria/ },
      ),
    ).toHaveAttribute("href", "/countries/at/2026?q=aus&removed=1");
  });
});
