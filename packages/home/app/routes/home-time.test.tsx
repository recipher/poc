import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { accounts as seededAccounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import type { Grants } from "@poc/fga/testing";
import { workers } from "@poc/worker/seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { archivedAccount, archivedWorker } from "../../db/seeded-local-copies";
import type { DB } from "../../db/types";
import type { AppAnswer } from "../lib/app-answer";
import type { askApp } from "../lib/ask-app.server";
import { auth } from "../lib/auth.server";
import { deferred } from "../test/deferred";
import {
  allOf,
  hrTeamMemberOf,
  hrManagerOf,
  ownerOf,
  payrollManagerOf,
  workerIs,
  workforceManagerOf,
} from "../test/fga";
import {
  type RenderOptions,
  renderAnsweredHome,
  renderSectionsHome,
} from "../test/render-home";
import { activeAccounts, seededOn } from "../test/seeded";
import {
  coveredBody,
  managerBody,
  quietBody,
  workerBody,
} from "../test/time-answer";

const nudges = vi.hoisted(() => ({
  useNudges: vi.fn(),
  revalidatingForNudge: vi.fn(() => false),
}));
vi.mock("@poc/nudge/react-router", () => nudges);

type Reply = { body: unknown } | AppAnswer<never>;
const time = vi.hoisted(() => ({
  reply: undefined as unknown as () => Promise<Reply> | Reply,
  asked: [] as { app: string; account?: string; covered?: string }[],
}));
// How an App is asked is `askApp`'s own test's. This reads the JSON as it does.
vi.mock("../lib/ask-app.server.ts", () => ({
  askApp: (async (_context, app, read, { query } = {}) => {
    time.asked.push({ app, ...query });
    const reply = await time.reply();
    if (!("body" in reply)) return reply;
    const data = read(reply.body);
    return data === undefined ? { kind: "failed" } : { kind: "data", data };
  }) satisfies typeof askApp,
}));

const today = "2027-06-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  time.asked.length = 0;
  nudges.revalidatingForNudge.mockReturnValue(false);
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
const sanne = workerIs(workers.find(({ name }) => name === "Sanne Visser")!.id);
const everyHat = allOf(ownerOf(acme, brightside), sanne);

async function nudge({
  revalidate,
}: Awaited<ReturnType<typeof renderSectionsHome>>["router"]) {
  nudges.revalidatingForNudge.mockReturnValueOnce(true);
  await act(() => revalidate());
}

const renderHome = (grants: Grants, options?: RenderOptions) =>
  renderAnsweredHome(db, grants, options);
const says = (body: unknown) => {
  time.reply = () => ({ body });
};

const shell = (path: string) => `https://shell.example${path}`;
const region = (name: string | RegExp) => screen.getByRole("region", { name });
const noRegion = (name: string | RegExp) =>
  expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
const strip = () => region(/^Needs attention/);
const rows = (container: HTMLElement) =>
  within(container)
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const links = (container: HTMLElement) =>
  within(container)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));
const timePanels = [
  "Leave to decide",
  "Who’s off",
  "Coming up",
  "Balances",
  "Timesheet",
];
const shownTimePanels = () =>
  timePanels.filter((name) => screen.queryByRole("region", { name }));

describe("whether Time is asked", () => {
  beforeEach(() => says({}));

  it.each<[string, Grants, RenderOptions, string | undefined]>([
    ["a Worker", sanne, {}, undefined],
    ["a Workforce manager of one Account", workforceManagerOf(acme), {}, acme],
    ["an HR manager of one Account", hrManagerOf(acme), {}, acme],
    ["an Account Owner of several", ownerOf(acme, brightside), {}, undefined],
    [
      "one Account chosen",
      ownerOf(acme, brightside),
      { search: `?account=${brightside}` },
      brightside,
    ],
    [
      "an Account that isn't theirs",
      ownerOf(acme, brightside),
      { search: "?account=nonsense" },
      undefined,
    ],
    [
      "a Worker whose Accounts FGA didn't list",
      everyHat,
      { silent: ["account"] },
      undefined,
    ],
  ])("is once for %s", async (_, grants, options, account) => {
    await renderHome(grants, options);

    expect(time.asked).toEqual([{ app: "time", account }]);
  });

  it.each<[string, Grants, RenderOptions?]>([
    ["a Payroll manager", payrollManagerOf(acme)],
    ["an Archived Worker", workerIs(archivedWorker.id)],
    ["an HR team member who covers nobody", hrTeamMemberOf()],
    ["an Owner of Archived Accounts alone", ownerOf(archivedAccount.id)],
    ["a User with nothing", {}],
    [
      "sections FGA didn't answer for",
      everyHat,
      { silent: ["account", "worker"] },
    ],
    ["a User FGA says nothing of", everyHat, { silent: ["batchCheck"] }],
  ])(
    "is not at all for %s, who sees nothing of it",
    async (_, grants, options) => {
      await renderHome(grants, options);

      expect(time.asked).toEqual([]);
      expect(shownTimePanels()).toEqual([]);
      expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
    },
  );
});

const workerId = (name: string) =>
  workers.find((worker) => worker.name === name)!.id;
const hannah = workerId("Hannah Price");
const priyanka = workerId("Priyanka Nair");
const sione = workerId("Sione Taufa");
const hr = hrTeamMemberOf(hannah, priyanka);

describe("the Workers an HR team member covers, from Time", () => {
  it("are asked for once, with whatever else they need of it", async () => {
    says({});
    await renderHome(allOf(ownerOf(acme), hr));

    expect(time.asked).toEqual([{ app: "time", account: acme, covered: "1" }]);
  });

  it("are who's off of them all, and the Unallocated's Leave to decide, each saying whose", async () => {
    says({ covered: coveredBody });
    await renderHome(hr);

    const queue = region("Leave to decide");
    expect(queue).toHaveTextContent("First 1 of 2");
    expect(rows(queue)).toEqual([
      "Hannah PriceAnnual leaveUnallocated5 Jul – 6 Jul 20272 days",
    ]);
    expect(links(queue)[0]).toBe(shell("/time/team?list=requests&hr=1"));
    const off = region("Who’s off");
    expect(rows(off)).toEqual([
      "Hannah PriceSicknessUnallocatedSince 1 Jun 2027",
      "Priyanka NairAnnual leaveCobalt Facilities15 Jun – 16 Jun 2027",
    ]);
    // Everyone's, so Team's whole list.
    expect(links(off)[0]).toBe(shell("/time/team"));
  });

  it("say their Country when they're in more than one", async () => {
    says({ covered: coveredBody });
    await renderHome(hrTeamMemberOf(hannah, sione));

    expect(rows(region("Leave to decide"))[0]).toContain(
      "UnallocatedUnited Kingdom",
    );
    expect(rows(region("Who’s off"))[1]).toContain(
      "Cobalt FacilitiesUnited Kingdom",
    );
  });

  it("need attention when Unallocated, each line opening Team at them", async () => {
    says({ covered: coveredBody });
    await renderHome(hr);

    expect(rows(strip())).toEqual([
      "2 Leave requests for the HR team to decide",
      "5 Missing days on Unallocated Workers’ Timesheets",
      "1 Open Absence among Unallocated Workers",
      "1 Requirement not yet booked among Unallocated Workers",
    ]);
    expect(links(strip())).toEqual([
      shell("/time/team?list=requests&hr=1"),
      shell("/time/team?missing=1&account=unallocated"),
      shell("/time/team/hannah/time-off?account=unallocated"),
      shell("/time/team?account=unallocated"),
    ]);
  });

  it("share one Needs attention with every other role's, whose lines open their own Account", async () => {
    says({
      worker: workerBody,
      manager: { ...managerBody(acme), account: acme },
      covered: coveredBody,
    });
    await renderHome(allOf(workforceManagerOf(acme), hr, sanne));

    expect(screen.getAllByText(/^Needs attention/)).toHaveLength(1);
    expect(rows(strip())).toEqual([
      "6 Leave requests to decide",
      "2 Leave requests for the HR team to decide",
      "4 Missing days on your Workers’ Timesheets",
      "5 Missing days on Unallocated Workers’ Timesheets",
      "1 Open Absence among your Workers",
      "1 Open Absence among Unallocated Workers",
      "2 Requirements not yet booked among your Workers",
      "1 Requirement not yet booked among Unallocated Workers",
      "3 Missing days on your Timesheet",
      "Your Absence has no end date yet",
      "1 Carry-over of yours expires soon",
      "1 Requirement you haven’t booked yet",
    ]);
    expect(links(strip()).slice(0, 2)).toEqual([
      shell(`/time/team?list=requests&account=${acme}`),
      shell("/time/team?list=requests&hr=1"),
    ]);
    const onAccount = within(region("Acme Construction"));
    expect(
      links(onAccount.getByRole("region", { name: "Leave to decide" }))[0],
    ).toBe(shell(`/time/team?list=requests&account=${acme}`));
  });

  it("are left out without a word by a Time a deploy behind", async () => {
    says({ worker: workerBody });
    await renderHome(allOf(hr, sanne));

    expect(shownTimePanels()).toEqual(["Coming up", "Balances", "Timesheet"]);
    expect(region("Workforce snapshot")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each<[string, Reply, string]>([
    ["is shut", { kind: "maintenance" }, "Time is under Maintenance"],
    ["fails", { kind: "failed" }, "Couldn’t load Time’s summary."],
  ])("lose only Time's panels when it %s", async (_, reply, notice) => {
    time.reply = () => reply;
    await renderHome(hr);

    const covered = region("Workforce snapshot").parentElement!;
    expect(covered).toHaveTextContent(notice);
    expect(covered).toHaveTextContent("2 Workers");
    expect(shownTimePanels()).toEqual([]);
    noRegion(/^Needs attention/);
  });

  it("show their snapshot while Time is slow to answer", async () => {
    time.reply = () => deferred<Reply>().promise;
    await renderSectionsHome(db, hr);

    expect(region("Workforce snapshot")).toHaveTextContent("2 Workers");
    expect(region("Who’s off")).toHaveTextContent("Loading…");
  });

  it("are asked for once FGA, silent before, says whom they cover with a Nudge", async () => {
    says({ covered: coveredBody });
    const { fga, router } = await renderHome(hr, { silent: ["covered_by_hr"] });
    expect(time.asked).toEqual([]);
    fga.silent.clear();

    await nudge(router);

    expect(
      await screen.findByRole("region", { name: "Leave to decide" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(time.asked).toHaveLength(1));
  });
});

describe("what needs attention, with Time's", () => {
  it("shows the Pay runs at once, then puts Time's after them in their fixed order", async () => {
    const answer = deferred<Reply>();
    time.reply = () => answer.promise;
    await renderSectionsHome(db, everyHat);
    expect(rows(strip())).toEqual(["2 Overdue Pay runs", "2 Blocked Pay runs"]);

    answer.resolve({
      body: { worker: workerBody, manager: managerBody(acme) },
    });

    await screen.findByText("6 Leave requests to decide");
    expect(rows(strip())).toEqual([
      "2 Overdue Pay runs",
      "2 Blocked Pay runs",
      "6 Leave requests to decide",
      "4 Missing days on your Workers’ Timesheets",
      "1 Open Absence among your Workers",
      "2 Requirements not yet booked among your Workers",
      "3 Missing days on your Timesheet",
      "Your Absence has no end date yet",
      "1 Carry-over of yours expires soon",
      "1 Requirement you haven’t booked yet",
    ]);
    expect(links(strip())).toEqual([
      shell("/track/pay-runs?overdue=yes"),
      shell("/track/pay-runs?status=blocked"),
      shell("/time/team?list=requests"),
      shell("/time/team?missing=1"),
      shell("/time/team/lotte/time-off"),
      shell("/time/team"),
      shell("/time/my-timesheet"),
      shell("/time/my-time-off"),
      shell("/time/my-time-off"),
      shell("/time/my-time-off"),
    ]);
  });

  it("opens Time at the Account chosen", async () => {
    const manager = managerBody(acme);
    manager.attention.openAbsences = { count: 2, workerId: null };
    says({ manager });
    await renderHome(workforceManagerOf(acme, brightside), {
      search: `?account=${acme}`,
    });

    await screen.findByText("2 Open Absences among your Workers");
    expect(links(strip())).toEqual([
      shell(`/time/team?list=requests&account=${acme}`),
      shell(`/time/team?missing=1&account=${acme}`),
      shell(`/time/team?account=${acme}`),
      shell(`/time/team?account=${acme}`),
    ]);
  });
});

describe("where what Time says of their Accounts opens Team", () => {
  const nine = activeAccounts(9);
  const linksWith = (account: string, worker = "") => ({
    strip: [
      shell(`/time/team?list=requests${account && `&${account}`}`),
      shell(`/time/team?missing=1${account && `&${account}`}`),
      shell(`/time/team/lotte/time-off${worker}`),
      shell(`/time/team${account && `?${account}`}`),
    ],
    leaveToDecide: [
      shell(`/time/team?list=requests${account && `&${account}`}`),
      shell(`/time/team/kenji/time-off${worker}`),
      shell(`/time/team/maja/time-off${worker}`),
    ],
    whosOff: [
      shell(`/time/team${account && `?${account}`}`),
      shell(`/time/team/lotte/time-off${worker}`),
      shell(`/time/team/sanne/time-off${worker}`),
      shell(`/time/team${account && `?${account}`}`),
    ],
  });
  const yours = linksWith("account=yours", "?account=yours");
  const unfiltered = linksWith("");

  it.each<[string, Grants, string, ReturnType<typeof linksWith>]>([
    [
      "their Accounts, for an Owner of several on an HR team",
      allOf(ownerOf(acme, brightside), hr),
      "",
      yours,
    ],
    [
      "their Accounts, for a Workforce manager of several on an HR team",
      allOf(workforceManagerOf(acme, brightside), hr),
      "",
      yours,
    ],
    [
      "their Accounts, with too many to choose from and an HR team",
      allOf(ownerOf(...nine), hr),
      "",
      yours,
    ],
    [
      "the one chosen, with an HR team",
      allOf(ownerOf(acme, brightside), hr),
      acme,
      linksWith(`account=${acme}`),
    ],
    [
      "their only one, with an HR team",
      allOf(ownerOf(acme), hr),
      "",
      linksWith(`account=${acme}`),
    ],
    [
      "everyone, for an Owner of several alone",
      ownerOf(acme, brightside),
      "",
      unfiltered,
    ],
    [
      "everyone, for an Owner of several whose HR team covers nobody",
      allOf(ownerOf(acme, brightside), hrTeamMemberOf()),
      "",
      unfiltered,
    ],
    [
      "everyone, for a Workforce manager of one alone",
      workforceManagerOf(acme),
      "",
      unfiltered,
    ],
  ])("is at %s", async (_, grants, account, opens) => {
    time.reply = () => ({
      body: {
        manager: {
          ...managerBody(acme),
          account: time.asked.at(-1)?.account ?? null,
        },
        covered: quietBody,
      },
    });
    await renderHome(grants, { search: account && `?account=${account}` });

    const accounts = within(region(/^(Accounts|Acme Construction)$/));
    expect({
      strip: links(strip()).filter((link) => link?.includes("/time/")),
      leaveToDecide: links(
        accounts.getByRole("region", { name: "Leave to decide" }),
      ),
      whosOff: links(accounts.getByRole("region", { name: "Who’s off" })),
    }).toEqual(opens);
  });
});

describe("a manager's panels from Time", () => {
  it("are the Leave to decide, above the Pay runs, and who's off, above the Workforce", async () => {
    says({ manager: managerBody(acme) });
    await renderHome(ownerOf(acme, brightside));

    const queue = region("Leave to decide");
    expect(queue).toHaveTextContent("First 2 of 6");
    expect(rows(queue)).toEqual([
      "Kenji WatanabeAnnual leaveAcme ConstructionBreaks a LimitOver Balance5 Jul – 12 Jul 20276 days",
      "Maja NyströmParental leaveAcme Construction19 Jul – 30 Jul 20271 week 5 days",
    ]);
    expect(links(queue)).toEqual([
      shell("/time/team?list=requests"),
      shell("/time/team/kenji/time-off"),
      shell("/time/team/maja/time-off"),
    ]);

    const off = region("Who’s off");
    expect(rows(within(off).getByRole("list", { name: "Off today" }))).toEqual([
      "Lotte PeetersSicknessAcme ConstructionSince 1 Jun 2027",
    ]);
    expect(
      rows(within(off).getByRole("list", { name: "Next 14 days" })),
    ).toEqual([
      "Sanne VisserAnnual leaveAcme Construction15 Jun 2027 (morning)",
    ]);
    expect(links(off)).toEqual([
      shell("/time/team"),
      shell("/time/team/lotte/time-off"),
      shell("/time/team/sanne/time-off"),
      shell("/time/team"),
    ]);

    expect(
      within(region("Accounts"))
        .getAllByRole("region")
        .map((panel) => panel.getAttribute("aria-label")),
    ).toEqual([
      "Leave to decide",
      "Active Pay runs",
      "Who’s off",
      "Workforce snapshot",
      "Entities & Pay groups",
    ]);
  });

  it("don't say whose when narrowed to one Account, and open Team at it", async () => {
    says({ manager: managerBody(acme) });
    await renderHome(workforceManagerOf(acme, brightside), {
      search: `?account=${acme}`,
    });

    for (const name of ["Leave to decide", "Who’s off"]) {
      expect(region(name)).not.toHaveTextContent("Acme Construction");
    }
    expect(links(region("Leave to decide"))[0]).toBe(
      shell(`/time/team?list=requests&account=${acme}`),
    );
    expect(links(region("Who’s off"))[0]).toBe(
      shell(`/time/team?account=${acme}`),
    );
  });

  it("have no queue and a calm Who's off when there's no one in either", async () => {
    says({ manager: quietBody });
    await renderHome(workforceManagerOf(acme));

    noRegion("Leave to decide");
    expect(region("Who’s off")).toHaveTextContent(
      "No one is off over the next 14 days.",
    );
    noRegion(/^Needs attention/);
  });

  it("aren't shown on an Account the User only runs payroll for", async () => {
    says({ worker: workerBody, manager: managerBody(acme) });
    await renderHome(
      allOf(workforceManagerOf(acme), payrollManagerOf(brightside), sanne),
      { search: `?account=${brightside}` },
    );

    expect(shownTimePanels()).toEqual(["Coming up", "Balances", "Timesheet"]);
    expect(strip()).not.toHaveTextContent("your Workers");
  });

  it.each<[string, string | null]>([
    ["every Account's", null],
    ["another's", brightside],
  ])(
    "aren't shown, nor counted, when Time says the answer is %s, though it has no rows",
    async (_, account) => {
      const manager = {
        ...quietBody,
        account,
        attention: managerBody(acme).attention,
      };
      says({ worker: workerBody, manager });
      await renderHome(everyHat, { search: `?account=${acme}` });

      expect(shownTimePanels()).toEqual(["Coming up", "Balances", "Timesheet"]);
      expect(strip()).not.toHaveTextContent("your Workers");
    },
  );

  it.each<[string, string, string | null]>([
    ["the one Account chosen", `?account=${acme}`, acme],
    ["them all, with none chosen", "", null],
  ])("are shown when Time says it answered for %s", async (_, search, id) => {
    says({ manager: { ...managerBody(acme), account: id } });
    await renderHome(ownerOf(acme, brightside), { search });

    expect(region("Leave to decide")).toHaveTextContent("Kenji Watanabe");
  });

  it("aren't shown when Time answers for other Accounts than the one asked for", async () => {
    says({ worker: workerBody, manager: managerBody(brightside) });
    await renderHome(everyHat, { search: `?account=${acme}` });

    expect(shownTimePanels()).toEqual(["Coming up", "Balances", "Timesheet"]);
  });
});

describe("a Worker's panels from Time", () => {
  it("are what's coming up, their Balances and this week's Timesheet", async () => {
    says({ worker: workerBody });
    await renderHome(sanne);

    const comingUp = region("Coming up");
    expect(rows(comingUp)).toEqual([
      "SicknessRecordedSince 8 Jun 2027",
      "River DayHoliday24 Jun 2027",
      "Annual leaveRequested5 Jul (afternoon) – 9 Jul 2027",
      "ClosedClosure16 Jul 2027",
    ]);
    expect(within(comingUp).getByText("Requested")).toHaveAttribute(
      "data-tone",
      "progress",
    );
    expect(within(comingUp).getByText("Recorded")).toHaveAttribute(
      "data-tone",
      "neutral",
    );
    expect(comingUp).toHaveTextContent("The first 4. More are in Time.");
    expect(links(comingUp)).toEqual([shell("/time/my-time-off")]);

    const balances = region("Balances");
    expect(rows(balances)).toEqual([
      "Annual leave5 days booked · 2.5 days Requested15 days left",
      "Time back7h 30m over",
    ]);
    expect(links(balances)).toEqual([shell("/time/my-time-off")]);

    const timesheet = region("Timesheet");
    expect(timesheet).toHaveTextContent(
      "2 days recorded · 5 Expected · 1 Missing",
    );
    expect(timesheet).toHaveTextContent("Today: Not recorded yet");
    expect(links(timesheet)).toEqual([shell("/time/my-timesheet")]);
  });

  it.each<[string, string[], string]>([
    ["one role", ["hr_manager"], "Waiting for an HR manager"],
    ["our HR team", ["hr_team"], "Waiting for the HR team"],
    [
      "any of several",
      ["workforce_manager", "hr_manager", "account_owner", "hr_team"],
      "Waiting for a Workforce manager, an HR manager, the Account Owner or the HR team",
    ],
    [
      "a role Home knows and one it doesn't",
      ["regional_director", "hr_manager"],
      "Waiting for an HR manager",
    ],
    ["only a role Home doesn't know", ["regional_director"], ""],
    ["nobody", [], ""],
  ])(
    "say who a Requested item waits for when it's %s",
    async (_, waitsFor, waiting) => {
      const items = workerBody.comingUp.items.map((item) =>
        item.kind === "timeOff" && item.state === "requested"
          ? { ...item, waitsFor }
          : item,
      );
      says({ worker: { ...workerBody, comingUp: { items, hasMore: false } } });
      await renderHome(sanne);

      expect(rows(region("Coming up"))).toEqual([
        "SicknessRecordedSince 8 Jun 2027",
        "River DayHoliday24 Jun 2027",
        `Annual leaveRequested${waiting}5 Jul (afternoon) – 9 Jul 2027`,
        "ClosedClosure16 Jul 2027",
      ]);
    },
  );

  it("names calendar days in a Balance, beside one in Working days and never added to it", async () => {
    says({
      worker: {
        ...workerBody,
        balances: [
          workerBody.balances[0],
          {
            typeId: "vacation",
            typeName: "Vacation",
            unit: "calendarDays",
            remaining: 18,
            booked: 12,
            // A part of a day, as leave cut while it's paused leaves.
            requested: 1.335,
          },
        ],
      },
    });
    await renderHome(sanne);

    expect(
      within(region("Balances"))
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual([
      "Annual leave5 days booked · 2.5 days Requested15 days left",
      "Vacation12 calendar days booked · 1.34 calendar days Requested18 calendar days left",
    ]);
  });

  it("are calm with nothing in them, and have no Timesheet while it's Off", async () => {
    says({
      worker: {
        attention: {
          missingTimesheetDays: 0,
          openAbsences: 0,
          expiringCarryOvers: 0,
          unbookedRequirements: 0,
        },
        balances: [],
        comingUp: { items: [], hasMore: false },
        timesheet: null,
      },
    });
    await renderHome(sanne);

    expect(region("Coming up")).toHaveTextContent(
      "Nothing coming up in the next 60 days.",
    );
    expect(region("Balances")).toHaveTextContent(
      "No Balances in this Leave year.",
    );
    noRegion("Timesheet");
    noRegion(/^Needs attention/);
  });
});

describe("while Time hasn't answered", () => {
  it("has a skeleton for each panel, and says Time is waking up after 5 seconds", async () => {
    vi.useFakeTimers({
      now: new Date(`${today}T12:00:00Z`),
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    time.reply = () => new Promise(() => {});
    await renderSectionsHome(db, everyHat);

    expect(shownTimePanels()).toEqual(timePanels);
    expect(screen.getAllByText("Loading…")).toHaveLength(5);
    expect(region("Active Pay runs")).toHaveTextContent("Pay date");
    const note = "Taking a moment to wake up Time…";
    expect(screen.queryByText(note)).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(screen.getAllByText(note)).toHaveLength(2);
  });
});

describe("without Time's answer", () => {
  it("says calmly that it's under Maintenance, in place of the panels, with no retry", async () => {
    time.reply = () => ({
      kind: "maintenance",
      message: "Moving to a bigger database.",
      until: "2027-06-10T15:00:00Z",
    });
    await renderHome(everyHat);

    expect(shownTimePanels()).toEqual([]);
    expect(screen.getAllByText("Time is under Maintenance")).toHaveLength(2);
    expect(screen.getAllByText("Moving to a bigger database.")).toHaveLength(2);
    const back = screen
      .getAllByText(/^Expected back/)[0]
      .querySelector("time")!;
    expect(back.dateTime).toBe("2027-06-10T15:00:00.000Z");
    // British and 24-hour, in whichever zone runs this.
    expect(back).toHaveTextContent(/^1[01] Jun 2027, \d\d:00$/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(rows(strip())).toHaveLength(2);
    expect(region("Active Pay runs")).toBeInTheDocument();
  });

  it("copes with Maintenance that says no more, or an end that's no time", async () => {
    time.reply = () => ({ kind: "maintenance", until: "soon" });
    await renderHome(sanne);

    expect(screen.getByText("Time is under Maintenance")).toBeInTheDocument();
    expect(screen.queryByText(/Expected back/)).not.toBeInTheDocument();
  });

  it.each<[string, Reply]>([
    ["can't be asked", { kind: "absent" }],
    ["has nothing for them", { body: {} }],
  ])("says nothing at all when Time %s", async (_, reply) => {
    time.reply = () => reply;
    await renderHome(everyHat);

    expect(shownTimePanels()).toEqual([]);
    expect(screen.queryByText(/Time/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(region("Workforce snapshot")).toBeInTheDocument();
  });

  it("says it couldn't load it, and loads it on a retry", async () => {
    time.reply = () => ({ kind: "failed" });
    await renderHome(sanne);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t load Time’s summary.",
    );
    const again = deferred<Reply>();
    time.reply = () => again.promise;

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(time.asked).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
    again.resolve({ body: { worker: workerBody } });

    expect(
      await screen.findByRole("region", { name: "Balances" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each<[string, unknown]>([
    ["isn't an object", "hello"],
    ["lacks a part's list", { worker: { ...workerBody, balances: undefined } }],
    [
      "has a day that's no date",
      {
        worker: {
          ...workerBody,
          comingUp: {
            items: [{ kind: "holiday", date: "2027-02-30", name: "None" }],
            hasMore: false,
          },
        },
      },
    ],
    [
      "has a unit Home doesn't know",
      {
        worker: {
          ...workerBody,
          balances: [{ ...workerBody.balances[0], unit: "fortnights" }],
        },
      },
    ],
  ])("takes one that %s for a failure", async (_, body) => {
    says(body);
    await renderHome(sanne);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(region("My work")).toHaveTextContent("Sanne Visser");
  });

  it("takes one with more in it than Home knows", async () => {
    says({ worker: { ...workerBody, mood: "sunny" }, weather: {} });
    await renderHome(sanne);

    expect(region("Balances")).toHaveTextContent("Annual leave");
  });
});

describe("when Time is asked again", () => {
  it("shows nothing of the last Account once another is chosen, but the User's own still", async () => {
    says({ worker: workerBody, manager: managerBody(acme) });
    await renderHome(everyHat, { search: `?account=${acme}` });
    expect(region("Leave to decide")).toHaveTextContent("Kenji Watanabe");
    const next = deferred<Reply>();
    time.reply = () => next.promise;

    const tab = screen.getByRole("tab", { name: "Brightside Homes" });
    act(() => tab.focus());
    fireEvent.click(tab);

    await waitFor(() => expect(tab).toHaveAttribute("aria-selected", "true"));
    expect(screen.queryByText("Kenji Watanabe")).not.toBeInTheDocument();
    expect(screen.queryByText("Lotte Peeters")).not.toBeInTheDocument();
    expect(
      within(region("Who’s off")).getByText("Loading…"),
    ).toBeInTheDocument();
    expect(strip()).not.toHaveTextContent("your Workers");
    expect(strip()).toHaveTextContent("3 Missing days on your Timesheet");
    expect(region("Balances")).toHaveTextContent("Annual leave");
    expect(tab).toHaveFocus();

    next.resolve({ body: { worker: workerBody, manager: quietBody } });
    expect(
      await screen.findByText("No one is off over the next 14 days."),
    ).toBeInTheDocument();
  });

  it("keeps what it last said until the next comes", async () => {
    says({ worker: workerBody });
    const { router } = await renderHome(sanne);
    const next = deferred<Reply>();
    time.reply = () => next.promise;

    await act(() => router.revalidate());

    expect(time.asked).toHaveLength(2);
    expect(region("Balances")).toHaveTextContent("15 days left");
    next.resolve({
      body: { worker: { ...workerBody, balances: [], timesheet: null } },
    });
    await waitFor(() => noRegion("Timesheet"));
  });

  it("isn't for a Nudge, which refreshes the Copies alone", async () => {
    says({ worker: workerBody, manager: managerBody(acme) });
    const { router } = await renderHome(everyHat);
    await db.updateTable("payRunCopies").set({ status: "completed" }).execute();
    nudges.revalidatingForNudge.mockReturnValue(true);

    await act(() => router.revalidate());

    expect(region("Active Pay runs")).toHaveTextContent(
      "No active Pay runs yet",
    );
    expect(time.asked).toHaveLength(1);
    expect(region("Leave to decide")).toHaveTextContent("Kenji Watanabe");
    expect(region("Balances")).toHaveTextContent("15 days left");
  });

  it("still is when a Nudge cuts short a load that asked", async () => {
    says({ worker: workerBody });
    const { router } = await renderHome(sanne);

    // Holds the page's own loader, so the load isn't over once it has asked.
    const apps = deferred<Record<string, never>>();
    vi.spyOn(auth.maintenance, "apps").mockReturnValue(apps.promise);
    act(() => void router.revalidate());
    await waitFor(() => expect(time.asked).toHaveLength(2));

    nudges.revalidatingForNudge.mockReturnValue(true);
    await act(async () => {
      const nudged = router.revalidate();
      apps.resolve({});
      await nudged;
    });
    expect(time.asked).toHaveLength(3);

    await act(() => router.revalidate());
    expect(time.asked).toHaveLength(3);
  });

  it.each([
    ["chosen", `?account=${acme}`, acme],
    ["one of them all", "", undefined],
  ])(
    "shows nothing of an Account that was %s under another's name once a Nudge takes it away, and asks for the other",
    async (_, search, asked) => {
      says({ worker: workerBody, manager: managerBody(acme) });
      const { router } = await renderHome(everyHat, { search });
      expect(region("Leave to decide")).toHaveTextContent("Kenji Watanabe");
      await db
        .updateTable("accountCopies")
        .set({ archived: true })
        .where("id", "=", acme)
        .execute();
      const next = deferred<Reply>();
      time.reply = () => next.promise;

      await nudge(router);

      const accounts = await screen.findByRole("region", {
        name: "Brightside Homes",
      });
      for (const name of ["Kenji Watanabe", "Lotte Peeters"]) {
        expect(within(accounts).queryByText(name)).not.toBeInTheDocument();
      }
      expect(strip()).not.toHaveTextContent("your Workers");
      expect(region("Balances")).toHaveTextContent("Annual leave");
      await waitFor(() =>
        expect(time.asked.map(({ account }) => account)).toEqual([
          asked,
          brightside,
        ]),
      );

      next.resolve({
        body: { worker: workerBody, manager: managerBody(brightside) },
      });
      await within(accounts).findByText("Kenji Watanabe");
      expect(time.asked).toHaveLength(2);
    },
  );

  it("shows nothing of the first Account when the Nudge comes before its answer does", async () => {
    const first = deferred<Reply>();
    time.reply = () => first.promise;
    const { router } = await renderSectionsHome(db, ownerOf(acme, brightside), {
      search: `?account=${acme}`,
    });
    await db
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", acme)
      .execute();
    await nudge(router);
    time.reply = () => ({ body: { manager: quietBody } });

    await act(async () =>
      first.resolve({ body: { manager: managerBody(acme) } }),
    );

    expect(
      await screen.findByText("No one is off over the next 14 days."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Kenji Watanabe")).not.toBeInTheDocument();
    expect(time.asked.map(({ account }) => account)).toEqual([
      acme,
      brightside,
    ]);
  });

  it.each([
    ["account", "Accounts", "Leave to decide"],
    ["worker", "My work", "Balances"],
  ] as const)(
    "is once the %s lists FGA didn't answer for come back with a Nudge",
    async (type, name, panel) => {
      says({ worker: workerBody, manager: managerBody(acme) });
      const { fga, router } = await renderHome(everyHat, { silent: [type] });
      expect(
        within(region(name)).queryByRole("region", { name: panel }),
      ).not.toBeInTheDocument();
      fga.silent.clear();

      await nudge(router);

      expect(
        await screen.findByRole("region", { name: panel }),
      ).toBeInTheDocument();
      await waitFor(() => expect(time.asked).toHaveLength(2));
    },
  );

  it("isn't when a Nudge finds FGA silent, nor once it answers the same again", async () => {
    says({ manager: managerBody(acme) });
    const { fga, router } = await renderHome(ownerOf(acme, brightside));
    fga.silent.add("account");
    const owner = await testDb<DB>({ owner: true });
    await owner.deleteFrom("listCache").execute();

    await nudge(router);
    noRegion("Leave to decide");
    fga.silent.clear();
    await nudge(router);

    expect(region("Leave to decide")).toHaveTextContent("Kenji Watanabe");
    expect(time.asked).toHaveLength(1);
  });
});
