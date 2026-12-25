import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker, type Grants } from "@poc/fga/testing";
import {
  createRoutesStub,
  Outlet,
  RouterContextProvider,
  useRevalidator,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createDashboardData,
  dashboardDataContext,
} from "../data/dashboard.server";
import type { AppAnswer } from "../lib/app-answer";
import type { askApp } from "../lib/ask-app.server";
import type { DraftSchedules } from "../lib/attention";
import { auth } from "../lib/auth.server";
import { deferred } from "../test/deferred";
import { seededOn } from "../test/seeded";
import Home, { loader, meta } from "./home";

// Nudges reach the page from the Shell's broker: what matters here is which
// kinds the page listens for, if any.
const nudges = vi.hoisted(() => ({ useNudges: vi.fn() }));
vi.mock("@poc/nudge/react-router", () => nudges);

// How an App is asked, and what each answer means, is `askApp`'s own test's.
const apps = vi.hoisted(() => ({
  askApp: vi.fn<(...args: Parameters<typeof askApp>) => Promise<unknown>>(),
}));
vi.mock("../lib/ask-app.server.ts", () => apps);

type Answer = AppAnswer<DraftSchedules>;
const drafts = (drafts: number, outOfDate = 0): Answer => ({
  kind: "data",
  data: { drafts, outOfDate },
});

beforeEach(() => {
  nudges.useNudges.mockClear();
  apps.askApp.mockReset().mockResolvedValue({ kind: "absent" });
});

/** Today, in UTC, by the clock these tests set and the seed they're dated by. */
const today = "2027-06-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`), toFake: ["Date"] });
  db = await seededOn(today);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const user = {
  id: "auth0|lucy",
  name: "Lucy Fraser",
  email: "lucy@example.com",
};

/** Each kind of User's grants, as FGA would answer Home's questions. */
const administrator: Grants = {
  "platform:poc": ["administrator"],
  "app:worker": ["can_view"],
  "app:account": ["can_view"],
};
const accountOwner: Grants = {
  "app:worker": ["can_view"],
  "app:account": ["can_view"],
};
const worker: Grants = { "app:worker": ["can_view"] };
const ownsNothing: Grants = {};

/** A request's context, as the root middleware leaves it, asking `fga`. */
function requestContext(fga: FakeAsker) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(fgaContext, fga);
  context.set(dashboardDataContext, createDashboardData(db));
  return context;
}

/**
 * Home, for a User FGA answers with `grants` (or doesn't answer), under a
 * root whose loader gives `shellOrigin`, as the App's does.
 */
async function renderHome({
  grants = administrator,
  unavailable = false,
  isolated = false,
  maintenance = [],
}: {
  grants?: Grants;
  unavailable?: boolean;
  isolated?: boolean;
  /** The Apps under Maintenance, by slug. */
  maintenance?: string[];
} = {}) {
  vi.spyOn(auth.maintenance, "apps").mockResolvedValue(
    Object.fromEntries(
      maintenance.map((slug) => [slug, { since: "2027-06-10T09:00:00Z" }]),
    ),
  );
  const fga = fakeAsker(grants, { unavailable });
  const shellOrigin = isolated ? undefined : "https://shell.example";
  let revalidate = () => {};
  function Root() {
    const revalidator = useRevalidator();
    revalidate = () => void revalidator.revalidate();
    return <Outlet />;
  }
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        path: "/",
        loader: () => ({ shellOrigin }),
        Component: Root,
        children: [{ index: true, Component: Home, loader }],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(fga),
  );
  render(<Stub />);
  await screen.findByRole("heading", { name: "Home" });
  return { fga, revalidate };
}

/** Once what's already resolved has rendered. */
const settled = () => act(async () => {});

/** The text of each item of the list `name`. */
const rows = (container: HTMLElement) =>
  within(container)
    .getAllByRole("listitem")
    .map((row) => row.textContent);

const region = (name: string | RegExp) => screen.getByRole("region", { name });

/** Where a link through the Shell goes. */
const shell = (path: string) => `https://shell.example${path}`;

describe("Home, for an Administrator", () => {
  it("shows four figures, each linking to its App's list through the Shell", async () => {
    await renderHome();

    const figures = within(region("Key figures")).getAllByRole("link");
    expect(
      figures.map((figure) => [
        figure.textContent,
        figure.getAttribute("href"),
      ]),
    ).toEqual([
      ["Active workers 56of 68 Workers", shell("/worker")],
      ["Open accounts 7of 8 Accounts", shell("/account")],
      ["Legal Entities 1215 Pay groups", shell("/entities/entities")],
      ["Active Pay runs 103 Overdue · 2 Blocked", shell("/track/pay-runs")],
    ]);
  });

  it("shows neither the jobs, the revenue nor the week's chart", async () => {
    await renderHome();

    expect(screen.queryByText(/jobs/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/revenue/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/this week/i)).not.toBeInTheDocument();
  });

  it("says what needs attention first, in its fixed order, each linking to where it's dealt with", async () => {
    await renderHome({ maintenance: ["track", "time"] });

    const strip = region("Needs attention (4)");
    expect(rows(strip)).toEqual([
      "Maintenance active: Time, Track",
      "3 Overdue Pay runs",
      "2 Blocked Pay runs",
      "2 Misassigned Workers",
    ]);
    expect(
      within(strip)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual([
      shell("/track/pay-runs?overdue=yes"),
      shell("/track/pay-runs?status=blocked"),
      shell("/worker?misassigned"),
    ]);
  });

  it("says one Pay run or Worker in the singular", async () => {
    await db.updateTable("payRunCopies").set({ status: "completed" }).execute();
    await db
      .updateTable("payRunCopies")
      .set({ status: "blocked" })
      .where(
        "id",
        "=",
        db
          .selectFrom("payRunCopies")
          .select("id")
          .where("payDate", "=", "2027-06-11"),
      )
      .execute();
    await db
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("name", "=", "Callum Reid")
      .execute();

    await renderHome();

    expect(rows(region("Needs attention (3)"))).toEqual([
      "1 Overdue Pay run",
      "1 Blocked Pay run",
      "1 Misassigned Worker",
    ]);
  });

  it("adds the Draft Schedules to what needs attention once Entities says, in their place, the rest already there", async () => {
    const entities = deferred<Answer>();
    apps.askApp.mockReturnValue(entities.promise);
    await renderHome();
    expect(rows(region("Needs attention (3)"))).toEqual([
      "3 Overdue Pay runs",
      "2 Blocked Pay runs",
      "2 Misassigned Workers",
    ]);
    expect(region("Key figures")).toBeInTheDocument();

    entities.resolve(drafts(1204, 1));

    const strip = await screen.findByRole("region", {
      name: "Needs attention (4)",
    });
    expect(rows(strip)).toEqual([
      "3 Overdue Pay runs",
      "2 Blocked Pay runs",
      "1,204 Draft Schedules awaiting approval (1 Out of date)",
      "2 Misassigned Workers",
    ]);
    expect(
      within(strip).getByRole("link", { name: /Draft Schedules/ }),
    ).toHaveAttribute("href", shell("/entities/schedules"));
  });

  it("says one Draft Schedule in the singular, and nothing of Out of date when none is", async () => {
    apps.askApp.mockResolvedValue(drafts(1));
    await renderHome();

    expect(
      await screen.findByText("1 Draft Schedule awaiting approval"),
    ).toBeInTheDocument();
  });

  it.each<[string, Answer]>([
    ["there are none", drafts(0)],
    ["Entities is under Maintenance", { kind: "maintenance" }],
    ["Entities can't be asked", { kind: "absent" }],
  ])("says nothing of Draft Schedules when %s", async (_, answer) => {
    apps.askApp.mockResolvedValue(answer);
    await renderHome();
    await settled();

    expect(rows(region("Needs attention (3)"))).toHaveLength(3);
    expect(screen.queryByText(/Draft Schedule/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("notes that it couldn't count the Draft Schedules, and counts them on a retry", async () => {
    apps.askApp.mockResolvedValue({ kind: "failed" });
    await renderHome();
    const note = "Home couldn’t count the Draft Schedules.";
    expect(await screen.findByText(note)).toBeInTheDocument();
    expect(rows(region("Needs attention (3)"))).toHaveLength(3);
    const retried = deferred<Answer>();
    apps.askApp.mockReturnValue(retried.promise);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(apps.askApp).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
    retried.resolve(drafts(4));
    expect(
      await screen.findByText("4 Draft Schedules awaiting approval"),
    ).toBeInTheDocument();
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("refreshes its Copies' figures without waiting for Entities, keeping its last count", async () => {
    apps.askApp.mockResolvedValue(drafts(4));
    const { revalidate } = await renderHome();
    await screen.findByText("4 Draft Schedules awaiting approval");
    const again = deferred<Answer>();
    apps.askApp.mockReturnValue(again.promise);
    await db.updateTable("payRunCopies").set({ status: "completed" }).execute();

    revalidate();

    const strip = await screen.findByRole("region", {
      name: "Needs attention (2)",
    });
    expect(rows(strip)).toEqual([
      "4 Draft Schedules awaiting approval",
      "2 Misassigned Workers",
    ]);
    again.resolve(drafts(5));
    expect(
      await screen.findByText("5 Draft Schedules awaiting approval"),
    ).toBeInTheDocument();
  });

  it("lists the active Pay runs, each with all Home knows of it and a link to it in Track", async () => {
    await renderHome();

    const panel = region("Active Pay runs");
    const [first, , , , last] = within(panel).getAllByRole("listitem");
    expect(within(panel).getAllByRole("listitem")).toHaveLength(5);
    for (const text of [
      "Weekly",
      "Acme Construction Ireland Ltd",
      "Overdue",
      "Blocked",
      "Payroll approval",
      "Acme Construction",
      "Pay date 11 Jun 2027",
    ]) {
      expect(within(first).getByText(text)).toBeInTheDocument();
    }
    expect(first).toHaveTextContent(
      "Next milestone: Payroll approval, 9 Jun 2027",
    );
    expect(within(first).getByRole("link")).toHaveAttribute(
      "href",
      shell("/track/pay-runs/01M9H0ME0000000000000PR003"),
    );
    expect(within(last).getByText("Archived")).toBeInTheDocument();
    expect(within(last).getByText("In progress")).toBeInTheDocument();
    expect(within(last).queryByText("Overdue")).not.toBeInTheDocument();
    expect(
      within(panel).getByRole("link", { name: "View all in Track" }),
    ).toHaveAttribute("href", shell("/track/pay-runs"));
  });

  it("names a Supplementary or Off-cycle Pay run's Cycle, and an Internal one", async () => {
    // Leaves only the two that aren't of a Regular cycle, and one that is.
    await db
      .updateTable("payRunCopies")
      .set({ status: "completed" })
      .where("payDate", "not in", ["2027-07-15", "2027-07-10", "2027-06-30"])
      .execute();

    await renderHome();

    const [regular, offCycle, supplementary] = within(
      region("Active Pay runs"),
    ).getAllByRole("listitem");
    expect(within(regular).getByText("Internal")).toBeInTheDocument();
    expect(within(regular).queryByText("Regular")).not.toBeInTheDocument();
    expect(within(offCycle).getByText("Off-cycle")).toBeInTheDocument();
    expect(within(offCycle).getByText("Internal")).toBeInTheDocument();
    expect(
      within(supplementary).getByText("Supplementary"),
    ).toBeInTheDocument();
    expect(within(supplementary).queryByText("Internal")).toBeNull();
    expect(within(supplementary).getByText("Not started")).toBeInTheDocument();
  });

  it("lists who starts and who leaves, with their Account or Unallocated", async () => {
    await renderHome();

    const panel = region("Workforce changes");
    const starters = within(panel).getByRole("list", {
      name: "Upcoming starters",
    });
    expect(within(starters).getAllByRole("listitem")).toHaveLength(4);
    expect(rows(starters).at(-1)).toBe("Hannah PriceUnallocated30 Jun 2027");
    const leavers = within(panel).getByRole("list", {
      name: "Upcoming leavers",
    });
    expect(rows(leavers)[1]).toBe("Nguyễn Thị LanAcme Construction19 Jun 2027");
    expect(
      within(leavers).getAllByRole("link")[1].getAttribute("href"),
    ).toMatch(/^https:\/\/shell\.example\/worker\/workers\/\w{26}$/);
    expect(
      within(panel).getByRole("link", { name: "View Workers" }),
    ).toHaveAttribute("href", shell("/worker"));
  });

  it("is calm with nothing to say", async () => {
    await db.updateTable("payRunCopies").set({ status: "completed" }).execute();
    await db
      .updateTable("workerCopies")
      .set({ payGroupId: null, startDate: null, leavingDate: null })
      .execute();

    await renderHome();

    expect(screen.queryByText(/Needs attention/)).not.toBeInTheDocument();
    expect(region("Key figures")).toHaveTextContent(
      /Active Pay runs\s+0All on track/,
    );
    const payRuns = region("Active Pay runs");
    expect(payRuns).toHaveTextContent("No active pay runs.");
    expect(
      within(payRuns).getByRole("link", { name: "View Schedules" }),
    ).toHaveAttribute("href", shell("/entities/schedules"));
    expect(region("Workforce changes")).toHaveTextContent(
      "No upcoming starters or leavers in the next 30 days.",
    );
  });

  it("leaves out only the list with no one in it", async () => {
    await db.updateTable("workerCopies").set({ leavingDate: null }).execute();

    await renderHome();

    const panel = region("Workforce changes");
    expect(within(panel).getByText("Upcoming starters")).toBeInTheDocument();
    expect(
      within(panel).queryByText("Upcoming leavers"),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["worker", ["Active workers"], "Workforce changes"],
    ["account", ["Open accounts"], undefined],
    ["entities", ["Legal Entities"], undefined],
    ["track", ["Active Pay runs"], "Active Pay runs"],
    ["time", [], undefined],
  ])(
    "marks only what %s owns while it's under Maintenance, its links still open",
    async (slug, figures, panel) => {
      await renderHome({ maintenance: [slug] });

      const marked = within(region("Key figures"))
        .getAllByRole("link")
        .filter((link) => within(link).queryByText("Under maintenance"));
      expect(marked.map((link) => link.textContent)).toEqual(
        figures.map((label) => expect.stringContaining(label)),
      );
      for (const link of marked) expect(link).toHaveAttribute("href");
      for (const name of ["Active Pay runs", "Workforce changes"]) {
        expect(
          within(region(name)).queryAllByText("Under maintenance"),
        ).toHaveLength(name === panel ? 1 : 0);
        expect(within(region(name)).getAllByRole("listitem")).not.toHaveLength(
          0,
        );
      }
    },
  );

  it("shows its links disabled without a Shell, as in Isolation", async () => {
    await renderHome({ isolated: true });

    for (const link of within(screen.getByRole("main")).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("href");
      expect(link).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("refreshes on Nudges of every kind of record Home copies", async () => {
    await renderHome();

    expect(nudges.useNudges).toHaveBeenCalledWith({
      kinds: ["worker", "account", "legal-entity", "pay-group", "pay-run"],
    });
  });

  it("shows no Apps' cards", async () => {
    await renderHome();

    expect(
      screen.queryByRole("region", { name: "Your Apps" }),
    ).not.toBeInTheDocument();
  });
});

describe("Home, for everyone else", () => {
  it.each([
    ["an Account Owner", accountOwner],
    ["a Worker", worker],
    ["a User who owns nothing", ownsNothing],
  ])("asks Entities nothing for %s", async (_, grants) => {
    await renderHome({ grants });

    expect(apps.askApp).not.toHaveBeenCalledWith(
      expect.anything(),
      "entities",
      expect.anything(),
    );
  });

  it("asks FGA once, in one BatchCheck, whether the User sees Worker and Account and is an Administrator", async () => {
    const fga = fakeAsker(accountOwner);
    const asked = vi.spyOn(fga, "checkEach");
    const others = [
      vi.spyOn(fga, "check"),
      vi.spyOn(fga, "can"),
      vi.spyOn(fga, "visibleApps"),
    ];

    await loader({
      context: requestContext(fga),
    } as unknown as Parameters<typeof loader>[0]);

    expect(asked).toHaveBeenCalledOnce();
    expect(asked).toHaveBeenCalledWith([
      { object: "app:worker", relation: "can_view" },
      { object: "app:account", relation: "can_view" },
      { object: "platform:poc", relation: "administrator" },
    ]);
    for (const other of others) expect(other).not.toHaveBeenCalled();
  });

  it("shows an Account Owner a Workers and an Accounts card, with no figures", async () => {
    await renderHome({ grants: accountOwner });

    const apps = screen.getByRole("region", { name: "Your Apps" });
    const cards = within(apps).getAllByRole("link");
    expect(cards.map((card) => card.getAttribute("href"))).toEqual([
      "https://shell.example/worker",
      "https://shell.example/account",
    ]);
    expect(cards[0]).toHaveTextContent(/^Workers.+/);
    expect(cards[1]).toHaveTextContent(/^Accounts.+/);
    expect(apps).not.toHaveTextContent(/\d/);
    expect(
      screen.queryByRole("region", { name: "Key figures" }),
    ).not.toBeInTheDocument();
  });

  it("shows a Worker only the Workers card, linking to the Worker App", async () => {
    await renderHome({ grants: worker });

    const apps = screen.getByRole("region", { name: "Your Apps" });
    const cards = within(apps).getAllByRole("link");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveAttribute("href", "https://shell.example/worker");
    expect(cards[0]).toHaveTextContent(/^Workers/);
  });

  it("listens for no Nudges", async () => {
    await renderHome({ grants: accountOwner });

    expect(nudges.useNudges).not.toHaveBeenCalled();
  });

  it("greets a User who owns nothing and says they don't own any Workers or Accounts yet", async () => {
    await renderHome({ grants: ownsNothing });

    expect(screen.getByText("Hello, Lucy Fraser.")).toBeInTheDocument();
    expect(
      screen.getByText("You don’t own any Workers or Accounts yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Your Apps" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Key figures" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Home, while FGA is unavailable", () => {
  it("shows no figures or cards, but a notice and a retry", async () => {
    await renderHome({ unavailable: true });

    expect(
      screen.getByText(
        "Home couldn’t check which Apps you can use. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Key figures" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Your Apps" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("You don’t own any Workers or Accounts yet."),
    ).not.toBeInTheDocument();
    expect(nudges.useNudges).not.toHaveBeenCalled();
  });

  it("shows the User's Apps once FGA answers a retry", async () => {
    const { fga } = await renderHome({ grants: worker, unavailable: true });

    fga.unavailable = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    const apps = await screen.findByRole("region", { name: "Your Apps" });
    expect(within(apps).getByRole("link")).toHaveAttribute(
      "href",
      "https://shell.example/worker",
    );
    expect(screen.queryByText(/Home couldn’t check/)).not.toBeInTheDocument();
  });
});

describe("Home's title", () => {
  it("is Home", () => {
    expect(meta()).toEqual([{ title: "Home" }]);
  });
});

describe("Home's App header", () => {
  it.each([
    ["an Administrator", administrator],
    ["an Account Owner", accountOwner],
    ["a User who owns nothing", ownsNothing],
  ])(
    "opens for %s with Home as the page's one h1, in its App header",
    async (_, grants) => {
      await renderHome({ grants });

      expect(
        screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
      ).toEqual(["Home"]);
      expect(
        within(screen.getByRole("banner")).getByRole("heading", { level: 1 }),
      ).toHaveTextContent("Home");
    },
  );
});
