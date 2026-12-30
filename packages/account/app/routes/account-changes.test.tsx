import { SYSTEM } from "@poc/db";
import { withFga } from "@poc/fga/react-router.testing";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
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
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "../data/account-input.server";
import {
  accountDataContext,
  createAccountData,
  moveEmail,
} from "../data/accounts.server";
import Account, {
  action as accountAction,
  loader as accountLoader,
} from "./account";
import AccountChanges, { loader as changesLoader } from "./account-changes";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests write Accounts, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

const juniper: AccountInput = {
  name: "Juniper Builds",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Trial",
  country: "IE",
  region: null,
  customerSince: "2026-02-02",
  seats: 5,
};

/** Adds `input`, by Alice, and resolves to its id. */
async function add(input: AccountInput) {
  const added = await data.addAccount(input);
  if (!added.ok) throw new Error(`Couldn't add ${input.name}`);
  return added.value.id;
}

// Juniper is added, edited, Archived and Restored.
const juniperId = await add(juniper);
await data.editAccount(juniperId, { ...juniper, plan: "Enterprise" });
await data.archiveAccount(juniperId);
await data.restoreAccount(juniperId);

// Kestrel has 13 Changes, so two pages: added, then 12 edits.
const kestrel = { ...juniper, name: "Kestrel Works" };
const kestrelId = await add(kestrel);
for (let seats = 6; seats <= 17; seats++) {
  await data.editAccount(kestrelId, { ...kestrel, seats });
}

const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;

/** The root: the page, and the address it's at, for `location()`. */
function Root() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

/** A request's context, as the root middleware leaves it, for an Administrator. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  return withFga(context);
}

/** Account's routes under a root whose loader gives `shellOrigin`. */
function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin: "https://shell.example" }),
        Component: Root,
        children: [
          {
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/:id",
                Component: Account,
                loader: accountLoader,
                action: accountAction,
                children: [
                  {
                    index: true,
                    Component: AccountWorkers,
                    loader: workersLoader,
                  },
                  {
                    path: "notes",
                    Component: AccountNotes,
                    loader: notesLoader,
                  },
                  {
                    path: "changes",
                    Component: AccountChanges,
                    loader: changesLoader,
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () =>
  within(screen.getByRole("region", { name: "Selected account" }));
const tab = (name: string) =>
  within(pane().getByRole("navigation", { name: "Account" })).getByRole(
    "link",
    { name },
  );
const pager = () =>
  within(pane().getByRole("navigation", { name: "Changes pages" }));

/** Each Change shown, top to bottom. */
async function changes() {
  const list = await screen.findByRole("list", { name: "Changes" });
  return within(list)
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list);
}

/** A Change's heading line: its kind's label and its Author. */
const heading = (change: HTMLElement) =>
  change.querySelector("header")!.textContent;

/** A Change's fields, as label and value text. */
const fields = (change: HTMLElement) =>
  [...change.querySelectorAll("dt")].map((label) => [
    label.textContent,
    label.nextElementSibling!.textContent,
  ]);

describe("an Account's Changes tab", () => {
  it("is the tab after Account members, marked current at /changes, keeping the list's search", async () => {
    renderAt(`/accounts/${juniperId}/changes?q=juniper`);

    await changes();
    expect(
      within(pane().getByRole("navigation", { name: "Account" }))
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Workers",
      "Legal Entities",
      "Holidays",
      "Notes",
      "Account members",
      "Changes",
    ]);
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/accounts/${juniperId}/changes?q=juniper`,
    );
    expect(tab("Workers")).toHaveAttribute(
      "href",
      `/accounts/${juniperId}?q=juniper`,
    );
    expect(tab("Notes")).toHaveAttribute(
      "href",
      `/accounts/${juniperId}/notes?q=juniper`,
    );
    expect(tab("Notes")).not.toHaveAttribute("aria-current");
    expect(tab("Workers")).not.toHaveAttribute("aria-current");
  });

  it("keeps the Account's details in the header above it", async () => {
    renderAt(`/accounts/${juniperId}/changes`);

    await changes();
    const header = pane()
      .getByRole("heading", { name: "Juniper Builds" })
      .closest("header")!;
    expect(within(header).getByText("Owned by ada@x.test")).toBeInTheDocument();
    expect(within(header).getByText("Enterprise")).toBeInTheDocument();
    expect(within(header).getByText("Trial")).toBeInTheDocument();
    expect(
      within(header)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Country", "Seats", "Customer since"]);
    expect(within(header).getByText("Ireland")).toBeInTheDocument();
    expect(within(header).getByText("5")).toBeInTheDocument();
    expect(within(header).getByText("2 Feb 2026")).toBeInTheDocument();
  });

  it("marks Changes current with a trailing slash", async () => {
    renderAt(`/accounts/${juniperId}/changes/`);

    await changes();
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
  });

  it("shows each Change newest first: its kind, its Author, when, and before → after for each field it changed", async () => {
    renderAt(`/accounts/${juniperId}/changes`);

    const [restored, archived, edited, added] = await changes();
    expect((await changes()).map(heading)).toEqual([
      "RestoredAlice",
      "ArchivedAlice",
      "EditedAlice",
      "AddedAlice",
    ]);
    expect(fields(restored)).toEqual([]);
    expect(fields(archived)).toEqual([]);
    expect(fields(edited)).toEqual([["Plan", "Team → Enterprise"]]);
    expect(fields(added)).toEqual([
      ["Name", "Juniper Builds"],
      ["Owner email", "ada@x.test"],
      ["Plan", "Team"],
      ["Status", "Trial"],
      ["Country", "Ireland"],
      ["Region", "—"],
      ["Customer since", "2 Feb 2026"],
      ["Seats", "5"],
      ["Archived", "No"],
    ]);
  });

  it("shows when each Change was, relative to now, with the exact time on hover", async () => {
    renderAt(`/accounts/${juniperId}/changes`);

    const [restored] = await changes();
    const time = restored.querySelector("time")!;
    expect(time).toHaveAttribute(
      "dateTime",
      expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    );
    expect(time).toHaveAttribute("title", expect.stringMatching(/\d{4}/));
    expect(time.textContent).toMatch(/now|second|minute/);
  });

  it("starts a History from before it was kept with “History starts here”, by System", async () => {
    const acme = seeded("Acme Construction");
    // In place of the `added` Change the seed starts its History with.
    await owner.deleteFrom("history").where("recordId", "=", acme.id).execute();
    await owner
      .insertInto("history")
      .values({
        id: "01KH00000000000000000000ST",
        recordKind: "account",
        recordId: acme.id,
        version: 1,
        kind: "started",
        author: JSON.stringify(SYSTEM),
        before: null,
        after: JSON.stringify({ name: acme.name, ownerEmail: acme.ownerEmail }),
      })
      .execute();
    renderAt(`/accounts/${acme.id}/changes`);

    const [started] = await changes();
    expect(heading(started)).toBe("History starts hereSystem");
    expect(fields(started)).toEqual([
      ["Name", "Acme Construction"],
      ["Owner email", "priyashah@recipher.co.uk"],
    ]);
  });

  it("shows an Owner email System moved for an Email change, giving the reason", async () => {
    const id = await add({
      ...juniper,
      name: "Lark Moved",
      ownerEmail: "lark@old.test",
    });
    await moveEmail(db, memoryPublisher(), fakeWriter(), {
      from: "lark@old.test",
      to: "lark@new.test",
    });
    renderAt(`/accounts/${id}/changes`);

    const [moved, added] = await changes();
    expect(heading(moved)).toBe("EditedSystemEmail change");
    expect(fields(moved)).toEqual([
      ["Owner email", "lark@old.test → lark@new.test"],
    ]);
    expect(heading(added)).toBe("AddedAlice");
  });

  it("shows a member made an HR manager, by the role's name", async () => {
    const id = await add({ ...juniper, name: "Heron Works" });
    await data.addMember(id, { email: "hope@x.test", roles: ["hr_manager"] });
    renderAt(`/accounts/${id}/changes`);

    const [given] = await changes();
    expect(heading(given)).toBe("EditedAlice");
    expect(fields(given)).toEqual([
      ["Account members", "None → hope@x.testHR manager"],
    ]);
  });

  it("shows the History of an Archived Account", async () => {
    const dunmore = seeded("Dunmore Estates");
    await data.archiveAccount(dunmore.id);
    renderAt(`/accounts/${dunmore.id}/changes`);

    const [archived] = await changes();
    expect(heading(archived)).toBe("ArchivedAlice");
    expect(pane().getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
  });

  it("shows a seeded Account's History starting with its `added` Change, by System", async () => {
    renderAt(`/accounts/${seeded("Evergreen Maintenance").id}/changes`);

    expect((await changes()).map(heading)).toEqual(["AddedSystem"]);
  });

  it("says when an Account has no Changes recorded yet", async () => {
    const fairway = seeded("Fairway Lettings");
    // Every Account's History starts with a Change, so only a test can empty
    // one.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", fairway.id)
      .execute();
    renderAt(`/accounts/${fairway.id}/changes`);

    expect(
      await screen.findByText("No changes recorded yet"),
    ).toBeInTheDocument();
    expect(pane().queryByRole("list", { name: "Changes" })).toBeNull();
  });
});

describe("how an Account's Change shows its fields", () => {
  it("shows plan, status, country, Region, customer since and seats as the header does", async () => {
    const larch = { ...juniper, name: "Larch & Sons" };
    const id = await add(larch);
    await data.editAccount(id, {
      ...larch,
      plan: "Enterprise",
      status: "Active",
      country: "NZ",
      region: "NZ-AUK",
      customerSince: "2026-03-09",
      seats: 12,
    });
    renderAt(`/accounts/${id}/changes`);

    const [edited] = await changes();
    expect(fields(edited)).toEqual([
      ["Plan", "Team → Enterprise"],
      ["Status", "Trial → Active"],
      ["Country", "Ireland → New Zealand"],
      ["Region", "— → Auckland"],
      ["Customer since", "2 Feb 2026 → 9 Mar 2026"],
      ["Seats", "5 → 12"],
    ]);
    const line = (label: string) =>
      within(edited).getByText(label).nextElementSibling!;
    expect(line("Plan").querySelectorAll('[data-slot="badge"]')).toHaveLength(
      2,
    );
    expect(line("Status").querySelectorAll('[data-slot="badge"]')).toHaveLength(
      2,
    );
    expect(
      line("Country").querySelectorAll('[data-slot="country-with-flag"]'),
    ).toHaveLength(2);
  });

  it("shows Closures and Worked Holidays by date, a Closure with its name, or None", async () => {
    const id = await add({ ...juniper, name: "Hazel Row" });
    await data.addClosure(id, { date: "2026-12-24", name: "Christmas Eve" });
    await data.addClosure(id, { date: "2026-12-31", name: null });
    await data.addWorkedHoliday(id, "2026-12-28");
    renderAt(`/accounts/${id}/changes`);

    const [worked, closed] = await changes();
    expect(fields(worked)).toEqual([
      ["Worked Holidays", "None → Mon 28 Dec 2026"],
    ]);
    expect(fields(closed)).toEqual([
      [
        "Closures",
        "Thu 24 Dec 2026 · Christmas Eve → Thu 24 Dec 2026 · Christmas EveThu 31 Dec 2026",
      ],
    ]);
  });

  it("shows a field it doesn't recognise, or a value it can't format, by its key and raw value", async () => {
    const id = await add({ ...juniper, name: "Moss Lane" });
    await owner
      .insertInto("history")
      .values({
        id: `${id.slice(0, 24)}ED`,
        recordKind: "account",
        recordId: id,
        version: 2,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ plan: "Team", seats: 5, territory: null }),
        after: JSON.stringify({
          plan: "Platinum",
          seats: "many",
          territory: "EMEA",
        }),
      })
      .execute();
    renderAt(`/accounts/${id}/changes`);

    const [edited] = await changes();
    expect(fields(edited)).toEqual([
      ["Plan", "Team → Platinum"],
      ["Seats", "5 → many"],
      ["territory", "— → EMEA"],
    ]);
  });
});

describe("the Changes tab's pages", () => {
  it("shows 10 Changes, then Page 1 of 2 with Next to changes-page=2", async () => {
    renderAt(`/accounts/${kestrelId}/changes`);

    expect(await changes()).toHaveLength(10);
    expect(heading((await changes())[0])).toBe("EditedAlice");
    expect(pager().getByText("Page 1 of 2")).toBeInTheDocument();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      `/accounts/${kestrelId}/changes?changes-page=2`,
    );
  });

  it("steps to the next page, keeping the list's search, which the other links keep without changes-page", async () => {
    renderAt(`/accounts/${kestrelId}/changes?q=kestrel&page=1&size=5`);
    await changes();

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await waitFor(() =>
      expect(pager().getByText("Page 2 of 2")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("location").textContent).toBe(
      `/accounts/${kestrelId}/changes?q=kestrel&size=5&changes-page=2`,
    );
    const shown = await changes();
    expect(shown.map(heading)).toEqual([
      "EditedAlice",
      "EditedAlice",
      "AddedAlice",
    ]);
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/accounts/${kestrelId}/changes?q=kestrel&size=5`,
    );
    expect(tab("Workers")).toHaveAttribute(
      "href",
      `/accounts/${kestrelId}?q=kestrel&size=5`,
    );
    expect(pane().getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/accounts/${kestrelId}/edit?q=kestrel&size=5`,
    );
    expect(pane().getByRole("link", { name: "All accounts" })).toHaveAttribute(
      "href",
      "/?q=kestrel&size=5",
    );
  });

  it("shows the last page for one past the end", async () => {
    renderAt(`/accounts/${kestrelId}/changes?changes-page=9`);

    expect(await changes()).toHaveLength(3);
    expect(pager().getByText("Page 2 of 2")).toBeInTheDocument();
  });
});
