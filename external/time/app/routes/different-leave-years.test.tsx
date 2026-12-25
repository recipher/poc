import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import {
  doesNotCount,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies";
import { type LeaveYear } from "../lib/leave-year-setting";
import { renderAt as renderPage } from "../test/render";

// Workers in different Leave years (ADR 0104), as Team's rows and the Time
// off form show them on Monday 15 June 2026: Vietnam's go by the Start date,
// with a Step (ADR 0105), Japan's from 6 months after it with a Waiting
// period as long, and Fiji's from 1 January, counting nothing per Leave year.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

let made = 0;
/** A Worker of the test's own, on no Account. */
async function hired(country: Country, startDate: string) {
  made += 1;
  const worker = {
    id: `01KH00000000000000000DY${String(made).padStart(3, "0")}`,
    name: `Worker ${String(made).padStart(3, "0")}`,
    role: "Engineer",
    status: "Active",
    location: "Capital",
    email: `different-${made}@example.com`,
    country,
    region: null,
    startDate,
    leavingDate: null,
    serviceDate: null,
    accountId: null,
    payGroupId: null,
    archived: false,
    version: 1,
  };
  await owner.insertInto("workerCopies").values(worker).execute();
  return worker;
}
type Hired = Awaited<ReturnType<typeof hired>>;

const settings = (counting: Partial<PerLeaveYear>): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: noCarryOver,
    ...counting,
  },
});

const types: Record<string, string> = {};
/** A Country's Policy, with its Leave year and its Types' settings by name. */
async function policyIn(
  country: Country,
  leaveYear: LeaveYear,
  set: Record<string, TypeSettings>,
) {
  const added = await policies.addPolicy(country, null);
  if (!added.ok) throw new Error(`${country}'s Policy was refused`);
  await policies.setLeaveYear(added.value.id, leaveYear);
  for (const [name, settings] of Object.entries(set)) {
    const saved = await policies.setPolicyType(
      added.value.id,
      types[name]!,
      settings,
    );
    if (!saved.ok) throw new Error(`${country}'s ${name} was refused`);
  }
}

/** Adds `worker`'s Annual leave, asked for on its first day. */
async function booked(worker: Hired, firstDay: string, lastDay: string) {
  const added = await timeOff.addTimeOff(
    {
      workerId: worker.id,
      typeId: types["Annual leave"]!,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    firstDay,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** Vietnam's, 2 years in, and Japan's, in the first part year. */
let linh: Hired;
let kenji: Hired;

beforeAll(async () => {
  for (const name of ["Study leave", "Annual leave", "Wellbeing leave"]) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    types[name] = added.value.id;
  }
  await policyIn(
    "VN",
    { from: "startDate", months: 0 },
    {
      // Counts for nothing, so has no card, and the line passes over it.
      "Study leave": { ...settings({}), counting: doesNotCount },
      "Annual leave": settings({
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 36, allowance: 30 }],
        },
      }),
      "Wellbeing leave": settings({ allowance: 3 }),
    },
  );
  await policyIn(
    "JP",
    { from: "startDate", months: 6 },
    {
      "Annual leave": settings({
        allowance: 10,
        waitingPeriod: {
          length: 6,
          unit: "months",
          variant: "nothingUntilEnd",
        },
      }),
    },
  );
  await policyIn(
    "FJ",
    { day: 1, month: 1 },
    { "Annual leave": { ...settings({}), counting: doesNotCount } },
  );
  linh = await hired("VN", "2024-01-15");
  kenji = await hired("JP", "2026-05-01");
});

/** An Approver of `workers`, and of nobody else. */
const approverOf = (...workers: { id: string }[]) => ({
  policies,
  timeOff,
  email: "approver@example.com",
  grants: Object.fromEntries(
    workers.map(({ id }) => [
      `worker:${id}`,
      ["can_view", "account_approver", "can_manage_time", "can_decide_time"],
    ]),
  ) as Grants,
});
/** The User who owns `worker`'s Worker, and no other. */
const ownerOf = (worker: Hired) => ({
  policies,
  timeOff,
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
});

const renderAt = (
  url: string,
  options: Parameters<typeof renderPage>[2],
): void => void renderPage(url, data, options);

/** What the form at `url` says of `first` to `last`, picked on the calendar. */
async function saying(
  url: string,
  options: Parameters<typeof renderPage>[2],
  [first, last]: [string, string],
) {
  renderAt(url, options);
  await screen.findByRole("region", { name: "Balances" });
  fireEvent.click(screen.getByLabelText(new RegExp(`^${first}:`)));
  fireEvent.click(screen.getByLabelText(new RegExp(`^${last}:`)));
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  return {
    form,
    counts: form.getByRole("region", { name: "What it counts" }),
  };
}

/** The rows of the form's table, each cell's text. */
const rowsOf = (counts: HTMLElement) =>
  within(within(counts).getByRole("table"))
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent));

describe("Team's rows", () => {
  /** The listed `worker`'s row. */
  const row = async (worker: Hired) =>
    within(await screen.findByRole("region", { name: "Team" })).findByRole(
      "link",
      { name: new RegExp(worker.name) },
    );

  it("say what each Worker has left of the first Type on their cards, and when their own Leave year ends", async () => {
    const thu = await hired("VN", "2025-07-15");
    await booked(thu, "2026-06-15", "2026-07-10");
    renderAt("/team", approverOf(linh, thu));

    expect(await row(linh)).toHaveTextContent(
      "Annual leave: 25 days left to 14 Jan 2027",
    );
    expect(await row(thu)).toHaveTextContent(
      "Annual leave: 5 days left to 14 Jul 2026",
    );
    expect(screen.queryByText(/Wellbeing leave|Study leave/)).toBeNull();
  });

  it("say how far over, and what's to come to one with none yet", async () => {
    const over = await hired("VN", "2025-07-15");
    await booked(over, "2026-06-01", "2026-07-07");
    renderAt("/team", approverOf(over, kenji));

    expect(await row(over)).toHaveTextContent(
      "Annual leave: 2 days over to 14 Jul 2026",
    );
    expect(await row(kenji)).toHaveTextContent(
      "Annual leave: None yet, 10 days from 1 Nov 2026",
    );
  });

  it("say what the card does, an Adjustment and pro-rating included", async () => {
    await policyIn(
      "PG",
      { day: 1, month: 1 },
      { "Annual leave": settings({ accrual: "monthly" }) },
    );
    const joined = await hired("PG", "2026-04-13");
    const adjusted = await createEntitlementsData(
      db,
      alice,
      memoryPublisher(),
    ).addAdjustment(
      {
        workerId: joined.id,
        typeId: types["Annual leave"]!,
        days: 2,
        reason: "Agreed",
        leaveYear: "this",
      },
      "2026-06-15",
    );
    expect(adjusted.ok).toBe(true);
    renderAt(`/team/${joined.id}`, approverOf(joined));

    // 263 of 365 days of 25 is 18.5, and 2 more.
    const cards = await screen.findByRole("region", { name: "Balances" });
    expect(cards).toHaveTextContent("20.5 days left");
    expect(await row(joined)).toHaveTextContent(
      "Annual leave: 20.5 days left to 31 Dec 2026",
    );
  });

  it("have no line for a Worker with no Type counted per Leave year", async () => {
    const mere = await hired("FJ", "2020-01-06");
    renderAt("/team", approverOf(mere));

    expect(await row(mere)).not.toHaveTextContent(/left|Annual leave/);
  });
});

describe("A Policy's list of its Workers", () => {
  it("says what's to come and when to one with none yet, as their card does", async () => {
    renderAt("/policies/JP", {
      policies,
      timeOff,
      email: alice.email,
      entitlements: createEntitlementsData(db, alice, memoryPublisher()),
    });
    expect(
      await screen.findByRole("list", { name: "Workers under this Policy" }),
    ).toHaveTextContent(
      `${kenji.name}Unallocated · Japan · Leave year 1 Nov 2025 – 31 Oct 2026Annual leave None yet (10 days from 1 Nov 2026)`,
    );
  });
});

describe("The Time off form", () => {
  it("gives a request across Leave years a row for each, a Step still to come under what it has, in place of the sentences", async () => {
    // Pick in the page's own Leave year, then put the last day past it.
    const { form, counts } = await saying("/my-time-off/2026", ownerOf(linh), [
      "Monday 11 January 2027",
      "Monday 11 January 2027",
    ]);
    expect(counts).toHaveTextContent(
      "Leaves 24 days of Annual leave in the Leave year to 14 Jan 2027.",
    );
    expect(within(counts).queryByRole("table")).toBeNull();

    await pickDate(form.getByLabelText("Last day"), "2027-01-20");
    expect(rowsOf(counts)).toEqual([
      ["Leave year", "Has", "This takes", "Leaves"],
      ["15 Jan 2026 – 14 Jan 2027", "25 days", "4 days", "21 days"],
      // 3 years on the Leave year's own first day.
      [
        "15 Jan 2027 – 14 Jan 2028",
        "30 days3 years on 15 Jan 2027",
        "4 days",
        "26 days",
      ],
    ]);
    expect(counts).not.toHaveTextContent(/Leaves 21 days|throughout/);
  });

  it("says when a first part year's days are to come, still warning and refusing nothing", async () => {
    const { form, counts } = await saying("/my-time-off/2025", ownerOf(kenji), [
      "Monday 5 October 2026",
      "Tuesday 6 October 2026",
    ]);

    expect(
      within(counts).getByText(
        "No Annual leave until 1 Nov 2026, when 10 days are yours.",
      ),
    ).toBeVisible();
    expect(
      within(counts).getByText("That’s 2 days more Annual leave than is left."),
    ).toHaveClass("text-amber-700");
    expect(form.getByRole("button", { name: "Request leave" })).toBeEnabled();

    // On into the Leave year whose days they are.
    await pickDate(form.getByLabelText("First day"), "2026-10-30");
    await pickDate(form.getByLabelText("Last day"), "2026-11-02");
    expect(rowsOf(counts).slice(1)).toEqual([
      ["1 Nov 2025 – 31 Oct 2026", "None yet", "1 day", "1 day over"],
      ["1 Nov 2026 – 31 Oct 2027", "10 days", "1 day", "9 days"],
    ]);
    expect(counts).toHaveTextContent(
      "No Annual leave until 1 Nov 2026, when 10 days are yours.",
    );
    expect(
      within(counts).getByText(
        "That’s 1 day more Annual leave than is left in the Leave year to 31 Oct 2026.",
      ),
    ).toHaveClass("text-amber-700");
    expect(form.getByRole("button", { name: "Request leave" })).toBeEnabled();
  });

  it("says they're theirs to an Approver recording it", async () => {
    const { counts } = await saying(
      `/team/${kenji.id}/2025`,
      approverOf(kenji),
      ["Monday 5 October 2026", "Tuesday 6 October 2026"],
    );

    expect(counts).toHaveTextContent(
      "No Annual leave until 1 Nov 2026, when 10 days are theirs.",
    );
  });
});
