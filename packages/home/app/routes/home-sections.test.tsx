import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { accounts as seededAccounts } from "@poc/account/seed";
import type { Grants } from "@poc/fga/testing";
import { workers } from "@poc/worker/seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { archivedAccount, archivedWorker } from "../../db/seeded-local-copies";
import {
  accountTeamMemberOf,
  allOf,
  hrTeamMemberOf,
  hrManagerOf,
  ownerOf,
  payrollManagerOf,
  plainMemberOf,
  workerIs,
  workforceManagerOf,
} from "../test/fga";
import { type RenderOptions, renderAnsweredHome } from "../test/render-home";
import { activeAccounts, seededOn } from "../test/seeded";

// Nudges reach the page from the Shell's broker: what matters here is which
// kinds the page listens for, if any.
const nudges = vi.hoisted(() => ({
  useNudges: vi.fn(),
  revalidatingForNudge: () => false,
}));
vi.mock("@poc/nudge/react-router", () => nudges);
// Time's part of the page is `home-time.test.tsx`'s.
vi.mock("../lib/ask-app.server.ts", () => ({
  askApp: async () => ({ kind: "absent" }),
}));

/** Today, in UTC, by the clock these tests set and the seed they're dated by. */
const today = "2027-06-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  nudges.useNudges.mockClear();
  vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`), toFake: ["Date"] });
  db = await seededOn(today);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const accountId = (name: string) =>
  seededAccounts.find((each) => each.name === name)!.id;
const acme = accountId("Acme Construction");
const brightside = accountId("Brightside Homes");
const cobalt = accountId("Cobalt Facilities");
const dunmore = accountId("Dunmore Estates");
const evergreen = accountId("Evergreen Maintenance");
const ivyCourt = archivedAccount.id;
const sanne = workers.find(({ name }) => name === "Sanne Visser")!.id;

const workerId = (name: string) =>
  workers.find((each) => each.name === name)!.id;

const renderHome = (grants: Grants, options?: RenderOptions) =>
  renderAnsweredHome(db, grants, options);

const shell = (path: string) => `https://shell.example${path}`;
const section = (name: string) => screen.getByRole("region", { name });
const inPanel = (element: HTMLElement) =>
  element.closest("section")?.parentElement?.closest("section") != null;
const sections = () =>
  screen
    .getAllByRole("region")
    .filter((region) => !inPanel(region))
    .flatMap((region) => region.getAttribute("aria-label") ?? []);
const panels = () =>
  screen
    .queryAllByRole("region")
    .filter(inPanel)
    .map((region) => region.getAttribute("aria-label"));

const links = (container: HTMLElement) =>
  within(container)
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);
const ownLinks = (container: HTMLElement) =>
  within(container)
    .getAllByRole("link")
    .filter((link) => !inPanel(link))
    .map((link) => [link.textContent, link.getAttribute("href")]);

const headings = () =>
  screen
    .queryAllByRole("heading", { level: 2 })
    .filter((h) => !inPanel(h) && h.id !== "needs-attention")
    .map((h) => h.textContent);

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
    expect(ownLinks(screen.getByRole("tabpanel"))).toEqual([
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
    expect(ownLinks(section("Acme Construction"))).toEqual([
      ["Open Acme Construction", shell(`/account/accounts/${acme}`)],
    ]);
  });
});

describe("the Account switcher, by how many Accounts aren't Archived", () => {
  it.each<[string, (...ids: string[]) => Grants]>([
    ["an Account Owner", ownerOf],
    ["an Account team member", accountTeamMemberOf],
  ])("is there for %s with 8", async (_, grantsOf) => {
    await renderHome(grantsOf(...activeAccounts(8), ivyCourt));

    expect(tabs()).toHaveLength(9);
  });

  it.each<[string, (...ids: string[]) => Grants, string]>([
    ["an Account Owner", ownerOf, ""],
    ["an Account team member", accountTeamMemberOf, ""],
    ["one in the address", ownerOf, `?account=${acme}`],
  ])(
    "gives way to combined figures and one link at 9, for %s",
    async (_, grantsOf, search) => {
      await renderHome(grantsOf(...activeAccounts(9)), { search });

      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
      expect(ownLinks(section("Accounts"))).toEqual([
        ["View all 9 Accounts", shell("/account")],
      ]);
      expect(
        within(section("Active Pay runs")).getByRole("link", {
          name: "View all in Track",
        }),
      ).toHaveAttribute("href", shell("/track/pay-runs"));
    },
  );
});

describe("the links to the User's Accounts", () => {
  it("are one each for up to four", async () => {
    await renderHome(ownerOf(acme, brightside, cobalt, dunmore));

    expect(ownLinks(screen.getByRole("tabpanel"))).toEqual([
      ["Acme Construction", shell(`/account/accounts/${acme}`)],
      ["Brightside Homes", shell(`/account/accounts/${brightside}`)],
      ["Cobalt Facilities", shell(`/account/accounts/${cobalt}`)],
      ["Dunmore Estates", shell(`/account/accounts/${dunmore}`)],
    ]);
  });

  it("are one to them all beyond four", async () => {
    await renderHome(ownerOf(acme, brightside, cobalt, dunmore, evergreen));

    expect(ownLinks(screen.getByRole("tabpanel"))).toEqual([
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
    ["an HR manager", hrManagerOf(acme)],
    ["a Payroll manager", payrollManagerOf(acme)],
    ["an Account member with neither role", plainMemberOf(acme)],
  ])("are there for %s", async (_, grants) => {
    await renderHome(grants);

    expect(ownLinks(section("Acme Construction"))).toEqual([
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

    const work = section("My work");
    expect(within(work).getByText(sanne)).toBeInTheDocument();
    expect(within(work).queryByText("Unallocated")).not.toBeInTheDocument();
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

  it("put the Workers an HR team covers between the two", async () => {
    await renderHome(
      allOf(
        ownerOf(acme, brightside),
        workerIs(sanne),
        hrTeamMemberOf(workerId("Hannah Price")),
      ),
    );

    expect(sections()).toEqual(["Accounts", "Workers you cover", "My work"]);
    expect(headings()).toEqual(["Accounts", "Workers you cover", "My work"]);
  });

  it("have no heading for an HR team member with nothing else", async () => {
    await renderHome(hrTeamMemberOf(workerId("Hannah Price")));

    expect(sections()).toEqual(["Workers you cover"]);
    expect(headings()).toEqual([]);
  });

  it("put Accounts that are all Archived after the Workers an HR team covers", async () => {
    await renderHome(
      allOf(ownerOf(ivyCourt), hrTeamMemberOf(workerId("Hannah Price"))),
    );

    expect(headings()).toEqual(["Workers you cover", "Accounts"]);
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

    expect(ownLinks(section("Acme Construction"))).toHaveLength(1);
    expect(
      within(section("My work")).getByText(
        "Home couldn’t check your Worker record. Try again in a moment.",
      ),
    ).toBeInTheDocument();
  });

  it("fails the Workers an HR team covers alone when it can't list them, until a retry", async () => {
    const { fga } = await renderHome(
      allOf(both, hrTeamMemberOf(workerId("Hannah Price"))),
      { silent: ["covered_by_hr"] },
    );

    const covered = section("Workers you cover");
    expect(
      within(covered).getByText(
        "Home couldn’t check which Workers you cover. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(sections()).toEqual([
      "Acme Construction",
      "Workers you cover",
      "My work",
    ]);

    fga.silent.clear();
    fireEvent.click(within(covered).getByRole("button", { name: "Try again" }));

    expect(
      await within(section("Workers you cover")).findByText("Hannah Price"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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

const paidByRecipher = "Recipher B.V.";
const strip = () => screen.queryByRole("region", { name: /^Needs attention/ });
const rows = (container: HTMLElement) =>
  within(container)
    .getAllByRole("listitem")
    .map((row) => row.textContent);

describe("the Accounts' panels", () => {
  const workforce = ["Workforce snapshot"];
  const payroll = ["Active Pay runs", "Entities & Pay groups"];

  it.each<[string, Grants, string[]]>([
    [
      "an Account Owner",
      ownerOf(acme, brightside),
      ["Active Pay runs", "Workforce snapshot", "Entities & Pay groups"],
    ],
    ["a Workforce manager", workforceManagerOf(acme, brightside), workforce],
    ["an HR manager", hrManagerOf(acme, brightside), workforce],
    ["a Payroll manager", payrollManagerOf(acme, brightside), payroll],
    ["an Account team member", accountTeamMemberOf(acme, brightside), payroll],
    ["an Account member with neither role", plainMemberOf(acme), []],
    ["an Owner of Archived Accounts alone", ownerOf(ivyCourt), []],
    ["a Worker", workerIs(sanne), []],
  ])("are those of the hats %s wears", async (_, grants, expected) => {
    await renderHome(grants);

    expect(panels()).toEqual(expected);
  });

  it("are only those of the hats worn on the Account chosen", async () => {
    await renderHome(
      allOf(workforceManagerOf(acme), payrollManagerOf(brightside)),
    );
    expect(panels()).toEqual([
      "Active Pay runs",
      "Workforce snapshot",
      "Entities & Pay groups",
    ]);

    fireEvent.click(screen.getByRole("tab", { name: "Acme Construction" }));
    await waitFor(() => expect(panels()).toEqual(workforce));
    expect(strip()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Brightside Homes" }));
    await waitFor(() => expect(panels()).toEqual(payroll));
  });

  it("are all in one section for someone who covers one Account and owns another, each Account's its own", async () => {
    await renderHome(allOf(accountTeamMemberOf(acme), ownerOf(brightside)));
    expect(sections()).toEqual(["Accounts"]);
    // Brightside's 6, and none of Acme's 7.
    expect(section("Workforce snapshot")).toHaveTextContent("6 Workers");

    fireEvent.click(screen.getByRole("tab", { name: "Acme Construction" }));
    await waitFor(() => expect(panels()).toEqual(payroll));

    fireEvent.click(screen.getByRole("tab", { name: "Brightside Homes" }));
    await waitFor(() =>
      expect(panels()).toEqual([
        "Active Pay runs",
        "Workforce snapshot",
        "Entities & Pay groups",
      ]),
    );
  });

  it("have headings under the section's when it has one", async () => {
    await renderHome(allOf(ownerOf(acme), workerIs(sanne)));

    for (const name of panels()) {
      expect(
        within(section(name!)).getByRole("heading", { level: 3, name: name! }),
      ).toBeInTheDocument();
    }
  });

  it("name nothing of an Account the User doesn't manage, whoever's they ask for", async () => {
    for (const search of ["", `?account=${cobalt}`, `?account=${acme}`]) {
      await renderHome(ownerOf(acme, brightside), { search });
      const main = screen.getByRole("main");
      // Cobalt's Workers and their Employer of record, and others' Pay runs.
      for (const theirs of [
        "Cobalt Facilities",
        "Priyanka Nair",
        "Jonas Weber",
        "Recipher Ltd",
        "Harbour Property Group Ltda.",
        "Hannah Price",
      ]) {
        expect(main).not.toHaveTextContent(theirs);
      }
      cleanup();
    }
  });
});

describe("what needs attention on the User's Accounts", () => {
  it.each<[string, Grants]>([
    ["a Payroll manager", payrollManagerOf(acme, brightside)],
    ["an Account team member", accountTeamMemberOf(acme, brightside)],
  ])(
    "is, for %s, their Overdue and Blocked Pay runs, each linking to them in Track",
    async (_, grants) => {
      await renderHome(grants);

      expect(strip()).toHaveAccessibleName("Needs attention (2)");
      expect(links(strip()!)).toEqual([
        ["2 Overdue Pay runs", shell("/track/pay-runs?overdue=yes")],
        ["2 Blocked Pay runs", shell("/track/pay-runs?status=blocked")],
      ]);
    },
  );

  it("is the chosen Account's alone, as is Track's list", async () => {
    await renderHome(payrollManagerOf(acme, brightside), {
      search: `?account=${acme}`,
    });

    expect(links(strip()!)).toEqual([
      [
        "2 Overdue Pay runs",
        shell(`/track/pay-runs?overdue=yes&account=${acme}`),
      ],
      [
        "1 Blocked Pay run",
        shell(`/track/pay-runs?status=blocked&account=${acme}`),
      ],
    ]);
  });

  it.each<[string, Grants]>([
    ["a Payroll manager with nothing wrong", payrollManagerOf(cobalt)],
    ["a Workforce manager", workforceManagerOf(acme)],
    ["an HR manager", hrManagerOf(acme)],
    ["a Worker", workerIs(sanne)],
  ])("shows no strip to %s", async (_, grants) => {
    await renderHome(grants);

    expect(strip()).not.toBeInTheDocument();
  });

  it("comes before the sections", async () => {
    await renderHome(allOf(ownerOf(acme), workerIs(sanne)));

    expect(screen.getAllByRole("region")[0]).toBe(strip());
  });
});

describe("a Payroll manager's panels", () => {
  const badges = (row: HTMLElement, text: string) =>
    within(row).queryAllByText(text).length;

  it("tag each Pay run with its Account, or as the Employer of record's", async () => {
    await renderHome(payrollManagerOf(acme, brightside));

    const panel = section("Active Pay runs");
    const [ireland] = within(panel).getAllByRole("listitem");
    expect(badges(ireland, "Acme Construction")).toBe(1);
    expect(badges(ireland, "Overdue")).toBe(1);
    expect(ireland).toHaveTextContent("Next Milestone: Payroll approval");
    const wales = within(panel)
      .getByText("Acme Construction (Wales) Ltd")
      .closest("li")!;
    expect(badges(wales, "Archived")).toBe(1);
    expect(
      within(panel).getByRole("link", { name: "View all in Track" }),
    ).toHaveAttribute("href", shell("/track/pay-runs"));
  });

  it("say no Account, but still the Employer of record, when narrowed to one", async () => {
    await renderHome(payrollManagerOf(acme, brightside), {
      search: `?account=${acme}`,
    });

    const payRuns = section("Active Pay runs");
    expect(
      within(payRuns).queryByText("Acme Construction"),
    ).not.toBeInTheDocument();
    const employer = within(payRuns).getByText(paidByRecipher).closest("li")!;
    expect(badges(employer, "Employer of record")).toBe(1);
    expect(badges(employer, "Internal")).toBe(0);
    expect(
      within(payRuns).getByRole("link", { name: "View all in Track" }),
    ).toHaveAttribute("href", shell(`/track/pay-runs?account=${acme}`));

    const entities = section("Entities & Pay groups");
    expect(entities).toHaveTextContent(
      "4 Legal Entities (1 Employer of record) · 5 Pay groups",
    );
    expect(rows(entities)).toEqual([
      "Acme Construction Ireland Ltd1 Pay group",
      "Acme Construction Ltd2 Pay groups",
      "Acme Construction (Scotland) Ltd1 Pay group",
      "Recipher B.V.Employer of record1 Pay group",
    ]);
    expect(
      await within(entities).findByRole("img", { name: "Ireland" }),
    ).toBeInTheDocument();
    expect(
      within(entities)
        .getByRole("link", { name: /Recipher/ })
        .getAttribute("href"),
    ).toMatch(/^https:\/\/shell\.example\/entities\/entities\/\w{26}$/);
    expect(
      within(entities).getByRole("link", { name: "View all in Entities" }),
    ).toHaveAttribute("href", shell(`/entities/entities?belongs-to=${acme}`));
    expect(
      within(entities).getByRole("link", { name: "View Schedules" }),
    ).toHaveAttribute("href", shell("/entities/schedules"));
  });

  it("open whole lists for a User's only Account, which hold nothing else", async () => {
    await renderHome(payrollManagerOf(acme));

    const hrefs = links(screen.getByRole("main")).map(([, href]) => href);
    expect(hrefs).toContain(shell("/track/pay-runs"));
    expect(hrefs).toContain(shell("/track/pay-runs?overdue=yes"));
    expect(hrefs).toContain(shell("/entities/entities"));
    expect(
      within(section("Active Pay runs")).queryByText("Acme Construction"),
    ).not.toBeInTheDocument();
  });

  it("are calm with no Pay runs", async () => {
    await db.updateTable("payRunCopies").set({ status: "completed" }).execute();

    await renderHome(payrollManagerOf(acme));

    const panel = section("Active Pay runs");
    expect(panel).toHaveTextContent("No active pay runs.");
    expect(
      within(panel).getByRole("link", { name: "View Schedules" }),
    ).toHaveAttribute("href", shell("/entities/schedules"));
  });
});

describe("the Workforce snapshot", () => {
  const headline = () => section("Workforce snapshot").querySelector("p");

  it("counts the Workers, and who's On leave or Inactive only when someone is", async () => {
    await db
      .updateTable("workerCopies")
      .set({ status: "Inactive" })
      .where("name", "=", "Lotte Peeters")
      .execute();
    const { router } = await renderHome(workforceManagerOf(acme, cobalt));

    expect(headline()).toHaveTextContent(
      "21 Workers · 1 On leave · 1 Inactive",
    );

    await act(() => router.navigate(`/?account=${acme}`));
    expect(headline()?.textContent).toBe("7 Workers");
  });

  it("lists who starts and who leaves, with their Account, and opens Worker", async () => {
    await renderHome(workforceManagerOf(acme, cobalt));

    const panel = section("Workforce snapshot");
    expect(
      rows(within(panel).getByRole("list", { name: "Upcoming starters" })),
    ).toEqual([
      "José AlvaradoAcme Construction10 Jun 2027",
      "Priyanka NairCobalt Facilities15 Jun 2027",
      "Maja NyströmCobalt Facilities22 Jun 2027",
    ]);
    const [header, first] = links(panel);
    expect(header).toEqual(["View Workers", shell("/worker")]);
    expect(first[1]).toMatch(
      /^https:\/\/shell\.example\/worker\/workers\/\w{26}$/,
    );
  });

  it("opens the Account when narrowed to one, whose name goes unsaid", async () => {
    await renderHome(workforceManagerOf(acme));

    const panel = section("Workforce snapshot");
    expect(links(panel)[0]).toEqual([
      "View Workers",
      shell(`/account/accounts/${acme}`),
    ]);
    expect(
      rows(within(panel).getByRole("list", { name: "Upcoming leavers" })),
    ).toEqual(["Nguyễn Thị Lan19 Jun 2027"]);
  });

  it("leaves out only the list with no one in it", async () => {
    await db.updateTable("workerCopies").set({ leavingDate: null }).execute();
    await renderHome(workforceManagerOf(acme));

    const panel = section("Workforce snapshot");
    expect(within(panel).getByText("Upcoming starters")).toBeInTheDocument();
    expect(
      within(panel).queryByText("Upcoming leavers"),
    ).not.toBeInTheDocument();
  });
});

describe("the Workers an HR team member covers", () => {
  const starters = (container: HTMLElement) =>
    rows(within(container).getByRole("list", { name: "Upcoming starters" }));

  it("are in one snapshot for teams in several Countries, each row saying its Account and Country", async () => {
    await renderHome(
      hrTeamMemberOf(
        workerId("José Alvarado"),
        workerId("Hannah Price"),
        workerId("Sione Taufa"),
        archivedWorker.id,
      ),
    );

    const panel = section("Workforce snapshot");
    expect(panel.querySelector("p")?.textContent).toBe("3 Workers");
    expect(starters(panel)).toEqual([
      "José AlvaradoAcme ConstructionHonduras10 Jun 2027",
      "Hannah PriceUnallocatedUnited Kingdom30 Jun 2027",
    ]);
    expect(
      rows(within(panel).getByRole("list", { name: "Upcoming leavers" })),
    ).toEqual(["Sione TaufaUnallocatedTonga13 Jun 2027"]);
    expect(links(panel)[0]).toEqual(["View Workers", shell("/worker")]);
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  describe("beside Accounts of their own", () => {
    const covered = hrTeamMemberOf(workerId("Hannah Price"));
    const opens = (title: string) =>
      links(
        within(section(title)).getByRole("region", {
          name: "Workforce snapshot",
        }),
      )[0];
    const wholeList = ["View Workers", shell("/worker")];
    const moreThanCounted = ["View all Workers", shell("/worker")];

    it("open a list that holds both, and say so", async () => {
      await renderHome(allOf(workforceManagerOf(acme, cobalt), covered));

      expect(opens("Accounts")).toEqual(moreThanCounted);
      expect(opens("Workers you cover")).toEqual(moreThanCounted);
    });

    it("say so in their own section alone with one Account chosen, whichever they do there", async () => {
      const { router } = await renderHome(
        allOf(workforceManagerOf(acme), payrollManagerOf(cobalt), covered),
        { search: `?account=${acme}` },
      );

      expect(opens("Acme Construction")).toEqual([
        "View Workers",
        shell(`/account/accounts/${acme}`),
      ]);
      expect(opens("Workers you cover")).toEqual(moreThanCounted);

      await act(() => router.navigate(`/?account=${cobalt}`));
      expect(opens("Workers you cover")).toEqual(moreThanCounted);
    });

    it("don't when the User only runs payroll there, so sees no other Worker", async () => {
      await renderHome(allOf(payrollManagerOf(acme, cobalt), covered));

      expect(opens("Workers you cover")).toEqual(wholeList);
    });

    it("don't when there are none", async () => {
      await renderHome(
        allOf(workforceManagerOf(acme, cobalt), hrTeamMemberOf()),
      );

      expect(opens("Accounts")).toEqual(wholeList);
    });
  });

  it("go without a Country when all are in one", async () => {
    await renderHome(
      hrTeamMemberOf(workerId("Priyanka Nair"), workerId("Hannah Price")),
    );

    expect(starters(section("Workers you cover"))).toEqual([
      "Priyanka NairCobalt Facilities15 Jun 2027",
      "Hannah PriceUnallocated30 Jun 2027",
    ]);
  });

  it("stay apart from those of an Account the User manages", async () => {
    await renderHome(
      allOf(
        workforceManagerOf(acme),
        hrTeamMemberOf(workerId("Priyanka Nair")),
      ),
    );

    const onAccount = section("Acme Construction");
    expect(onAccount).toHaveTextContent("7 Workers");
    expect(starters(onAccount)).toEqual(["José Alvarado10 Jun 2027"]);
    const covered = section("Workers you cover");
    expect(covered).toHaveTextContent("1 Worker");
    expect(starters(covered)).toEqual([
      "Priyanka NairCobalt Facilities15 Jun 2027",
    ]);
  });

  it.each<[string, Grants]>([
    ["covers nobody", hrTeamMemberOf()],
    ["covers only Archived Workers", hrTeamMemberOf(archivedWorker.id)],
  ])("say so, calmly, when their team %s", async (_, grants) => {
    await renderHome(grants);

    const covered = section("Workers you cover");
    expect(covered).toHaveTextContent(
      "Your teams don’t cover any Workers yet. Those in your teams’ Countries and Regions will appear here.",
    );
    expect(panels()).toEqual([]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/You don’t have access/)).not.toBeInTheDocument();
  });

  it("aren't sent to the page as a list of ids", async () => {
    const { router } = await renderHome(
      hrTeamMemberOf(workerId("Emily Carter")),
    );

    expect(JSON.stringify(router.state.loaderData)).not.toContain(
      workerId("Emily Carter"),
    );
  });
});

describe("the Accounts of an Account team that covers none", () => {
  it("say so, calmly", async () => {
    await renderHome(accountTeamMemberOf());

    expect(section("Accounts")).toHaveTextContent(
      "Your teams don’t cover any Accounts yet. Those in your teams’ Countries and Regions will appear here.",
    );
    expect(panels()).toEqual([]);
    expect(screen.queryByText(/You don’t have access/)).not.toBeInTheDocument();
  });
});

describe("the Nudges the sections refresh on", () => {
  const all = ["account", "legal-entity", "pay-group", "pay-run", "worker"];

  it.each<[string, Grants, string[]]>([
    ["an Account Owner", ownerOf(acme), all],
    ["a Workforce manager", workforceManagerOf(acme), ["account", "worker"]],
    ["an HR manager", hrManagerOf(acme), ["account", "worker"]],
    // Workers too: which Employers of record their Accounts have goes by them.
    ["a Payroll manager", payrollManagerOf(acme), all],
    ["an Account team member", accountTeamMemberOf(acme), all],
    [
      "a Payroll manager who's a Worker",
      allOf(payrollManagerOf(acme), workerIs(sanne)),
      all,
    ],
    ["a Worker", workerIs(sanne), ["worker"]],
    // Accounts too: each row names its Worker's.
    ["an HR team member", hrTeamMemberOf(sanne), ["account", "worker"]],
    [
      "an HR team member who covers nobody",
      hrTeamMemberOf(),
      ["account", "worker"],
    ],
    ["an Account member with neither role", plainMemberOf(acme), ["account"]],
    ["an Owner of Archived Accounts alone", ownerOf(ivyCourt), ["account"]],
  ])("are only of the kinds %s sees", async (_, grants, kinds) => {
    await renderHome(grants);

    const [[last]] = nudges.useNudges.mock.calls.slice(-1);
    expect([...last.kinds].sort()).toEqual(kinds);
  });

  it("are none for a User with nothing", async () => {
    await renderHome({});

    expect(nudges.useNudges).not.toHaveBeenCalled();
  });
});

describe("Home's sections, while an App is under Maintenance", () => {
  const everything = allOf(ownerOf(acme, brightside), workerIs(sanne));

  it.each([
    ["track", ["Active Pay runs"]],
    ["worker", ["Workforce snapshot", "My work"]],
    ["entities", ["Entities & Pay groups"]],
    ["account", ["Accounts"]],
    ["time", []],
  ])("mark only what %s owns, its links still open", async (slug, marked) => {
    await renderHome(everything, { maintenance: [slug] });

    expect(
      screen
        .queryAllByText("Under maintenance")
        .map((badge) => badge.closest("section")?.getAttribute("aria-label")),
    ).toEqual(marked);
    for (const link of within(screen.getByRole("main")).getAllByRole("link")) {
      expect(link).toHaveAttribute("href");
    }
    expect(screen.queryByText(/Maintenance active/)).not.toBeInTheDocument();
  });
});
