import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createRoutesStub,
  Outlet,
  RouterContextProvider,
  useLocation,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import { applyCountryYear } from "../data/holiday-country-years.server";
import { memberOf, ownerOf } from "../test/fga";
import { networkFailure, withServer } from "../test/server-action";
import { TestRoot } from "../test/test-root";
import { findToast, queryToast } from "../test/toasts";
import Account, {
  ErrorBoundary as AccountErrorBoundary,
  loader as accountLoader,
} from "./account";
import AccountHolidays, {
  action as holidaysAction,
  clientAction as holidaysClientAction,
  loader as holidaysLoader,
} from "./account-holidays";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests add Accounts and their days, so they get their own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const asAlice = createAccountData(db, alice, memoryPublisher(), fakeWriter());

// GB's 2026 and 2027 as Holidays announces them: Boxing Day 2026 is taken
// on the 28th, and Saint Andrew's Day is Scotland's alone.
await applyCountryYear(db, {
  country: "GB",
  year: 2026,
  version: 1,
  holidays: [
    { name: "New Year's Day", date: "2026-01-01", regions: [] },
    { name: "Saint Andrew's Day", date: "2026-11-30", regions: ["GB-SCT"] },
    { name: "Christmas Day", date: "2026-12-25", regions: [] },
    {
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
      regions: [],
    },
  ],
});
await applyCountryYear(db, {
  country: "GB",
  year: 2027,
  version: 1,
  holidays: [{ name: "New Year's Day", date: "2027-01-01", regions: [] }],
});

beforeEach(() => {
  // Not the timers, which the page's loads wait on.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

let added = 0;

/** Adds an Account in GB, by Alice, and resolves to its id. */
async function addAccount() {
  added += 1;
  const account = await asAlice.addAccount({
    name: `Novak ${added}`,
    ownerEmail: "mia@novak.test",
    plan: "Team",
    status: "Trial",
    country: "GB",
    region: null,
    customerSince: "2026-02-02",
    seats: 5,
  });
  if (!account.ok) throw new Error("Couldn't add the Account");
  return account.value.id;
}

/** The root, and the address it's at, for `location()`. */
function Root() {
  const { pathname, search } = useLocation();
  return (
    <>
      <TestRoot />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

const location = () => screen.getByTestId("location").textContent;

/** Renders the App at `url`, as an Administrator unless given `grants`. */
function renderAt(
  url: string,
  { grants, server }: { grants?: Grants; server?: () => never } = {},
) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, asAlice);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: Root,
        ErrorBoundary: () => <h1>Not found</h1>,
        children: [
          {
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/:id",
                Component: Account,
                ErrorBoundary: AccountErrorBoundary,
                loader: accountLoader,
                children: [
                  { index: true, Component: Outlet },
                  {
                    path: "holidays/:year?",
                    Component: AccountHolidays,
                    loader: holidaysLoader,
                    action: withServer(
                      holidaysClientAction,
                      server ?? holidaysAction,
                    ),
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    withFga(context, grants),
  );
  render(<Stub initialEntries={[url]} />);
}

/** The tab's rows, once they show, each as its text, but its buttons. */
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

/** The Add form, once it shows. */
const addForm = async () =>
  within(await screen.findByRole("form", { name: "Add a Closure" }));

/** Adds a Closure on `date`, named `name` if given, from the Add form. */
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

describe("/accounts/:id/holidays, the Holidays tab", () => {
  it("is a tab after Legal Entities, at the current year, keeping the list's search", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays?q=novak`);

    await rows();
    const tabs = within(
      screen.getByRole("navigation", { name: "Account" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Workers",
      "Legal Entities",
      "Holidays",
      "Notes",
      "Account members",
      "Changes",
    ]);
    expect(tabs[2]).toHaveAttribute("href", `/accounts/${id}/holidays?q=novak`);
    expect(tabs[2]).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("combobox", { name: "Year" })).toHaveTextContent(
      "2026",
    );
  });

  it("lists the year's whole-Country Holidays only, with their Observed dates", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2026`);

    expect(await rows()).toEqual([
      "1 JanNew Year's Day",
      "25 DecChristmas Day",
      "26 DecBoxing DayObserved 28 Dec",
    ]);
  });

  it("is still the Holidays tab at another year, and the year chooser moves between years", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2027?q=novak`);

    expect(await rows()).toEqual(["1 JanNew Year's Day"]);
    expect(
      within(screen.getByRole("navigation", { name: "Account" })).getByRole(
        "link",
        { name: "Holidays" },
      ),
    ).toHaveAttribute("aria-current", "page");

    const year = screen.getByRole("combobox", { name: "Year" });
    fireEvent.click(year);
    fireEvent.keyDown(year, { key: "Enter" });
    const offered = await screen.findAllByRole("option");
    expect(offered.map((option) => option.textContent)).toEqual([
      "2026",
      "2027",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "2026" }));

    await waitFor(() =>
      expect(location()).toBe(`/accounts/${id}/holidays/2026?q=novak`),
    );
    expect(await screen.findByText("Christmas Day")).toBeVisible();
  });

  it("says when the Copy doesn't hold the Country-year yet, and still adds a Closure", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2031`);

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

  it("is not found, beside the list, for an unknown Account or a year that isn't four digits", async () => {
    const id = await addAccount();
    for (const url of [
      "/accounts/01KJ4M8Z2B3W5Q6R7T8V9XYZZZ/holidays",
      `/accounts/${id}/holidays/31`,
    ]) {
      renderAt(url);
      await waitFor(() =>
        expect(
          screen.getByRole("region", { name: "Selected Account" }),
        ).toHaveTextContent(
          "Account not foundThe link may be wrong, or you may not have access. Choose another from the list.",
        ),
      );
      cleanup();
    }
  });
});

describe("Add a Closure", () => {
  it("adds one with a name among the Holidays in date order, with a toast, as a Change to the Account", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2026`);

    await addClosure("2026-12-24", "Christmas Eve");

    expect(await findToast("status")).toHaveTextContent(
      "Added Closure on 24 Dec 2026",
    );
    await waitFor(async () =>
      expect(await rows()).toEqual([
        "1 JanNew Year's Day",
        "24 DecChristmas EveClosure",
        "25 DecChristmas Day",
        "26 DecBoxing DayObserved 28 Dec",
      ]),
    );
    const { changes } = await asAlice.listChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      after: { closures: [{ date: "2026-12-24", name: "Christmas Eve" }] },
    });
  });

  it("adds one without a name, in a past year, showing that year", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2026`);

    await addClosure("2025-08-15");

    await waitFor(() =>
      expect(location()).toBe(`/accounts/${id}/holidays/2025`),
    );
    expect(await rows()).toEqual(["15 AugClosure"]);
  });

  it("refuses a second Closure on the same date, saying why", async () => {
    const id = await addAccount();
    await asAlice.addClosure(id, { date: "2026-12-24", name: null });
    renderAt(`/accounts/${id}/holidays/2026`);

    await addClosure("2026-12-24", "Again");

    expect(
      await screen.findByText("It’s already a Closure"),
    ).toBeInTheDocument();
    const form = await addForm();
    expect(form.getByRole("button", { name: /^Date/ })).toHaveTextContent(
      "24 Dec 2026",
    );
    expect(form.getByRole("textbox", { name: /Name/ })).toHaveValue("Again");
    expect(queryToast("alert")).not.toBeInTheDocument();
    expect(await rows()).toContain("24 DecClosure");
  });

  it("refuses a Closure on a Worked Holiday, saying why", async () => {
    const id = await addAccount();
    await asAlice.addWorkedHoliday(id, "2026-12-25");
    renderAt(`/accounts/${id}/holidays/2026`);

    await addClosure("2026-12-25");

    expect(
      await screen.findByText("It’s a Worked Holiday"),
    ).toBeInTheDocument();
  });

  it("keeps the page, with an error toast, when the save fails", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2026`, { server: networkFailure });

    await addClosure("2026-12-24");

    expect(await findToast("alert")).toHaveTextContent(
      "Couldn’t add Closure on 24 Dec 2026: something went wrong. Try again.",
    );
  });
});

describe("Remove and Restore", () => {
  it("removes a Closure, with a toast", async () => {
    const id = await addAccount();
    await asAlice.addClosure(id, { date: "2026-12-24", name: "Christmas Eve" });
    renderAt(`/accounts/${id}/holidays/2026`);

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
  });

  it("removes a Holiday, keeping it listed as Worked on the day it's taken, then restores it", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/holidays/2026`);

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Boxing Day" }),
    );

    expect(await findToast("status")).toHaveTextContent("Removed Boxing Day");
    await waitFor(async () =>
      expect(await rows()).toContain("26 DecBoxing DayWorkedObserved 28 Dec"),
    );
    expect(await asAlice.findAccountHolidays(id, 2026)).toMatchObject({
      days: expect.arrayContaining([
        expect.objectContaining({ name: "Boxing Day", worked: true }),
      ]),
    });
    const { changes } = await asAlice.listChanges(id);
    expect(changes[0]).toMatchObject({
      after: { workedHolidays: [{ date: "2026-12-28" }] },
    });

    fireEvent.click(screen.getByRole("button", { name: "Restore Boxing Day" }));

    await waitFor(async () =>
      expect(await rows()).toContain("26 DecBoxing DayObserved 28 Dec"),
    );
    expect(await screen.findByText("Restored Boxing Day")).toBeVisible();
  });

  it("shows a Worked Holiday with no Holiday on its date by its date, with Restore", async () => {
    const id = await addAccount();
    await asAlice.addWorkedHoliday(id, "2026-03-03");
    renderAt(`/accounts/${id}/holidays/2026`);

    expect(await rows()).toContain("3 MarNo Holiday on this dateWorked");

    fireEvent.click(
      screen.getByRole("button", { name: "Restore Holiday on 3 Mar 2026" }),
    );

    await waitFor(async () =>
      expect(await rows()).not.toContain("3 MarNo Holiday on this dateWorked"),
    );
  });
});

describe("who sees Add, Remove and Restore", () => {
  it("shows an Owner, who may edit the Account, all three", async () => {
    const id = await addAccount();
    await asAlice.addClosure(id, { date: "2026-12-24", name: null });
    await asAlice.addWorkedHoliday(id, "2026-12-25");
    renderAt(`/accounts/${id}/holidays/2026`, { grants: ownerOf(id) });

    await addForm();
    expect(
      screen.getByRole("button", { name: "Remove Closure on 24 Dec 2026" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Restore Christmas Day" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Remove Boxing Day" }),
    ).toBeVisible();
  });

  it("shows an Account member the tab, with its days, but none of them", async () => {
    const id = await addAccount();
    await asAlice.addClosure(id, { date: "2026-12-24", name: "Christmas Eve" });
    await asAlice.addWorkedHoliday(id, "2026-12-25");
    renderAt(`/accounts/${id}/holidays/2026`, { grants: memberOf(id) });

    expect(await rows()).toEqual([
      "1 JanNew Year's Day",
      "24 DecChristmas EveClosure",
      "25 DecChristmas DayWorked",
      "26 DecBoxing DayObserved 28 Dec",
    ]);
    expect(
      screen.queryByRole("form", { name: "Add a Closure" }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Holidays" })).queryByRole(
        "button",
      ),
    ).toBeNull();
  });

  it("refuses an Account member's change, with a 403", async () => {
    const id = await addAccount();
    const context = new RouterContextProvider();
    context.set(accountDataContext, asAlice);

    await expect(
      holidaysAction({
        request: new Request(`http://account.test/accounts/${id}/holidays`, {
          method: "POST",
          body: new URLSearchParams({
            intent: "add",
            day: "closure",
            date: "2026-12-24",
          }),
        }),
        params: { id },
        context: withFga(context, memberOf(id)),
      } as unknown as Parameters<typeof holidaysAction>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await asAlice.findAccountHolidays(id, 2026)).toMatchObject({
      days: expect.not.arrayContaining([
        expect.objectContaining({ kind: "closure" }),
      ]),
    });
  });

  it("shows an Archived Account's tab without any of them", async () => {
    const id = await addAccount();
    await asAlice.addClosure(id, { date: "2026-12-24", name: null });
    await asAlice.archiveAccount(id);
    renderAt(`/accounts/${id}/holidays/2026`);

    expect(await rows()).toContain("24 DecClosure");
    expect(
      screen.queryByRole("form", { name: "Add a Closure" }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Holidays" })).queryByRole(
        "button",
      ),
    ).toBeNull();
  });
});
