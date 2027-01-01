import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { seededCountryYears } from "../../db/seeded-holiday-country-years.ts";
import { seededLegalEntities } from "../../db/seeded-legal-entities.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { location, renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";
import { expectNoToast, findToast } from "../test/toasts";

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

beforeEach(() => {
  // Not the timers, which the page's loads wait on.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

async function addLegalEntity(legalName: string, region: string | null = null) {
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "GB",
    region,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

async function rows() {
  const list = await screen.findByRole("list", { name: "Holidays" });
  return within(list)
    .getAllByRole("listitem")
    .map((row) =>
      [...row.childNodes]
        .filter((node) => node.nodeName !== "FORM")
        .map((node) => node.textContent)
        .join(""),
    );
}

const addForm = async () =>
  within(await screen.findByRole("form", { name: "Add a Closure" }));

async function addClosure(date: string, name?: string) {
  const form = await addForm();
  await pickDate(form.getByRole("button", { name: /^Date/ }), date);
  if (name) {
    fireEvent.change(form.getByRole("textbox", { name: /Name/ }), {
      target: { value: name },
    });
  }
  fireEvent.click(form.getByRole("button", { name: "Add Closure" }));
}

const acmeLtd = seededLegalEntities.find(
  ({ legalName }) => legalName === "Acme Construction Ltd",
)!;

describe("/entities/:id/holidays, the Holidays tab", () => {
  it("is the page's third tab, at the current year, keeping the list's search", async () => {
    const id = await addLegalEntity("Recipher Tab Ltd");
    renderAt(`/entities/${id}/holidays?q=recipher`, data);

    await rows();
    const tabs = within(
      screen.getByRole("navigation", { name: "Legal Entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[3]).toHaveAttribute(
      "href",
      `/entities/${id}/holidays?q=recipher`,
    );
    expect(tabs[3]).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("combobox", { name: "Year" })).toHaveTextContent(
      "2026",
    );
  });

  it("lists the year's whole-Country Holidays, with their Observed dates", async () => {
    const id = await addLegalEntity("Recipher Rows Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);

    expect(await rows()).toEqual([
      "1 JanNew Year's Day",
      "3 AprGood Friday",
      "4 MayEarly May Bank Holiday",
      "25 MaySpring Bank Holiday",
      "25 DecChristmas Day",
      "26 DecBoxing DayObserved 28 Dec",
    ]);
  });

  it("lists its Region's Holidays too, by the Region's name", async () => {
    const id = await addLegalEntity("Recipher Scotland Ltd", "GB-SCT");
    renderAt(`/entities/${id}/holidays/2026`, data);

    expect(await rows()).toContain("30 NovSaint Andrew's DayScotland");
  });

  it("is still the Holidays tab at another year, and the year chooser moves between years", async () => {
    const id = await addLegalEntity("Recipher Years Ltd");
    renderAt(`/entities/${id}/holidays/2027?q=recipher`, data);

    expect(await rows()).toContain("1 JanNew Year's Day");
    expect(
      within(
        screen.getByRole("navigation", { name: "Legal Entity" }),
      ).getByRole("link", { name: "Holidays" }),
    ).toHaveAttribute("aria-current", "page");

    const year = screen.getByRole("combobox", { name: "Year" });
    fireEvent.click(year);
    fireEvent.keyDown(year, { key: "Enter" });
    const offered = await screen.findAllByRole("option");
    expect(offered.map((option) => option.textContent)).toEqual(
      seededCountryYears
        .filter(({ country }) => country === "GB")
        .map(({ year }) => String(year)),
    );
    fireEvent.click(screen.getByRole("option", { name: "2028" }));

    await waitFor(() =>
      expect(location()).toBe(`/entities/${id}/holidays/2028?q=recipher`),
    );
    expect(await screen.findByText("Christmas Day")).toBeVisible();
  });

  it("says when the Copy doesn't hold the Country-year yet, and still adds a Closure", async () => {
    const id = await addLegalEntity("Recipher Unheld Ltd");
    renderAt(`/entities/${id}/holidays/2031`, data);

    expect(
      await screen.findByText("No Holidays for United Kingdom 2031 yet"),
    ).toBeVisible();

    await addClosure("2031-01-02", "Winter shutdown");

    expect(await findToast("status")).toHaveTextContent(
      "Added Closure on 2 Jan 2031",
    );
    await waitFor(async () =>
      expect(await rows()).toEqual(["2 JanWinter shutdownClosure"]),
    );
  });

  it("is not found for an unknown Legal Entity, or a year that isn't four digits", async () => {
    const id = await addLegalEntity("Recipher Not Found Ltd");
    for (const url of [
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZZZ/holidays",
      `/entities/${id}/holidays/31`,
    ]) {
      renderAt(url, data);
      expect(
        await screen.findByRole("heading", { name: /not found/i }),
      ).toBeVisible();
    }
  });
});

describe("Add a Closure", () => {
  it("adds one with a name among the Holidays in date order, with a toast, and records it in Changes", async () => {
    const id = await addLegalEntity("Recipher Add Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);

    await addClosure("2026-12-24", "Christmas Eve");

    expect(await findToast("status")).toHaveTextContent(
      "Added Closure on 24 Dec 2026",
    );
    await waitFor(async () =>
      expect(await rows()).toContain("24 DecChristmas EveClosure"),
    );
    const listed = await rows();
    expect(listed.indexOf("24 DecChristmas EveClosure")).toBe(
      listed.indexOf("25 DecChristmas Day") - 1,
    );
    const { changes } = await data.listChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: alice,
      after: { closure: { date: "2026-12-24", name: "Christmas Eve" } },
    });
  });

  it("adds one without a name, in a past year, showing that year", async () => {
    const id = await addLegalEntity("Recipher Past Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);

    await addClosure("2025-08-15");

    await waitFor(() =>
      expect(location()).toBe(`/entities/${id}/holidays/2025`),
    );
    expect(await rows()).toEqual(["15 AugClosure"]);
  });

  it("refuses a second Closure on the same date, saying why", async () => {
    const id = await addLegalEntity("Recipher Twice Ltd");
    await data.addClosure(
      { party: "legalEntity", id },
      { date: "2026-12-24", name: null },
    );
    renderAt(`/entities/${id}/holidays/2026`, data);

    await addClosure("2026-12-24", "Again");

    const form = await addForm();
    expect(await form.findByText("It’s already a Closure")).toBeVisible();
    expect(
      form.getByRole("button", { name: /^Date/ }),
    ).toHaveAccessibleDescription(/It’s already a Closure$/);
    expect(form.getByRole("textbox", { name: /Name/ })).toHaveValue("Again");
    await expectNoToast();
    expect(await rows()).toContain("24 DecClosure");
  });

  it("keeps the page, with an error toast, when the save fails", async () => {
    const id = await addLegalEntity("Recipher Fails Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data, {
      server: networkFailure,
    });

    await addClosure("2026-12-24");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add Closure on 24 Dec 2026: something went wrong. Try again.",
    );
  });
});

describe("a Closure with no date", () => {
  it("is refused beside the date, before it's sent", async () => {
    const id = await addLegalEntity("Recipher Dateless Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);

    const form = await addForm();
    fireEvent.click(form.getByRole("button", { name: "Add Closure" }));

    expect(
      form.getByRole("button", { name: /^Date/ }),
    ).toHaveAccessibleDescription(/ Choose a date$/);
    await expectNoToast();
  });
});

describe("Remove, on a Closure", () => {
  it("removes it, with a toast, recording it in Changes", async () => {
    const id = await addLegalEntity("Recipher Remove Ltd");
    await data.addClosure(
      { party: "legalEntity", id },
      { date: "2026-12-24", name: "Christmas Eve" },
    );
    renderAt(`/entities/${id}/holidays/2026`, data);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Closure on 24 Dec 2026",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Removed Closure on 24 Dec 2026",
    );
    await waitFor(async () =>
      expect(await rows()).not.toContain("24 DecChristmas EveClosure"),
    );
    const { changes } = await data.listChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      before: { closure: { date: "2026-12-24", name: "Christmas Eve" } },
      after: { closure: null },
    });
  });
});

describe("Remove, on a Holiday", () => {
  it("makes it a Worked Holiday, still listed, marked Worked, with a toast, recording it in Changes", async () => {
    const id = await addLegalEntity("Recipher Works Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Christmas Day",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Removed Christmas Day",
    );
    await waitFor(async () =>
      expect(await rows()).toContain("25 DecChristmas DayWorked"),
    );
    expect(
      screen.queryByRole("button", { name: "Remove Christmas Day" }),
    ).toBeNull();
    const { changes } = await data.listChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: alice,
      after: { workedHoliday: "2026-12-25" },
    });
  });

  it("works a Holiday with an Observed date on its Observed date", async () => {
    const id = await addLegalEntity("Recipher Works Observed Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Boxing Day",
      }),
    );

    await waitFor(async () =>
      expect(await rows()).toContain("26 DecBoxing DayWorkedObserved 28 Dec"),
    );
    expect(
      await data.findPartyHolidays({ party: "legalEntity", id }, 2026),
    ).toMatchObject({
      days: expect.arrayContaining([
        expect.objectContaining({ name: "Boxing Day", worked: true }),
      ]) as unknown,
    });
  });

  it("refuses a date that's a Closure, saying why", async () => {
    const id = await addLegalEntity("Recipher Works Closed Ltd");
    renderAt(`/entities/${id}/holidays/2026`, data);
    const remove = await screen.findByRole("button", {
      name: "Remove Christmas Day",
    });
    await data.addClosure(
      { party: "legalEntity", id },
      { date: "2026-12-25", name: null },
    );

    fireEvent.click(remove);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove Christmas Day: it’s a Closure",
    );
  });
});

describe("Restore, on a Worked Holiday", () => {
  it("restores its Holiday, with a toast, recording it in Changes", async () => {
    const id = await addLegalEntity("Recipher Restores Ltd");
    await data.addWorkedHoliday({ party: "legalEntity", id }, "2026-12-25");
    renderAt(`/entities/${id}/holidays/2026`, data);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Restore Christmas Day",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Restored Christmas Day",
    );
    await waitFor(async () =>
      expect(await rows()).toContain("25 DecChristmas Day"),
    );
    const { changes } = await data.listChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      before: { workedHoliday: "2026-12-25" },
      after: { workedHoliday: null },
    });
  });

  it("shows one with no Holiday on its date by its date, with Restore, which takes it off the list", async () => {
    const id = await addLegalEntity("Recipher Restores Orphan Ltd");
    await data.addWorkedHoliday({ party: "legalEntity", id }, "2026-07-01");
    renderAt(`/entities/${id}/holidays/2026`, data);

    expect(await rows()).toContain("1 JulNo Holiday on this dateWorked");

    fireEvent.click(
      screen.getByRole("button", { name: "Restore Holiday on 1 Jul 2026" }),
    );

    await waitFor(async () =>
      expect(await rows()).not.toContain("1 JulNo Holiday on this dateWorked"),
    );
  });

  it("refuses one restored meanwhile, saying why", async () => {
    const id = await addLegalEntity("Recipher Restores Twice Ltd");
    await data.addWorkedHoliday({ party: "legalEntity", id }, "2026-12-25");
    renderAt(`/entities/${id}/holidays/2026`, data);
    const restore = await screen.findByRole("button", {
      name: "Restore Christmas Day",
    });
    await data.removeWorkedHoliday({ party: "legalEntity", id }, "2026-12-25");

    fireEvent.click(restore);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Christmas Day: it’s no longer worked",
    );
  });
});

describe("who sees Add, Remove and Restore", () => {
  const payrollManager: Grants = {
    "app:entities": ["can_view"],
    [`account:${acmeLtd.accountId}`]: [
      "can_view",
      "can_view_legal_entities",
      "can_view_paid_workers",
    ],
  };

  it("shows a Payroll manager the tab, with its Closures and Worked Holidays, but no Add, Remove or Restore", async () => {
    await data.addClosure(
      { party: "legalEntity", id: acmeLtd.id },
      { date: "2026-12-24", name: "Christmas Eve" },
    );
    await data.addWorkedHoliday(
      { party: "legalEntity", id: acmeLtd.id },
      "2026-12-25",
    );
    renderAt(`/entities/${acmeLtd.id}/holidays/2026`, data, {
      grants: payrollManager,
    });

    expect(await rows()).toContain("24 DecChristmas EveClosure");
    expect(await rows()).toContain("25 DecChristmas DayWorked");
    expect(
      screen.queryByRole("button", { name: /Restore holiday/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("form", { name: "Add a Closure" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("shows an Archived Legal Entity's tab to an Administrator without Add, Remove or Restore", async () => {
    const id = await addLegalEntity("Recipher Archived Ltd");
    await data.addClosure(
      { party: "legalEntity", id },
      { date: "2026-12-24", name: null },
    );
    await data.addWorkedHoliday({ party: "legalEntity", id }, "2026-12-25");
    await data.archiveLegalEntity(id);
    renderAt(`/entities/${id}/holidays/2026`, data);

    expect(await rows()).toContain("24 DecClosure");
    expect(
      screen.queryByRole("form", { name: "Add a Closure" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Restore holiday/ }),
    ).toBeNull();
  });
});
