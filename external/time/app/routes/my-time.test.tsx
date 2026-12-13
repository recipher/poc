import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const policies = createPoliciesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const timeOff = createTimeOffData(
  db,
  {
    id: "auth0|sanne",
    name: "Sanne Visser",
    email: "sannevisser@recipher.co.uk",
  },
  memoryPublisher(),
);

const acme = seededAccount("Acme Construction");
const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");
const kenji = worker("Kenji Watanabe");
const tendaiUser = {
  id: "auth0|tendai",
  name: "Tendai Moyo",
  email: "tendai@example.com",
};

/** The User who owns `worker`'s Worker, and no other. */
const ownerOf = (worker: { id: string; email: string }) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
});

/** The months the page shows, by their headings. */
const months = async () => {
  await screen.findByRole("heading", { name: "My time", level: 1 });
  return screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent);
};

const calendarYear = (year: number) =>
  [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ].map((month) => `${month} ${year}`);

let annual: { id: string };

beforeAll(async () => {
  // Annual leave needs approval and can't be backdated; Sickness needs
  // none and is backdated without limit.
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, family, settings] of [
    [
      "Annual leave",
      "leave",
      { approval: true, backdating: "none", allowance: 25 },
    ],
    [
      "Sickness",
      "absence",
      { approval: false, backdating: "unlimited", allowance: null },
    ],
  ] as const) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings);
    if (name === "Annual leave") annual = added.value;
  }
  // Japan's Leave year starts on 1 April; Acme closes for Christmas Eve.
  const japan = await policies.addPolicy("JP", null);
  if (!japan.ok) throw new Error("Japan's Policy wasn't added");
  await policies.setLeaveYear(japan.value.id, { day: 1, month: 4 });
  await owner
    .updateTable("accountCopies")
    .set({
      closures: JSON.stringify([
        { date: "2026-12-24", name: "Christmas shutdown" },
      ]),
    })
    .where("id", "=", acme)
    .execute();
});

describe("/my-time", () => {
  it("shows the Leave year today falls in", async () => {
    renderAt("/my-time", data, { ...ownerOf(sanne), today: "2026-06-15" });

    expect(await months()).toEqual(calendarYear(2026));
    expect(
      screen.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
    ).toBeVisible();
  });

  it("follows the Leave year the Worker's Effective Policy starts", async () => {
    renderAt("/my-time", data, { ...ownerOf(kenji), today: "2026-02-01" });

    expect(await months()).toEqual([
      ...calendarYear(2025).slice(3),
      ...calendarYear(2026).slice(0, 3),
    ]);
    expect(
      screen.getByText("Leave year 1 Apr 2025 – 31 Mar 2026"),
    ).toBeVisible();
  });

  it("goes to / for a User who owns no Worker", async () => {
    renderAt("/my-time/2026", data, {
      email: "tom@example.com",
      grants: {},
      policies,
    });

    await waitFor(() => expect(location()).toBe("/"));
  });
});

describe("/my-time/:year", () => {
  it("shows the Leave year starting in :year, whatever today is", async () => {
    renderAt("/my-time/2028", data, { ...ownerOf(sanne), today: "2026-06-15" });

    expect(await months()).toEqual(calendarYear(2028));
  });

  it("switches to the Leave year before or after", async () => {
    renderAt("/my-time/2028", data, ownerOf(sanne));

    const years = await screen.findByRole("navigation", {
      name: "Leave years",
    });
    expect(
      within(years).getByRole("link", { name: "Previous Leave year" }),
    ).toHaveAttribute("href", "/my-time/2027");
    expect(
      within(years).getByRole("link", { name: "Next Leave year" }),
    ).toHaveAttribute("href", "/my-time/2029");
  });

  it.each(["26", "next", "2026x"])("is Not found for %s", async (year) => {
    renderAt(`/my-time/${year}`, data, ownerOf(sanne));

    expect(
      await screen.findByRole("heading", { name: /not found/i }),
    ).toBeVisible();
  });
});

describe("the calendar", () => {
  it("marks the Worker's days, their Account's Closures and today", async () => {
    renderAt("/my-time/2026", data, { ...ownerOf(sanne), today: "2026-12-23" });
    await months();

    for (const label of [
      "Wednesday 23 December 2026: Working day, today",
      "Thursday 24 December 2026: Christmas shutdown (Closure)",
      "Friday 25 December 2026: Christmas Day (Holiday)",
      "Saturday 26 December 2026: Weekend",
      "Monday 28 December 2026: Working day",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(
      screen.getByLabelText(/^Wednesday 23 December 2026/),
    ).toHaveAttribute("aria-current", "date");
  });

  it("shows a year with no Country-year held from the Working week and Closures", async () => {
    renderAt("/my-time/2030", data, ownerOf(sanne));
    await months();

    expect(
      screen.getByLabelText("Wednesday 25 December 2030: Working day"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Saturday 28 December 2030: Weekend"),
    ).toBeInTheDocument();
  });

  it("has a key", async () => {
    renderAt("/my-time", data, ownerOf(sanne));

    const key = await screen.findByRole("region", { name: "Key" });
    for (const mark of ["Weekend", "Holiday", "Closure", "Today"]) {
      expect(within(key).getByText(mark)).toBeVisible();
    }
  });
});

/** The day on the calendar whose label starts with `day`. */
const dayButton = (day: string) =>
  screen.getByRole("button", { name: new RegExp(`^${day}:`) });

/** The Time off form, once it shows. */
const form = async () =>
  within(await screen.findByRole("form", { name: "Time off" }));

/** Clicks a first and a last day on the calendar. */
async function pick(first: string, last: string) {
  await months();
  fireEvent.click(dayButton(first));
  fireEvent.click(dayButton(last));
  return form();
}

describe("asking for time off", () => {
  it("counts the days clicked, says it goes to an Approver, and requests Leave", async () => {
    renderAt("/my-time/2026", data, ownerOf(sanne));

    const asking = await pick(
      "Monday 7 September 2026",
      "Sunday 13 September 2026",
    );
    expect(asking.getByLabelText("Type")).toHaveDisplayValue("Annual leave");
    const counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent("Counts 5 days");
    expect(counts).toHaveTextContent("Not counted: 2 weekend days");
    expect(counts).toHaveTextContent(
      "Goes to an Approver to approve or decline.",
    );
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));

    expect(
      await screen.findByRole("button", {
        name: "Monday 7 September 2026: Working day, Annual leave (Requested)",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("form", { name: "Time off" }),
    ).not.toBeInTheDocument();
  });

  it("names the Holidays and Closures it passes over", async () => {
    renderAt("/my-time/2026", data, ownerOf(sanne));

    const asking = await pick(
      "Wednesday 23 December 2026",
      "Thursday 24 December 2026",
    );

    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Not counted: Christmas shutdown (Closure)");
  });

  it("offers Half days: one day's morning or afternoon, a range's afternoon start and midday end", async () => {
    renderAt("/my-time/2026", data, ownerOf(sanne));

    let asking = await pick(
      "Monday 14 September 2026",
      "Wednesday 16 September 2026",
    );
    fireEvent.click(asking.getByLabelText("From the afternoon"));
    fireEvent.click(asking.getByLabelText("To midday"));
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 2 days");

    fireEvent.click(asking.getByRole("button", { name: "Clear" }));
    asking = await pick("Monday 21 September 2026", "Monday 21 September 2026");
    fireEvent.click(asking.getByLabelText("Afternoon"));
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 0.5 days");
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));

    expect(
      await screen.findByRole("button", {
        name: "Monday 21 September 2026: Working day, Annual leave (Requested) in the afternoon",
      }),
    ).toBeInTheDocument();
  });

  it("defaults days gone to an Absence Type, recorded straight away", async () => {
    renderAt("/my-time/2026", data, { ...ownerOf(sanne), today: "2026-06-15" });

    const asking = await pick(
      "Wednesday 10 June 2026",
      "Thursday 11 June 2026",
    );

    expect(asking.getByLabelText("Type")).toHaveDisplayValue("Sickness");
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Recorded straight away: nobody needs to approve it.");
    fireEvent.click(asking.getByRole("button", { name: "Report absence" }));

    expect(
      await screen.findByRole("button", {
        name: "Wednesday 10 June 2026: Working day, Sickness (Recorded)",
      }),
    ).toBeInTheDocument();
  });

  it("opens the same form from the button, with date pickers", async () => {
    renderAt("/my-time/2026", data, ownerOf(sanne));
    await months();

    fireEvent.click(screen.getByRole("button", { name: "Request time off" }));

    const asking = await form();
    expect(asking.getByLabelText("First day")).toBeInTheDocument();
    expect(asking.getByLabelText("Last day")).toBeInTheDocument();
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Click a first and a last day on the calendar");
  });
});

describe("refusing time off", () => {
  it("says why Leave can't start before today", async () => {
    renderAt("/my-time/2026", data, { ...ownerOf(sanne), today: "2026-06-15" });

    const asking = await pick("Monday 1 June 2026", "Monday 1 June 2026");
    fireEvent.change(asking.getByLabelText("Type"), {
      target: { value: annual.id },
    });
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));

    expect(
      await asking.findByText("Annual leave can’t start before 15 Jun 2026"),
    ).toBeVisible();
  });

  it("says what other Time off it overlaps, naming it", async () => {
    renderAt("/my-time/2026", data, ownerOf(sanne));

    let asking = await pick("Monday 5 October 2026", "Tuesday 6 October 2026");
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));
    await screen.findByRole("button", {
      name: "Monday 5 October 2026: Working day, Annual leave (Requested)",
    });
    asking = await pick("Tuesday 6 October 2026", "Wednesday 7 October 2026");
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));

    expect(await asking.findByRole("alert")).toHaveTextContent(
      "It overlaps your Annual leave, 5 Oct 2026 – 6 Oct 2026 (Requested): change or cancel that first",
    );
  });

  it("says when it has no Working days", async () => {
    renderAt("/my-time/2026", data, ownerOf(sanne));

    const asking = await pick(
      "Saturday 10 October 2026",
      "Sunday 11 October 2026",
    );
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 0 days: it has no Working days");
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));

    expect(await asking.findByRole("alert")).toHaveTextContent(
      "It has no Working days",
    );
  });
});

describe("Time off on the calendar", () => {
  it("shows Standing Time off in the key's Types, with Requested's mark", async () => {
    renderAt("/my-time", data, ownerOf(sanne));

    const key = await screen.findByRole("region", { name: "Key" });
    expect(within(key).getByText("Annual leave")).toBeVisible();
    expect(within(key).getByText("Sickness")).toBeVisible();
    expect(
      within(key).getByText("Requested: waiting for a decision"),
    ).toBeVisible();
  });
});

describe("Balances", () => {
  const tendai = worker("Tendai Moyo");

  /** The Balances strip, once it shows. */
  const strip = async () =>
    within(await screen.findByRole("region", { name: "Balances" }));

  it("shows one per Type that counts, with its Leave year, days left and what's taken, booked and awaiting a decision", async () => {
    // Taken: 1–2 June, Recorded; booked: 15 June (today); awaiting: 7–8 July.
    for (const [first, last] of [
      ["2026-06-01", "2026-06-02"],
      ["2026-06-15", "2026-06-15"],
    ] as const) {
      await owner
        .insertInto("timeOff")
        .values({
          id: `01KH0000000000000000000B${first.slice(-1)}${last.slice(-1)}`,
          workerId: tendai.id,
          typeId: annual.id,
          state: "recorded",
          firstDay: first,
          lastDay: last,
          createdBy: tendaiUser,
          updatedBy: tendaiUser,
        })
        .execute();
    }
    await owner
      .insertInto("timeOffDays")
      .values(
        [
          ["01KH0000000000000000000B12", "2026-06-01"],
          ["01KH0000000000000000000B12", "2026-06-02"],
          ["01KH0000000000000000000B55", "2026-06-15"],
        ].map(([timeOffId, date]) => ({
          timeOffId: timeOffId!,
          date: date!,
          amount: "1",
        })),
      )
      .execute();
    const asked = await timeOff.addTimeOff(
      {
        workerId: tendai.id,
        typeId: annual.id,
        firstDay: "2026-07-07",
        lastDay: "2026-07-08",
        startsAfternoon: true,
        endsMorning: false,
      },
      "2026-06-15",
    );
    expect(asked.ok).toBe(true);

    renderAt("/my-time/2026", data, {
      ...ownerOf(tendai),
      today: "2026-06-15",
    });

    const balances = await strip();
    const balance = within(balances.getByRole("listitem"));
    expect(balance.getByText("Annual leave")).toBeVisible();
    expect(balance.getByText("1 Jan 2026 – 31 Dec 2026")).toBeVisible();
    expect(balance.getByText("20.5 days left")).toBeVisible();
    expect(balance.getByText("of 25 days")).toBeVisible();
    expect(
      balance.getByText("2 taken · 1 booked · 1.5 awaiting a decision"),
    ).toBeVisible();
    expect(balances.queryByText("Sickness")).not.toBeInTheDocument();
  });

  it("opens to say how the Entitlement is made up", async () => {
    renderAt("/my-time/2026", data, ownerOf(tendai));

    fireEvent.click(
      (await strip()).getByRole("button", { name: /Annual leave/ }),
    );

    expect(
      await screen.findByText(
        "The Policy gives 25 days of Annual leave a Leave year.",
      ),
    ).toBeVisible();
  });

  it("adds the Worker's Adjustments, each with its days, reason, who and when", async () => {
    const lotte = worker("Lotte Peeters");
    const alice = {
      id: "auth0|alice",
      name: "Alice",
      email: "alice@example.com",
    };
    await createEntitlementsData(db, alice, memoryPublisher()).addAdjustment(
      {
        workerId: lotte.id,
        typeId: annual.id,
        days: 3,
        reason: "Carried over from last year",
        leaveYear: "this",
      },
      "2026-06-15",
    );
    renderAt("/my-time/2026", data, ownerOf(lotte));

    const balance = await strip();
    expect(balance.getByText("of 28 days")).toBeVisible();
    fireEvent.click(balance.getByRole("button", { name: /Annual leave/ }));

    expect(
      await screen.findByText(
        /^Alice added 3 days on \d+ \w+ \d{4}: “Carried over from last year”\.$/,
      ),
    ).toBeVisible();
  });

  it("says what a request leaves, and warns when it's more than is left", async () => {
    renderAt("/my-time/2026", data, ownerOf(tendai));

    let asking = await pick("Monday 2 November 2026", "Friday 6 November 2026");
    let counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent("Leaves 15.5 days of Annual leave.");
    expect(counts).not.toHaveTextContent("more Annual leave than is left");

    fireEvent.click(asking.getByRole("button", { name: "Clear" }));
    asking = await pick("Monday 2 November 2026", "Friday 4 December 2026");
    counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent("Leaves Annual leave 4.5 days over.");
    expect(counts).toHaveTextContent(
      "That’s 4.5 days more Annual leave than is left.",
    );
    // Warned, never refused.
    fireEvent.click(asking.getByRole("button", { name: "Request leave" }));
    expect(await (await strip()).findByText("4.5 days over")).toBeVisible();
  });
});

describe("Balances following the Policy", () => {
  const mariana = worker("Mariana Quispe");

  it("show a changed Allowance and Leave year start at once, and none for a withdrawn Type", async () => {
    const bolivia = await policies.addPolicy("BO", null);
    if (!bolivia.ok) throw new Error("Bolivia's Policy wasn't added");
    await policies.setPolicyType(bolivia.value.id, annual.id, {
      approval: true,
      backdating: "none",
      allowance: 30,
    });
    await policies.setLeaveYear(bolivia.value.id, { day: 1, month: 4 });

    renderAt("/my-time/2026", data, ownerOf(mariana));
    const balances = within(
      await screen.findByRole("region", { name: "Balances" }),
    );
    expect(balances.getByText("30 days left")).toBeVisible();
    expect(balances.getByText("1 Apr 2026 – 31 Mar 2027")).toBeVisible();
    cleanup();

    await policies.withdrawPolicyType(bolivia.value.id, annual.id);
    renderAt("/my-time/2026", data, ownerOf(mariana));
    await months();
    expect(
      screen.queryByRole("region", { name: "Balances" }),
    ).not.toBeInTheDocument();
  });
});
