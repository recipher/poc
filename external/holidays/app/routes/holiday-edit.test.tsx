import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { loadAsNavigation } from "../test/loader";
import { snapshotsOf } from "../test/outbox";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";
import { loader as editLoader } from "./holiday-edit";

// The tests edit Holidays, so they get their own database.
const db = await testDb<DB>();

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

/** Adds a Holiday to the United Kingdom's 2026, as an Administrator would. */
function added(
  name: string,
  date = "2026-12-25",
  observed: string | null = null,
) {
  return data.addHoliday("GB", 2026, { name, date, observed });
}

const form = (name: string) =>
  within(screen.getByRole("region", { name: `Edit ${name}` }));

function type(name: string, label: RegExp | string, value: string) {
  fireEvent.change(form(name).getByLabelText(label), { target: { value } });
}

/**
 * Saves as a browser that doesn't check the form's attributes would, so the
 * server's validation is what answers.
 */
function save(name: string) {
  const button = form(name).getByRole("button", { name: "Save" });
  button.closest("form")!.noValidate = true;
  fireEvent.click(button);
}

/** The Holiday whose page is open: its Details' values, by label. */
async function details(name: string) {
  const holiday = within(await screen.findByRole("article", { name }));
  return Object.fromEntries(
    [...holiday.getByText("Date").closest("dl")!.querySelectorAll("dt")].map(
      (label) => [label.textContent, label.nextElementSibling!.textContent],
    ),
  );
}

/** The Holiday's Changes, newest first, as their headers' text. */
async function changes(id: string) {
  const { changes } = await data.listChanges(id);
  return changes.map(({ kind, by }) => `${kind} by ${by.name}`);
}

describe("editing a Holiday", () => {
  it("opens from the Holiday's Edit, filled in, in place of the Holiday, keeping the search", async () => {
    const holiday = await added("Christmas Day", "2026-12-25", "2026-12-28");
    renderAt(`/countries/gb/2026/holidays/${holiday.id}?q=uni`, data);

    const edit = within(
      await screen.findByRole("article", { name: "Christmas Day" }),
    ).getByRole("link", { name: "Edit" });
    expect(edit).toHaveAttribute(
      "href",
      `/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`,
    );
    fireEvent.click(edit);

    await screen.findByRole("region", { name: "Edit Christmas Day" });
    const field = (label: RegExp | string) =>
      form("Christmas Day").getByLabelText(label);
    expect(field("Name")).toHaveValue("Christmas Day");
    expect(field("Date")).toHaveTextContent("25 Dec 2026");
    expect(field(/Observed date/)).toHaveTextContent("28 Dec 2026");
    // Its calendar offers only the year's days.
    fireEvent.click(field("Date"));
    const years = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Choose the Year",
    });
    expect([...years.options].map((option) => option.value)).toEqual(["2026"]);
    expect(
      screen.queryByRole("article", { name: "Christmas Day" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "United Kingdom" }),
    ).toBeInTheDocument();
  });

  it("saves it, then shows its page with a toast, keeping the search, with one Change", async () => {
    const holiday = await added("Boxing Day", "2026-12-26");
    renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`, data);
    await screen.findByRole("region", { name: "Edit Boxing Day" });

    type("Boxing Day", "Name", "St Stephen's Day");
    await pickDate(
      form("Boxing Day").getByLabelText(/Observed date/),
      "2026-12-28",
    );
    save("Boxing Day");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved St Stephen's Day",
    );
    expect(await details("St Stephen's Day")).toEqual({
      Name: "St Stephen's Day",
      Date: "26 Dec 2026",
      "Observed date": "28 Dec 2026",
      Regions: "Nationwide",
    });
    expect(location()).toBe(`/countries/gb/2026/holidays/${holiday.id}?q=uni`);
    expect(await changes(holiday.id)).toEqual([
      "edited by Alice",
      "added by Alice",
    ]);
    const [edit] = (await data.listChanges(holiday.id)).changes;
    expect(edit!.before).toEqual({ name: "Boxing Day", observed: null });
    expect(edit!.after).toEqual({
      name: "St Stephen's Day",
      observed: "2026-12-28",
    });
  });

  it("writes nothing for a save that changes nothing, yet says it saved", async () => {
    const holiday = await added("Easter Monday", "2026-04-06");
    renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit`, data);
    await screen.findByRole("region", { name: "Edit Easter Monday" });

    type("Easter Monday", "Name", "  Easter Monday ");
    save("Easter Monday");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Easter Monday",
    );
    await screen.findByRole("article", { name: "Easter Monday" });
    expect(await changes(holiday.id)).toEqual(["added by Alice"]);
  });

  it("shows what doesn't validate inline, keeping what was typed, with no toast", async () => {
    const holiday = await added("Good Friday", "2026-04-03");
    renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit`, data);
    await screen.findByRole("region", { name: "Edit Good Friday" });

    const observed = form("Good Friday").getByLabelText(/Observed date/);
    await pickDate(observed, "2026-04-20");
    save("Good Friday");

    await waitFor(() =>
      expect(observed).toHaveAttribute("aria-invalid", "true"),
    );
    expect(
      document.getElementById(observed.getAttribute("aria-describedby")!),
    ).toHaveTextContent("Enter an observed date within 7 days of the date");
    expect(observed).toHaveTextContent("20 Apr 2026");
    expect(location()).toBe(`/countries/gb/2026/holidays/${holiday.id}/edit`);
    await expectNoToast();
    expect(await changes(holiday.id)).toEqual(["added by Alice"]);
  });

  it("goes back to the Holiday from Cancel, and to the year from ←, keeping the search", async () => {
    const holiday = await added("Burns Night", "2026-01-25");
    renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`, data);
    await screen.findByRole("region", { name: "Edit Burns Night" });

    const page = `/countries/gb/2026/holidays/${holiday.id}?q=uni`;
    const back = form("Burns Night").getByRole("link", {
      name: "United Kingdom 2026",
    });
    expect(back).toHaveAttribute("href", "/countries/gb/2026?q=uni");
    expect(back.nextElementSibling).toBe(
      form("Burns Night").getByRole("heading", { name: "Edit Burns Night" }),
    );
    fireEvent.click(form("Burns Night").getByRole("link", { name: "Cancel" }));
    await waitFor(() => expect(location()).toBe(page));
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the form as it was with an error toast when %s",
    async (_, server) => {
      const holiday = await added("May Day", "2026-05-04");
      renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit`, data, {
        server,
      });
      await screen.findByRole("region", { name: "Edit May Day" });

      type("May Day", "Name", "Labour Day");
      save("May Day");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save Labour Day: something went wrong. Try again.",
      );
      expect(form("May Day").getByLabelText("Name")).toHaveValue("Labour Day");
      expect(location()).toBe(`/countries/gb/2026/holidays/${holiday.id}/edit`);
    },
  );
});

describe("announcing an Edit", () => {
  it("bumps its Country-year and announces it as edited", async () => {
    // The Netherlands' 2026, which no other test here writes to.
    const kingsDay = await data.addHoliday("NL", 2026, {
      name: "Koningsdag",
      date: "2026-04-27",
      observed: null,
    });
    renderAt(`/countries/nl/2026/holidays/${kingsDay.id}/edit`, data);
    await screen.findByRole("region", { name: "Edit Koningsdag" });

    type("Koningsdag", "Name", "King's Day");
    save("Koningsdag");
    await screen.findByRole("article", { name: "King's Day" });

    expect(await snapshotsOf(db, "NL", 2026)).toEqual([
      expect.objectContaining({ version: 1 }),
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        country: "NL",
        year: 2026,
        version: 2,
        holidays: [{ name: "King's Day", date: "2026-04-27", regions: [] }],
      },
    ]);
  });

  it("announces nothing for a save that changes nothing", async () => {
    // Belgium's 2026, which no other test here writes to.
    const holiday = await data.addHoliday("BE", 2026, {
      name: "Labour Day",
      date: "2026-05-01",
      observed: null,
    });
    renderAt(`/countries/be/2026/holidays/${holiday.id}/edit`, data);
    await screen.findByRole("region", { name: "Edit Labour Day" });

    save("Labour Day");
    await screen.findByRole("article", { name: "Labour Day" });

    expect(await snapshotsOf(db, "BE", 2026)).toEqual([
      expect.objectContaining({ version: 1 }),
    ]);
  });
});

describe("an Edit and a Remove at once", () => {
  it("leaves an Edit saved after someone else Removed the Holiday for its read-only page, saying so", async () => {
    const holiday = await added("Halloween", "2026-10-31");
    renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`, data);
    await screen.findByRole("region", { name: "Edit Halloween" });
    await bob.removeHoliday(holiday.id);

    type("Halloween", "Name", "All Hallows' Eve");
    save("Halloween");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save Halloween: it was removed by someone else",
    );
    const page = within(
      await screen.findByRole("article", { name: "Halloween" }),
    );
    expect(page.getByText("Removed")).toBeInTheDocument();
    expect(page.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(location()).toBe(`/countries/gb/2026/holidays/${holiday.id}?q=uni`);
    expect(await changes(holiday.id)).toEqual([
      "edited by Bob",
      "added by Alice",
    ]);
  });

  it("opens a Removed Holiday's edit URL as its read-only page", async () => {
    const holiday = await added("Bonfire Night", "2026-11-05");
    await data.removeHoliday(holiday.id);
    renderAt(`/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`, data);

    await screen.findByRole("article", { name: "Bonfire Night" });
    expect(location()).toBe(`/countries/gb/2026/holidays/${holiday.id}?q=uni`);
  });
});

describe("an Edit's URL", () => {
  it("opens on a client-side navigation, whose request is its `.data`", async () => {
    const holiday = await added("Burns Night", "2026-01-25");

    const loaded = await loadAsNavigation(
      editLoader,
      `/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`,
      { country: "gb", year: "2026", id: holiday.id },
      data,
    );

    expect(loaded).toMatchObject({ holiday: { name: "Burns Night" } });
  });

  it("redirects a Holiday under the wrong year to its own", async () => {
    const holiday = await added("Hogmanay", "2026-12-31");
    renderAt(`/countries/gb/2027/holidays/${holiday.id}/edit?q=uni`, data);

    await screen.findByRole("region", { name: "Edit Hogmanay" });
    expect(location()).toBe(
      `/countries/gb/2026/holidays/${holiday.id}/edit?q=uni`,
    );
  });

  it("shows an unknown Holiday's not-found", async () => {
    renderAt(
      "/countries/gb/2026/holidays/01KC9999999999999999999999/edit",
      data,
    );

    expect(
      await screen.findByRole("heading", { name: "Holiday not found" }),
    ).toBeInTheDocument();
  });
});
