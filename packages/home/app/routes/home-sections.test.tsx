// Home for anyone but an Administrator: the sections their hats give them.
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { accounts as seededAccounts } from "@poc/account/seed";
import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { Grants } from "@poc/fga/testing";
import { workers } from "@poc/worker/seed";
import {
  createMemoryRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  useLoaderData,
} from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { archivedAccount, archivedWorker } from "../../db/seeded-local-copies";
import {
  createDashboardData,
  dashboardDataContext,
} from "../data/dashboard.server";
import {
  allOf,
  ownerOf,
  payrollManagerOf,
  plainMemberOf,
  type TestFga,
  testFga,
  workerIs,
  workforceManagerOf,
} from "../test/fga";
import { seededOn } from "../test/seeded";
import Home, { loader } from "./home";

let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  db = await seededOn("2027-06-10");
});

const user = {
  id: "auth0|lucy",
  name: "Lucy Fraser",
  email: "lucy@example.com",
};

const accountId = (name: string) =>
  seededAccounts.find((each) => each.name === name)!.id;
const acme = accountId("Acme Construction");
const brightside = accountId("Brightside Homes");
const cobalt = accountId("Cobalt Facilities");
const dunmore = accountId("Dunmore Estates");
const evergreen = accountId("Evergreen Maintenance");
const ivyCourt = archivedAccount.id;
const sanne = workers.find(({ name }) => name === "Sanne Visser")!.id;

/** Home at `search`, for the User `fga` answers, as each request asks it. */
async function renderHome(
  grants: Grants,
  { search = "", silent = [] as Parameters<typeof testFga>[2] } = {},
) {
  const fga = testFga(user.email, grants, silent);
  const router = createMemoryRouter(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        path: "/",
        loader: () => ({ shellOrigin: "https://shell.example" }),
        element: <Outlet />,
        children: [
          {
            index: true,
            loader: (args) => loader(args as Parameters<typeof loader>[0]),
            Component: LoadedHome,
          },
        ],
      },
    ],
    {
      initialEntries: [`/${search}`],
      getContext: () => requestContext(fga),
    },
  );
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { name: "Home" });
  return { fga, router };
}

/** `Home`, given its data as the framework gives it. */
function LoadedHome() {
  const loaderData = useLoaderData<typeof loader>();
  return <Home {...({ loaderData } as Parameters<typeof Home>[0])} />;
}

function requestContext(fga: TestFga) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(fgaContext, fga.asker());
  context.set(dashboardDataContext, createDashboardData(db));
  return context;
}

const shell = (path: string) => `https://shell.example${path}`;
const section = (name: string) => screen.getByRole("region", { name });
const sections = () =>
  screen
    .getAllByRole("region")
    .map((region) => region.getAttribute("aria-label"));

/** Each link in `container`, by its text, and where it goes. */
const links = (container: HTMLElement) =>
  within(container)
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

/** The headings below the App header's. */
const headings = () =>
  screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);

const tabs = () =>
  within(screen.getByRole("tablist", { name: "Account" })).getAllByRole("tab");
const selected = () =>
  tabs()
    .filter((tab) => tab.getAttribute("aria-selected") === "true")
    .map((tab) => tab.textContent);

describe("the Account switcher", () => {
  it("offers all of the User's Accounts not Archived, all at once at first", async () => {
    await renderHome(ownerOf(brightside, acme, ivyCourt));

    expect(tabs().map((tab) => tab.textContent)).toEqual([
      "All Accounts",
      "Acme Construction",
      "Brightside Homes",
    ]);
    expect(selected()).toEqual(["All Accounts"]);
  });

  it("keeps the Account in the address, and none for all of them", async () => {
    const { router } = await renderHome(ownerOf(acme, brightside));

    fireEvent.click(screen.getByRole("tab", { name: "Brightside Homes" }));

    await waitFor(() => expect(selected()).toEqual(["Brightside Homes"]));
    expect(router.state.location.search).toBe(`?account=${brightside}`);
    expect(links(screen.getByRole("tabpanel"))).toEqual([
      ["Open Brightside Homes", shell(`/account/accounts/${brightside}`)],
    ]);

    fireEvent.click(screen.getByRole("tab", { name: "All Accounts" }));

    await waitFor(() => expect(selected()).toEqual(["All Accounts"]));
    expect(router.state.location.search).toBe("");
  });

  it("opens at the Account in the address", async () => {
    await renderHome(ownerOf(acme, brightside), {
      search: `?account=${acme}`,
    });

    expect(selected()).toEqual(["Acme Construction"]);
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(
      "Acme Construction",
    );
  });

  it.each([
    ["unknown", "nonsense"],
    ["Archived", ivyCourt],
    ["not theirs", cobalt],
  ])("says nothing of an Account in the address that's %s", async (_, id) => {
    await renderHome(ownerOf(acme, brightside, ivyCourt), {
      search: `?account=${id}`,
    });

    expect(selected()).toEqual(["All Accounts"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("is worked by keyboard as tabs are: arrows, Home and End move, Space chooses", async () => {
    const { router } = await renderHome(ownerOf(acme, brightside));
    const [all, first, last] = tabs();
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);

    act(() => all.focus());
    fireEvent.keyDown(all, { key: "ArrowRight" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "End" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "ArrowRight" });
    expect(all).toHaveFocus();
    fireEvent.keyDown(all, { key: "ArrowLeft" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Home" });
    expect(all).toHaveFocus();
    fireEvent.keyDown(all, { key: "ArrowRight" });
    fireEvent.keyDown(first, { key: " " });

    await waitFor(() => expect(selected()).toEqual(["Acme Construction"]));
    expect(router.state.location.search).toBe(`?account=${acme}`);
  });

  it("isn't there for one Account, nor for one beside an Archived one", async () => {
    await renderHome(ownerOf(acme, ivyCourt));

    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(links(screen.getByRole("main"))).toEqual([
      ["Open Acme Construction", shell(`/account/accounts/${acme}`)],
    ]);
  });
});

describe("the links to the User's Accounts", () => {
  it("are one each for up to four", async () => {
    await renderHome(ownerOf(acme, brightside, cobalt, dunmore));

    expect(links(screen.getByRole("tabpanel"))).toEqual([
      ["Acme Construction", shell(`/account/accounts/${acme}`)],
      ["Brightside Homes", shell(`/account/accounts/${brightside}`)],
      ["Cobalt Facilities", shell(`/account/accounts/${cobalt}`)],
      ["Dunmore Estates", shell(`/account/accounts/${dunmore}`)],
    ]);
  });

  it("are one to them all beyond four", async () => {
    await renderHome(ownerOf(acme, brightside, cobalt, dunmore, evergreen));

    expect(links(screen.getByRole("tabpanel"))).toEqual([
      ["View all 5 Accounts", shell("/account")],
    ]);
  });

  it("are badged when every one is Archived, with no switcher", async () => {
    await renderHome(ownerOf(ivyCourt));

    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(links(section("Accounts"))).toEqual([
      ["Ivy Court LettingsArchived", shell(`/account/accounts/${ivyCourt}`)],
    ]);
  });

  it.each([
    ["a Workforce manager", workforceManagerOf(acme)],
    ["a Payroll manager", payrollManagerOf(acme)],
    ["an Account member with neither role", plainMemberOf(acme)],
  ])("are there for %s", async (_, grants) => {
    await renderHome(grants);

    expect(links(section("Acme Construction"))).toEqual([
      ["Open Acme Construction", shell(`/account/accounts/${acme}`)],
    ]);
  });
});

describe("the Worker's header", () => {
  it("says who and where they are, linking to their record", async () => {
    await renderHome(workerIs(sanne));

    const work = section("My work");
    for (const text of ["Sanne Visser", "Active", "Acme Construction"]) {
      expect(within(work).getByText(text)).toBeInTheDocument();
    }
    expect(
      await within(work).findByRole("img", { name: "Netherlands" }),
    ).toBeInTheDocument();
    expect(links(work)).toEqual([
      ["My Worker record", shell(`/worker/workers/${sanne}`)],
    ]);
  });

  it("says when they're Unallocated", async () => {
    const hannah = workers.find(({ name }) => name === "Hannah Price")!.id;
    await renderHome(workerIs(hannah));

    expect(
      within(section("My work")).getByText("Unallocated"),
    ).toBeInTheDocument();
  });

  it("is only links for an Archived Worker, their time off among them", async () => {
    await renderHome(workerIs(archivedWorker.id));

    const work = section("My work");
    expect(within(work).getByText("Archived")).toBeInTheDocument();
    expect(within(work).queryByText("Inactive")).not.toBeInTheDocument();
    expect(
      within(work).queryByText("Acme Construction"),
    ).not.toBeInTheDocument();
    expect(within(work).queryByRole("img")).not.toBeInTheDocument();
    expect(links(work)).toEqual([
      ["My Worker record", shell(`/worker/workers/${archivedWorker.id}`)],
      ["My time off", shell("/time/my-time-off")],
    ]);
  });

  it("copes with a Copy that holds no more than a status", async () => {
    await db
      .updateTable("workerCopies")
      .set({ name: null, country: null, accountId: null })
      .where("id", "=", sanne)
      .execute();

    await renderHome(workerIs(sanne));

    expect(within(section("My work")).getByText(sanne)).toBeInTheDocument();
  });
});

describe("Home's sections", () => {
  it.each([
    ["an Account Owner", ownerOf(acme, brightside)],
    ["an Owner of one Account", ownerOf(acme)],
    ["a Worker", workerIs(sanne)],
  ])("have no heading for %s, who has only one", async (_, grants) => {
    await renderHome(grants);

    expect(sections()).toHaveLength(1);
    expect(headings()).toEqual([]);
  });

  it("are the Accounts, then the User's own work", async () => {
    await renderHome(allOf(ownerOf(acme, brightside), workerIs(sanne)));

    expect(sections()).toEqual(["Accounts", "My work"]);
    expect(headings()).toEqual(["Accounts", "My work"]);
  });

  it.each([
    ["the only one", ownerOf(acme), ""],
    ["the one chosen", ownerOf(acme, brightside), `?account=${acme}`],
  ])("name the Account when it's %s", async (_, grants, search) => {
    await renderHome(allOf(grants, workerIs(sanne)), { search });

    expect(headings()).toEqual(["Acme Construction", "My work"]);
  });

  it("put the User's own work first when every Account is Archived", async () => {
    await renderHome(allOf(ownerOf(ivyCourt), workerIs(sanne)));

    expect(headings()).toEqual(["My work", "Accounts"]);
  });

  it("stay in order when their Worker is Archived too", async () => {
    await renderHome(allOf(ownerOf(ivyCourt), workerIs(archivedWorker.id)));

    expect(headings()).toEqual(["Accounts", "My work"]);
  });

  it("say so, calmly, when there are none", async () => {
    await renderHome({});

    expect(screen.getByText("Hello, Lucy Fraser.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "You don’t have access to any Workers or Accounts yet. When an Administrator or Account Owner adds you, your overview will appear here.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Home, while FGA is unavailable", () => {
  const both = allOf(ownerOf(acme), workerIs(sanne));
  const nothing = /You don’t have access/;

  it("shows only a notice and a retry when it can't tell who the User is", async () => {
    const { fga } = await renderHome(both, { silent: ["batchCheck"] });

    expect(
      screen.getByText(
        "Home couldn’t check which Apps you can use. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.queryByText(nothing)).not.toBeInTheDocument();

    fga.silent.clear();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("region", { name: "My work" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fails the Accounts alone when it can't list them, until a retry", async () => {
    const { fga } = await renderHome(both, { silent: ["account"] });

    const accounts = section("Accounts");
    expect(
      within(accounts).getByText(
        "Home couldn’t check which Accounts you can use. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(
      within(section("My work")).getByText("Sanne Visser"),
    ).toBeInTheDocument();

    fga.silent.clear();
    fireEvent.click(
      within(accounts).getByRole("button", { name: "Try again" }),
    );

    expect(
      await screen.findByRole("region", { name: "Acme Construction" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fails the User's own work alone when it can't tell if they're a Worker", async () => {
    await renderHome(both, { silent: ["worker"] });

    expect(links(section("Acme Construction"))).toHaveLength(1);
    expect(
      within(section("My work")).getByText(
        "Home couldn’t check your Worker record. Try again in a moment.",
      ),
    ).toBeInTheDocument();
  });

  it("never says the User has nothing when it can't tell", async () => {
    await renderHome({}, { silent: ["worker"] });

    expect(section("My work")).toBeInTheDocument();
    expect(screen.queryByText(nothing)).not.toBeInTheDocument();
  });

  it("shows what it last knew, saying nothing, when that's cached", async () => {
    const { fga, router } = await renderHome(both);
    await db
      .updateTable("listCache")
      .set({ fetchedAt: new Date(0) })
      .execute();
    fga.silent.add("account").add("worker");

    fga.calls.length = 0;
    await act(() => router.revalidate());

    expect(fga.calls).toContain("list can_view account");
    expect(sections()).toEqual(["Acme Construction", "My work"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
