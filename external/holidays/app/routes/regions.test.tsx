import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import {
  holidaysColumn,
  location,
  openFilters,
  pressBack,
  renderAt,
  rows,
} from "../test/render";

// The tests add Regions and Holidays, so they get their own database. Only
// the owner may add Regions, as Sync does.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
  await sql`truncate holidays, history, regions`.execute(owner);
  // The United Kingdom's Regions, as Sync takes them. France has none.
  await owner
    .insertInto("regions")
    .values([
      { code: "GB-ENG", country: "GB", name: "England" },
      { code: "GB-NIR", country: "GB", name: "Northern Ireland" },
      { code: "GB-SCT", country: "GB", name: "Scotland" },
      { code: "GB-WLS", country: "GB", name: "Wales" },
    ])
    .execute();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Adds a Holiday to the United Kingdom's 2026, as an Administrator would. */
function added(name: string, date: string, regions: string[] = []) {
  return data.addHoliday("GB", 2026, { name, date, observed: null, regions });
}

/** The open Holiday's Details' values, by label. */
async function details(name: string) {
  const holiday = within(await screen.findByRole("article", { name }));
  return Object.fromEntries(
    [...holiday.getByText("Date").closest("dl")!.querySelectorAll("dt")].map(
      (label) => [label.textContent, label.nextElementSibling!.textContent],
    ),
  );
}

/** Chooses `option` in the select of `within`. */
async function choose(
  within: Pick<ReturnType<typeof holidaysColumn>, "getByRole">,
  label: string,
  option: string,
) {
  fireEvent.keyDown(within.getByRole("combobox", { name: label }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}
const chooseRegion = async (option: string) =>
  choose(await openFilters(), "Region", option);
/** What narrows the list, and adds to it, in words. */
const chips = () =>
  holidaysColumn()
    .queryAllByRole("button", { name: /^Remove filter: / })
    .map((chip) => chip.getAttribute("aria-label")!.split(": ")[1]);

describe("the Region filter", () => {
  it("offers All Regions and each of a Country's Regions by name", async () => {
    renderAt("/countries/gb/2026", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    const region = (await openFilters()).getByRole("combobox", {
      name: "Region",
    });
    expect(region).toHaveTextContent("All Regions");
    fireEvent.keyDown(region, { key: "Enter" });

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "All Regions",
      "Nationwide only",
      "England",
      "Northern Ireland",
      "Scotland",
      "Wales",
    ]);
  });

  it("isn't there for a Country with no Regions", async () => {
    renderAt("/countries/fr/2026", data);
    await screen.findByRole("heading", { level: 2, name: "France" });

    const filters = await openFilters();
    expect(
      filters.queryByRole("combobox", { name: "Region" }),
    ).not.toBeInTheDocument();
    expect(
      filters.getByRole("switch", { name: "Show removed" }),
    ).toBeInTheDocument();
  });

  it("shows a Region's own Holidays and the nationwide ones, keeping the search", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    await added("Early May bank holiday", "2026-05-04", ["GB-ENG", "GB-SCT"]);
    renderAt("/countries/gb/2026?q=uni", data);
    await waitFor(() => expect(rows()).toHaveLength(4));

    await chooseRegion("Scotland");

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2026?q=uni&region=gb-sct"),
    );
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows()).toEqual([
      expect.stringContaining("New Year's Day"),
      expect.stringContaining("Early May bank holiday"),
      expect.stringContaining("St Andrew's Day"),
    ]);
    expect(chips()).toEqual(["Scotland"]);
  });

  it("shows only what the whole Country keeps", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    renderAt("/countries/gb/2026?q=uni", data);
    await waitFor(() => expect(rows()).toHaveLength(2));

    await chooseRegion("Nationwide only");

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2026?q=uni&region=nationwide"),
    );
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()).toEqual([expect.stringContaining("New Year's Day")]);
    expect(chips()).toEqual(["Nationwide only"]);
  });

  it("ignores Nationwide only for a Country with no Regions", async () => {
    await data.addHoliday("FR", 2026, {
      name: "Bastille Day",
      date: "2026-07-14",
      observed: null,
      regions: [],
    });
    renderAt("/countries/fr/2026?region=nationwide", data);

    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(chips()).toEqual([]);
  });
});

describe("a Region in the URL", () => {
  it("names itself when it leaves no Holidays, and can be cleared there", async () => {
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    renderAt("/countries/gb/2026?region=gb-sct&removed=1", data);

    expect(await screen.findByText("No Holidays match")).toBeInTheDocument();
    expect(screen.getByText("Filters in use: Scotland.")).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Clear filters" }).at(-1)!,
    );
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(location()).toBe("/countries/gb/2026?removed=1");
  });

  it("keeps the Countries' page when it changes", async () => {
    renderAt("/countries/gb/2026?page=2&region=gb-sct", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    fireEvent.click(
      screen.getByRole("button", { name: "Remove filter: Scotland" }),
    );

    await waitFor(() => expect(location()).toBe("/countries/gb/2026?page=2"));
  });

  it("goes back to every Region from All Regions", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    renderAt("/countries/gb/2026?region=gb-sct&removed=1", data);
    await waitFor(() => expect(rows()).toHaveLength(1));

    await chooseRegion("All Regions");

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2026?removed=1"),
    );
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it("closes the open Holiday when another Region is picked", async () => {
    const day = await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    renderAt(`/countries/gb/2026/holidays/${day.id}?q=uni`, data);
    await screen.findByRole("article", { name: "St Andrew's Day" });

    await chooseRegion("Wales");

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2026?q=uni&region=gb-wls"),
    );
    expect(
      screen.queryByRole("article", { name: "St Andrew's Day" }),
    ).not.toBeInTheDocument();
  });

  it("rides on the Holidays' links and the year picker, which closes the Holiday", async () => {
    const day = await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    renderAt(`/countries/gb/2026?q=uni&region=gb-sct`, data);

    const row = within(
      await screen.findByRole("region", { name: "Holidays" }),
    ).getByRole("link", { name: /St Andrew's Day/ });
    expect(row).toHaveAttribute(
      "href",
      `/countries/gb/2026/holidays/${day.id}?q=uni&region=gb-sct`,
    );
    fireEvent.click(row);
    await screen.findByRole("article", { name: "St Andrew's Day" });

    await choose(holidaysColumn(), "Year", "2027");

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2027?q=uni&region=gb-sct"),
    );
    expect(chips()).toEqual(["Scotland"]);
  });

  it("is dropped by picking another Country, which keeps the rest of the search", async () => {
    renderAt("/countries/gb/2026?q=f&removed=1&region=gb-sct", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    expect(screen.getByRole("link", { name: "France" })).toHaveAttribute(
      "href",
      "/countries/fr/2026?q=f&removed=1",
    );
  });

  it("lists every Region's Holidays for a Region that isn't the Country's", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    renderAt("/countries/gb/2026?region=fr-idf", data);

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(chips()).toEqual([]);
  });
});

describe("a year still on its way", () => {
  /** Opens the United Kingdom's 2026, whose next loads wait for the function it gives. */
  async function openSlowly(search = "") {
    let release = () => {};
    let arrives = Promise.resolve();
    renderAt(`/countries/gb/2026${search}`, data, {
      yearArrives: () => arrives,
    });
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });
    arrives = new Promise((done) => (release = done));
    return () => release();
  }

  it("keeps a Region chosen just before another year", async () => {
    const load = await openSlowly("?q=uni");

    await chooseRegion("Scotland");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await choose(holidaysColumn(), "Year", "2027");
    load();

    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2027?q=uni&region=gb-sct"),
    );
  });

  it("builds every link from what was asked for, and says it's loading", async () => {
    await added("New Year's Day", "2026-01-01");
    const load = await openSlowly();

    await chooseRegion("Scotland");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    const href = (name: RegExp | string) =>
      holidaysColumn().getByRole("link", { name }).getAttribute("href");
    await waitFor(() =>
      expect(href("Add")).toBe("/countries/gb/2026/holidays/new?region=gb-sct"),
    );
    expect(href(/New Year's Day/)).toMatch(/\?region=gb-sct$/);
    expect(href("Calendar")).toBe(
      "/countries/gb/2026?region=gb-sct&view=calendar",
    );
    expect(
      await holidaysColumn().findByText("Loading Holidays…"),
    ).toBeInTheDocument();
    load();
    expect(await holidaysColumn().findByText("1 Holiday")).toBeInTheDocument();
  });

  it("isn't loading while a Holiday opens", async () => {
    await added("New Year's Day", "2026-01-01");
    const load = await openSlowly();

    fireEvent.click(
      holidaysColumn().getByRole("link", { name: /New Year's Day/ }),
    );
    // As long as a list takes to say so.
    await new Promise((done) => setTimeout(done, 1200));

    expect(
      holidaysColumn().queryByText("Loading Holidays…"),
    ).not.toBeInTheDocument();
    load();
    await screen.findByRole("article", { name: "New Year's Day" });
  });
});

describe("a filter's place in the history", () => {
  it("is never a step of its own, even when it closes a Holiday", async () => {
    const day = await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    renderAt("/countries/gb/2026?q=uni", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });
    fireEvent.click(
      holidaysColumn().getByRole("link", { name: /St Andrew's/ }),
    );
    await waitFor(() => expect(location()).toContain(day.id));
    await screen.findByRole("article", { name: "St Andrew's Day" });

    await chooseRegion("Wales");
    await waitFor(() =>
      expect(location()).toBe("/countries/gb/2026?q=uni&region=gb-wls"),
    );
    pressBack();

    await waitFor(() => expect(location()).toBe("/countries/gb/2026?q=uni"));
  });
});

describe("a Holiday's Regions", () => {
  it("show abbreviated in the list, named in a tooltip, and nothing for a nationwide one", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("Early May bank holiday", "2026-05-04", ["GB-SCT", "GB-ENG"]);
    await added("Summer bank holiday", "2026-08-31", [
      "GB-ENG",
      "GB-NIR",
      "GB-SCT",
      "GB-WLS",
    ]);
    renderAt("/countries/gb/2026", data);
    await waitFor(() => expect(rows()).toHaveLength(3));

    expect(rows()).toEqual([
      "New Year's Day1 JanAdded by hand",
      "Early May bank holiday4 May · ENG, SCTEngland, ScotlandAdded by hand",
      "Summer bank holiday31 Aug · ENG, NIR, SCT, +1England, Northern Ireland, Scotland, WalesAdded by hand",
    ]);
    expect(holidaysColumn().getByTitle("England, Scotland")).toHaveTextContent(
      /^ENG, SCT/,
    );
  });

  it("show by full name on its Details", async () => {
    const day = await added("Early May bank holiday", "2026-05-04", [
      "GB-SCT",
      "GB-ENG",
    ]);
    renderAt(`/countries/gb/2026/holidays/${day.id}`, data);

    expect(await details("Early May bank holiday")).toMatchObject({
      Regions: "England, Scotland",
    });
  });

  it("show as Nationwide on its Details for none", async () => {
    const day = await added("New Year's Day", "2026-01-01");
    renderAt(`/countries/gb/2026/holidays/${day.id}`, data);

    expect(await details("New Year's Day")).toMatchObject({
      Regions: "Nationwide",
    });
  });

  it("show by full name, or Nationwide, on its Changes tab", async () => {
    const day = await added("St Andrew's Day", "2026-11-30");
    await data.editHoliday(day.id, {
      name: "St Andrew's Day",
      date: "2026-11-30",
      observed: null,
      regions: ["GB-SCT"],
    });
    renderAt(`/countries/gb/2026/holidays/${day.id}/changes`, data);

    const list = await screen.findByRole("list", { name: "Changes" });
    expect(
      within(list).getAllByText("Regions")[0]!.parentElement,
    ).toHaveTextContent(/^RegionsNationwide → Scotland$/);
  });
});

describe("the form's Regions", () => {
  const form = (name: string) => within(screen.getByRole("region", { name }));

  /** Opens the Regions multi-select and toggles each of `names`. */
  async function choose(formName: string, ...names: string[]) {
    fireEvent.click(form(formName).getByRole("combobox", { name: "Regions" }));
    const listbox = await screen.findByRole("listbox");
    for (const name of names) {
      fireEvent.click(within(listbox).getByRole("option", { name }));
    }
    fireEvent.keyDown(listbox, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument(),
    );
  }

  function save(formName: string) {
    const button = form(formName).getByRole("button", { name: "Save" });
    button.closest("form")!.noValidate = true;
    fireEvent.click(button);
  }

  it("aren't offered for a Country whose Regions Sync doesn't know", async () => {
    renderAt("/countries/fr/2026/holidays/new", data);
    await screen.findByRole("region", { name: "New Holiday" });

    expect(
      form("New Holiday").queryByRole("combobox", { name: "Regions" }),
    ).not.toBeInTheDocument();
  });

  it("start Nationwide on Add for every Region", async () => {
    renderAt("/countries/gb/2026/holidays/new", data);
    await screen.findByRole("region", { name: "New Holiday" });

    expect(
      form("New Holiday").getByRole("combobox", { name: "Regions" }),
    ).toHaveTextContent(/^Nationwide$/);
  });

  it("start Nationwide on Add while only those are shown", async () => {
    renderAt("/countries/gb/2026/holidays/new?region=nationwide", data);
    await screen.findByRole("region", { name: "New Holiday" });

    expect(
      form("New Holiday").getByRole("combobox", { name: "Regions" }),
    ).toHaveTextContent(/^Nationwide$/);
  });

  it("start on Add with the Region viewed, whose Add keeps it", async () => {
    renderAt("/countries/gb/2026?region=gb-sct", data);
    const add = await screen.findByRole("link", { name: "Add" });
    expect(add).toHaveAttribute(
      "href",
      "/countries/gb/2026/holidays/new?region=gb-sct",
    );
    fireEvent.click(add);
    await screen.findByRole("region", { name: "New Holiday" });

    expect(
      form("New Holiday").getByRole("combobox", { name: "Regions" }),
    ).toHaveTextContent(/^Scotland$/);
  });

  it("are saved as chosen on Add", async () => {
    renderAt("/countries/gb/2026/holidays/new", data);
    await screen.findByRole("region", { name: "New Holiday" });
    fireEvent.change(form("New Holiday").getByLabelText("Name"), {
      target: { value: "St Patrick's Day" },
    });
    await pickDate(form("New Holiday").getByLabelText("Date"), "2026-03-17");
    await choose("New Holiday", "Northern Ireland");

    save("New Holiday");

    expect(await details("St Patrick's Day")).toMatchObject({
      Regions: "Northern Ireland",
    });
  });

  it("are changed on Edit, an edit of their own", async () => {
    const day = await added("Early May bank holiday", "2026-05-04", ["GB-ENG"]);
    renderAt(`/countries/gb/2026/holidays/${day.id}/edit`, data);
    const name = "Edit Early May bank holiday";
    await screen.findByRole("region", { name });
    expect(
      form(name).getByRole("combobox", { name: "Regions" }),
    ).toHaveTextContent(/^England$/);

    await choose(name, "England", "Wales", "Scotland");
    save(name);

    expect(await details("Early May bank holiday")).toMatchObject({
      Regions: "Scotland, Wales",
    });
    const { changes } = await data.listChanges(day.id);
    expect(changes).toHaveLength(2);
  });

  it("only of the Country's are saved, any other shown inline", async () => {
    renderAt("/countries/gb/2026/holidays/new", data);
    await screen.findByRole("region", { name: "New Holiday" });
    fireEvent.change(form("New Holiday").getByLabelText("Name"), {
      target: { value: "Bastille Day" },
    });
    await pickDate(form("New Holiday").getByLabelText("Date"), "2026-07-14");
    // As a form from a stale page, or a hand-made post, would send.
    const stale = document.createElement("input");
    stale.type = "hidden";
    stale.name = "regions";
    stale.value = "FR-IDF";
    form("New Holiday")
      .getByRole("button", { name: "Save" })
      .closest("form")!
      .append(stale);

    save("New Holiday");

    const regions = form("New Holiday").getByRole("combobox", {
      name: "Regions",
    });
    await waitFor(() =>
      expect(regions).toHaveAttribute("aria-invalid", "true"),
    );
    expect(
      document.getElementById(regions.getAttribute("aria-describedby")!),
    ).toHaveTextContent("Choose only this Country’s Regions");
    expect(location()).toBe("/countries/gb/2026/holidays/new");
    expect((await data.listHolidays("GB", 2026)).length).toBe(0);

    // It stays while the Regions are as they were sent.
    fireEvent.change(form("New Holiday").getByLabelText("Name"), {
      target: { value: "Fête nationale" },
    });
    expect(regions).toHaveAttribute("aria-invalid", "true");
  });
});
