import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { location, renderAt, shownAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";

// The tests add Holidays, so they get their own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  // Roles are the User's, never recorded with a write.
  roles: ["administrator"],
};
const data = createHolidaysData(db, user);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const form = () => within(screen.getByRole("region", { name: "New holiday" }));
const field = (label: RegExp | string) => form().getByLabelText(label);

function type(label: RegExp | string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/**
 * Saves as a browser that doesn't check the form's attributes would, so the
 * server's validation is what answers.
 */
function saveUnchecked() {
  form().getByRole("button", { name: "Save" }).closest("form")!.noValidate =
    true;
  fireEvent.click(form().getByRole("button", { name: "Save" }));
}

/** Opens Add for the United Kingdom's 2026, with the Countries' search. */
async function openAdd(search = "?q=uni") {
  renderAt(`/countries/gb/2026/holidays/new${search}`, data);
  await screen.findByRole("region", { name: "New holiday" });
}

/** The error shown for, and describing, the field labelled `label`. */
function errorFor(label: RegExp | string) {
  const input = field(label);
  expect(input).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(input.getAttribute("aria-describedby")!)
    ?.textContent;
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

    await screen.findByRole("region", { name: "New holiday" });
    for (const label of ["Name", "Date", /Observed date/]) {
      expect(field(label)).toHaveValue("");
    }
    expect(field("Date")).toHaveAttribute("min", "2026-01-01");
    expect(field("Date")).toHaveAttribute("max", "2026-12-31");
    expect(
      screen.getByRole("region", { name: "United Kingdom" }),
    ).toBeInTheDocument();
  });

  it("saves it, then shows its page with a toast, keeping the search", async () => {
    await openAdd("?q=uni&size=5");

    type("Name", "  Christmas Day  ");
    type("Date", "2026-12-25");
    type(/Observed date/, "2026-12-28");
    saveUnchecked();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added Christmas Day",
    );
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
      within(screen.getByRole("region", { name: "United Kingdom" })).getByRole(
        "link",
        { name: /Christmas Day/ },
      ),
    ).toBeInTheDocument();
  });

  it("leaves exactly one Change, the add, by the Administrator", async () => {
    await openAdd("");

    type("Name", "Boxing Day");
    type("Date", "2026-12-26");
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
    type("Date", "2026-05-25");
    type(/Observed date/, "2026-05-25");
    saveUnchecked();

    expect(await openHoliday("Spring Bank Holiday")).toMatchObject({
      "Observed date": "None",
    });
  });

  it("allows an Observed date in the next year, within 7 days", async () => {
    await openAdd();

    type("Name", "New Year's Eve");
    type("Date", "2026-12-31");
    type(/Observed date/, "2027-01-07");
    saveUnchecked();

    expect(await openHoliday("New Year's Eve")).toMatchObject({
      "Observed date": "7 Jan 2027",
    });
  });

  it("goes back to the year from Cancel and from ←, keeping the search", async () => {
    await openAdd();

    expect(form().getByRole("link", { name: "Cancel" })).toHaveAttribute(
      "href",
      "/countries/gb/2026?q=uni",
    );
    const back = form().getByRole("link", { name: "United Kingdom 2026" });
    expect(back).toHaveAttribute("href", "/countries/gb/2026?q=uni");
    expect(shownAt(back)).toEqual({ sm: true, md: false, lg: false });

    fireEvent.click(form().getByRole("link", { name: "Cancel" }));
    await waitFor(() => expect(location()).toBe("/countries/gb/2026?q=uni"));
  });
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
    ["a missing date", "Date", "", "Enter a date"],
    ["a date outside the year", "Date", "2027-01-01", "Enter a date in 2026"],
    [
      "an Observed date more than 7 days from the date",
      /Observed date/,
      "2026-12-15",
      "Enter an observed date within 7 days of the date",
    ],
  ])(
    "shows %s inline, keeping what was typed, with no toast",
    async (_, label, value, error) => {
      await openAdd();
      type("Name", "Christmas Day");
      type("Date", "2026-12-25");
      type(label, value);

      saveUnchecked();

      await waitFor(() => expect(errorFor(label)).toBe(error));
      expect(field(label)).toHaveValue(value);
      expect(location()).toBe("/countries/gb/2026/holidays/new?q=uni");
      await expectNoToast();
    },
  );

  it("allows a name of exactly 100 characters", async () => {
    await openAdd();
    type("Name", "y".repeat(100));
    type("Date", "2026-03-01");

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
      await screen.findByRole("region", { name: "New holiday" });
      type("Name", "Christmas Day");
      type("Date", "2026-12-25");

      saveUnchecked();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't add Christmas Day: something went wrong. Try again.",
      );
      expect(field("Name")).toHaveValue("Christmas Day");
      expect(location()).toBe("/countries/gb/2026/holidays/new");
    },
  );
});
