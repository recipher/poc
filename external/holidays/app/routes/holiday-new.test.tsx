import { testDb } from "@poc/db/testing";
import { networkFailure, serverError } from "@poc/ui/react-router.testing";
import { expectNoToast, findToast, pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { location, renderAt, watchEnabledAgain } from "../test/render";
import { snapshotsOf } from "../test/outbox";

// The tests add Holidays, so they get their own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const form = () => within(screen.getByRole("region", { name: "New Holiday" }));
const field = (label: RegExp | string) => form().getByLabelText(label);

function type(label: RegExp | string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/**
 * Saves as a browser that doesn't check the form's attributes would, so the
 * server's validation is what answers.
 */
function saveUnchecked() {
  form().getByRole("button", { name: /^Save/ }).closest("form")!.noValidate =
    true;
  fireEvent.click(form().getByRole("button", { name: /^Save/ }));
}

/** Moves focus out of the field labelled `label`, as tabbing away does. */
const leave = (label: RegExp | string) => fireEvent.focusOut(field(label));

/** Opens Add for the United Kingdom's 2026, with the Countries' search. */
async function openAdd(search = "?q=uni") {
  renderAt(`/countries/gb/2026/holidays/new${search}`, data);
  await screen.findByRole("region", { name: "New Holiday" });
}

/** The error shown for, and describing, the field labelled `label`. */
function errorFor(label: RegExp | string) {
  const input = field(label);
  expect(input).toHaveAttribute("aria-invalid", "true");
  // A date picker's description starts with its value.
  const help = input.getAttribute("aria-describedby")!.split(" ").at(-1)!;
  return document.getElementById(help)?.textContent;
}

/** The Holiday whose page is open: its Details' values, by label. */
async function openHoliday(name: string) {
  const holiday = within(await screen.findByRole("article", { name }));
  return Object.fromEntries(
    [...holiday.getByText("Date").closest("dl")!.querySelectorAll("dt")].map(
      (label) => [label.textContent, label.nextElementSibling!.textContent],
    ),
  );
}

describe("adding a Holiday", () => {
  it("opens a blank form from the year's Add, keeping the search, in place of the Holiday", async () => {
    renderAt("/countries/gb/2026?q=uni", data);

    const add = await screen.findByRole("link", { name: "Add" });
    expect(add).toHaveAttribute(
      "href",
      "/countries/gb/2026/holidays/new?q=uni",
    );
    fireEvent.click(add);

    await screen.findByRole("region", { name: "New Holiday" });
    expect(field("Name")).toHaveValue("");
    for (const label of ["Date", /Observed date/]) {
      expect(field(label)).toHaveTextContent("Choose a date");
    }
    // Its Date's calendar offers only the year's days.
    fireEvent.click(field("Date"));
    const years = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Choose the Year",
    });
    expect([...years.options].map((option) => option.value)).toEqual(["2026"]);
    expect(
      screen.getByRole("region", { name: "Holidays" }),
    ).toBeInTheDocument();
  });

  it("saves it, then shows its page with a toast, keeping the search", async () => {
    await openAdd("?q=uni&size=5");

    type("Name", "  Christmas Day  ");
    await pickDate(field("Date"), "2026-12-25");
    await pickDate(field(/Observed date/), "2026-12-28");
    saveUnchecked();

    expect(await findToast("status")).toHaveTextContent("Added Christmas Day");
    expect(await openHoliday("Christmas Day")).toEqual({
      Name: "Christmas Day",
      Date: "25 Dec 2026",
      "Observed date": "28 Dec 2026",
      Regions: "Nationwide",
    });
    expect(location()).toMatch(
      /^\/countries\/gb\/2026\/holidays\/[0-9A-Z]{26}\?q=uni&size=5$/,
    );
    expect(
      within(screen.getByRole("article", { name: "Christmas Day" })).getByText(
        "Added by hand",
      ),
    ).toBeInTheDocument();
    // It's in the year's list.
    expect(
      within(screen.getByRole("region", { name: "Holidays" })).getByRole(
        "link",
        { name: /Christmas Day/ },
      ),
    ).toBeInTheDocument();
  });

  it("leaves exactly one Change, the add, by the Administrator", async () => {
    await openAdd("");

    type("Name", "Boxing Day");
    await pickDate(field("Date"), "2026-12-26");
    saveUnchecked();
    await screen.findByRole("article", { name: "Boxing Day" });
    fireEvent.click(screen.getByRole("link", { name: "Changes" }));

    const list = await screen.findByRole("list", { name: "Changes" });
    const changes = within(list)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement === list);
    expect(
      changes.map((change) => change.querySelector("header")!.textContent),
    ).toEqual(["AddedAlice"]);
  });

  it("saves an Observed date equal to the date as none", async () => {
    await openAdd();

    type("Name", "Spring Bank Holiday");
    await pickDate(field("Date"), "2026-05-25");
    await pickDate(field(/Observed date/), "2026-05-25");
    saveUnchecked();

    expect(await openHoliday("Spring Bank Holiday")).not.toHaveProperty(
      "Observed date",
    );
  });

  it("allows an Observed date in the next year, within 7 days", async () => {
    await openAdd();

    type("Name", "New Year's Eve");
    await pickDate(field("Date"), "2026-12-31");
    await pickDate(field(/Observed date/), "2027-01-07");
    saveUnchecked();

    expect(await openHoliday("New Year's Eve")).toMatchObject({
      "Observed date": "7 Jan 2027",
    });
  });

  it("goes back to the year from Cancel and from Back, keeping the search", async () => {
    await openAdd();

    expect(form().getByRole("link", { name: "Cancel" })).toHaveAttribute(
      "href",
      "/countries/gb/2026?q=uni",
    );
    expect(
      screen.getByRole("link", { name: "Back to Holidays" }),
    ).toHaveAttribute("href", "/countries/gb/2026?q=uni");

    fireEvent.click(form().getByRole("link", { name: "Cancel" }));
    await waitFor(() => expect(location()).toBe("/countries/gb/2026?q=uni"));
  });
});

describe("announcing an Add", () => {
  it("bumps its Country-year and announces it with the Holiday in it", async () => {
    // Ireland's 2026, which no other test here writes to.
    renderAt("/countries/ie/2026/holidays/new", data);
    await screen.findByRole("region", { name: "New Holiday" });

    type("Name", "St Brigid's Day");
    await pickDate(field("Date"), "2026-02-02");
    saveUnchecked();
    await screen.findByRole("article", { name: "St Brigid's Day" });

    expect(await snapshotsOf(db, "IE", 2026)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        country: "IE",
        year: 2026,
        version: 1,
        holidays: [
          { name: "St Brigid's Day", date: "2026-02-02", regions: [] },
        ],
      },
    ]);
  });
});

it("keeps Save disabled from the press until the Holiday shows", async () => {
  await openAdd();
  fireEvent.change(field("Name"), { target: { value: "Burns Night" } });
  await pickDate(field("Date"), "2026-01-25");
  const save = form().getByRole("button", { name: "Save" });
  const watched = watchEnabledAgain(save);

  fireEvent.click(save);
  await screen.findByRole("article", { name: "Burns Night" });

  expect(watched()).toEqual({ wasDisabled: true, again: false });
});

describe("Add's validation", () => {
  it.each([
    ["a missing name", "Name", "   ", "Enter a name"],
    [
      "a name over 100 characters",
      "Name",
      "x".repeat(101),
      "Keep the name to 100 characters or fewer",
    ],
  ])(
    "shows %s inline, keeping what was typed, with no toast",
    async (_, label, value, error) => {
      await openAdd();
      await pickDate(field("Date"), "2026-12-25");
      type(label, value);

      saveUnchecked();

      await waitFor(() => expect(errorFor(label)).toBe(error));
      expect(field(label)).toHaveValue(value);
      expect(location()).toBe("/countries/gb/2026/holidays/new?q=uni");
      await expectNoToast();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it("shows a missing date inline, with no toast", async () => {
    await openAdd();
    type("Name", "Christmas Day");

    saveUnchecked();

    await waitFor(() => expect(errorFor("Date")).toBe("Choose a date"));
    expect(field("Date")).toHaveTextContent("Choose a date");
    expect(location()).toBe("/countries/gb/2026/holidays/new?q=uni");
    await expectNoToast();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an Observed date more than 7 days from the date inline, keeping what was picked, with no toast", async () => {
    await openAdd();
    type("Name", "Christmas Day");
    await pickDate(field("Date"), "2026-12-25");
    await pickDate(field(/Observed date/), "2026-12-15");

    saveUnchecked();

    await waitFor(() =>
      expect(errorFor(/Observed date/)).toBe(
        "Enter an observed date within 7 days of the date",
      ),
    );
    expect(field(/Observed date/)).toHaveTextContent("15 Dec 2026");
    expect(location()).toBe("/countries/gb/2026/holidays/new?q=uni");
    await expectNoToast();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("allows a name of exactly 100 characters", async () => {
    await openAdd();
    type("Name", "y".repeat(100));
    await pickDate(field("Date"), "2026-03-01");

    saveUnchecked();

    expect(
      await screen.findByRole("article", { name: "y".repeat(100) }),
    ).toBeInTheDocument();
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the form as it was with an error toast when %s",
    async (_, server) => {
      renderAt("/countries/gb/2026/holidays/new", data, { server });
      await screen.findByRole("region", { name: "New Holiday" });
      type("Name", "Christmas Day");
      await pickDate(field("Date"), "2026-12-25");

      saveUnchecked();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t add Christmas Day: something went wrong. Try again.",
      );
      expect(field("Name")).toHaveValue("Christmas Day");
      expect(location()).toBe("/countries/gb/2026/holidays/new");
    },
  );
});

describe("Add's inline errors", () => {
  it("shows a field's error in place of its hint once the Administrator leaves it wrong, and the hint once it's fixed", async () => {
    await openAdd();

    expect(field("Date")).toHaveAccessibleDescription(
      "Choose a date A day in 2026",
    );
    leave("Date");

    expect(errorFor("Date")).toBe("Choose a date");
    // A field the Administrator hasn't been to stays quiet.
    expect(field("Name")).not.toHaveAttribute("aria-invalid");

    await pickDate(field("Date"), "2026-12-25");
    leave("Date");

    expect(field("Date")).toHaveAccessibleDescription(
      "25 Dec 2026 A day in 2026",
    );
    expect(field("Date")).not.toHaveAttribute("aria-invalid");
  });

  it("doesn't send a Save with errors, but goes to the first and counts them, then rechecks as the Administrator types", async () => {
    await openAdd();

    await pickDate(field(/Observed date/), "2026-12-01");
    fireEvent.click(form().getByRole("button", { name: /^Save/ }));

    expect(field("Name")).toHaveFocus();
    expect(errorFor("Name")).toBe("Enter a name");
    expect(errorFor("Date")).toBe("Choose a date");
    expect(
      form().getByRole("button", { name: "Save (2 to fix)" }),
    ).toBeInTheDocument();

    await pickDate(field("Date"), "2026-12-25");

    await waitFor(() =>
      expect(errorFor(/Observed date/)).toBe(
        "Enter an observed date within 7 days of the date",
      ),
    );
    expect(
      form().getByRole("button", { name: "Save (2 to fix)" }),
    ).toBeInTheDocument();
    expect(location()).toBe("/countries/gb/2026/holidays/new?q=uni");
    await expectNoToast();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("gives the Name an id and autocomplete a browser wouldn't fill with the Administrator's own name", async () => {
    await openAdd();

    expect(field("Name")).toHaveAttribute("id", "holiday-name");
    expect(field("Name")).toHaveAttribute("autocomplete", "off-holiday-name");
  });
});
