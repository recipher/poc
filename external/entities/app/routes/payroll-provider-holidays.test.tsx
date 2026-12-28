import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";

// The cases add Payroll providers and their Closures and Worked Holidays,
// so they get their own database. The tab is the Legal Entity's, tested in
// full in legal-entity-holidays.test.tsx: these show it on a Payroll
// provider's page, writing its own days.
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

/** Adds an External Payroll provider in GB, in `region` if given. */
async function addPayrollProvider(name: string, region: string | null = null) {
  const added = await data.addPayrollProvider({
    name,
    kind: "external",
    country: "GB",
    region,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** The Payroll provider with `id`, as the Party whose days these are. */
const partyOf = (id: string) => ({ party: "payrollProvider", id }) as const;

/** The tab's rows, once they show, each as its text, but its Remove. */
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

/** Adds a Closure on `date`, named `name` if given, from the Add form. */
async function addClosure(date: string, name?: string) {
  const form = within(
    await screen.findByRole("form", { name: "Add a Closure" }),
  );
  await pickDate(form.getByRole("button", { name: "Date" }), date);
  if (name) {
    fireEvent.change(form.getByRole("textbox", { name: /Name/ }), {
      target: { value: name },
    });
  }
  fireEvent.click(form.getByRole("button", { name: "Add" }));
}

/** The Payroll provider's Changes, newest first, once they show. */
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

describe("/providers/:id/holidays, the Holidays tab", () => {
  it("is the page's third tab, at the current year, keeping the list's search", async () => {
    const id = await addPayrollProvider("Tab Payroll");
    renderAt(`/providers/${id}/holidays?kind=external`, data);

    await rows();
    const tabs = within(
      screen.getByRole("navigation", { name: "Payroll provider" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Used by",
      "Members",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[2]).toHaveAttribute(
      "href",
      `/providers/${id}/holidays?kind=external`,
    );
    expect(tabs[2]).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("combobox", { name: "Year" })).toHaveTextContent(
      "2026",
    );
  });

  it("lists its Country's Holidays and its Region's, and stays the tab at another year", async () => {
    const id = await addPayrollProvider("Scots Payroll", "GB-SCT");
    renderAt(`/providers/${id}/holidays/2027?kind=external`, data);

    expect(await rows()).toContain("30 NovSaint Andrew's DayScotland");
    expect(
      within(
        screen.getByRole("navigation", { name: "Payroll provider" }),
      ).getByRole("link", { name: "Holidays" }),
    ).toHaveAttribute("aria-current", "page");

    const year = screen.getByRole("combobox", { name: "Year" });
    fireEvent.click(year);
    fireEvent.keyDown(year, { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "2028" }));

    await waitFor(() =>
      expect(location()).toBe(`/providers/${id}/holidays/2028?kind=external`),
    );
  });

  it("is not found for an unknown Payroll provider, or a year that isn't four digits", async () => {
    const id = await addPayrollProvider("Not Found Payroll");
    for (const url of [
      "/providers/01KJ4M8Z2B3W5Q6R7T8V9XYZZZ/holidays",
      `/providers/${id}/holidays/31`,
    ]) {
      renderAt(url, data);
      expect(
        await screen.findByRole("heading", { name: /not found/i }),
      ).toBeVisible();
    }
  });
});

describe("a Payroll provider's Closures and Worked Holidays", () => {
  it("adds a Closure, with a toast, showing its year, and records it in Changes", async () => {
    const id = await addPayrollProvider("Closing Payroll");
    renderAt(`/providers/${id}/holidays/2026?kind=external`, data);

    await addClosure("2027-12-24", "Christmas Eve");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added Closure on 24 Dec 2027",
    );
    await waitFor(() =>
      expect(location()).toBe(`/providers/${id}/holidays/2027?kind=external`),
    );
    expect(await rows()).toContain("24 DecChristmas EveClosure");
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: alice,
      after: { closure: { date: "2027-12-24", name: "Christmas Eve" } },
    });
  });

  it("removes a Closure", async () => {
    const id = await addPayrollProvider("Reopening Payroll");
    await data.addClosure(partyOf(id), { date: "2026-12-24", name: null });
    renderAt(`/providers/${id}/holidays/2026`, data);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Closure on 24 Dec 2026",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Removed Closure on 24 Dec 2026",
    );
    await waitFor(async () =>
      expect(await rows()).not.toContain("24 DecClosure"),
    );
  });

  it("removes a Holiday, making it Worked, and restores it", async () => {
    const id = await addPayrollProvider("Working Payroll");
    renderAt(`/providers/${id}/holidays/2026`, data);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Holiday on 25 Dec 2026",
      }),
    );
    await waitFor(async () =>
      expect(await rows()).toContain("25 DecChristmas DayWorked"),
    );
    expect(await data.findPartyHolidays(partyOf(id), 2026)).toMatchObject({
      days: expect.arrayContaining([
        expect.objectContaining({ name: "Christmas Day", worked: true }),
      ]) as unknown,
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Restore Holiday on 25 Dec 2026" }),
    );

    expect(
      await screen.findByText("Restored Holiday on 25 Dec 2026"),
    ).toBeVisible();
    await waitFor(async () =>
      expect(await rows()).toContain("25 DecChristmas Day"),
    );
  });

  it("refuses a Closure on a date it works, saying why", async () => {
    const id = await addPayrollProvider("Worked Closure Payroll");
    await data.addWorkedHoliday(partyOf(id), "2026-12-25");
    renderAt(`/providers/${id}/holidays/2026`, data);

    await addClosure("2026-12-25");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add Closure on 25 Dec 2026: it’s a Worked Holiday",
    );
  });

  it("refuses a change once it's Archived meanwhile, saying its Payroll provider was", async () => {
    const id = await addPayrollProvider("Archived Meanwhile Payroll");
    renderAt(`/providers/${id}/holidays/2026`, data);
    const remove = await screen.findByRole("button", {
      name: "Remove Holiday on 25 Dec 2026",
    });
    await data.archivePayrollProvider(id);

    fireEvent.click(remove);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove Holiday on 25 Dec 2026: its Payroll provider was archived",
    );
  });

  it("shows an Archived Payroll provider's tab without Add, Remove or Restore", async () => {
    const id = await addPayrollProvider("Archived Payroll");
    await data.addClosure(partyOf(id), { date: "2026-12-24", name: null });
    await data.addWorkedHoliday(partyOf(id), "2026-12-25");
    await data.archivePayrollProvider(id);
    renderAt(`/providers/${id}/holidays/2026`, data);

    expect(await rows()).toContain("24 DecClosure");
    expect(await rows()).toContain("25 DecChristmas DayWorked");
    expect(
      screen.queryByRole("form", { name: "Add a Closure" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Restore holiday/ }),
    ).toBeNull();
  });
});

describe("/providers/:id/changes, of Closures and Worked Holidays", () => {
  it("shows a Closure and a Worked Holiday added and removed, by weekday, date and name, or None", async () => {
    const id = await addPayrollProvider("History Payroll");
    await data.addClosure(partyOf(id), {
      date: "2026-12-24",
      name: "Christmas Eve",
    });
    await data.removeClosure(partyOf(id), "2026-12-24");
    await data.addWorkedHoliday(partyOf(id), "2026-12-25");
    await data.removeWorkedHoliday(partyOf(id), "2026-12-25");
    renderAt(`/providers/${id}/changes`, data);

    const [restored, worked, reopened, closed] = await changes();
    expect(closed).toHaveTextContent(/^Edited\s*Alice/);
    expect(fieldsOf(closed!)).toEqual({
      Closure: "None → Thu 24 Dec 2026 · Christmas Eve",
    });
    expect(fieldsOf(reopened!)).toEqual({
      Closure: "Thu 24 Dec 2026 · Christmas Eve → None",
    });
    expect(fieldsOf(worked!)).toEqual({
      "Worked Holiday": "None → Fri 25 Dec 2026",
    });
    expect(fieldsOf(restored!)).toEqual({
      "Worked Holiday": "Fri 25 Dec 2026 → None",
    });
  });
});
