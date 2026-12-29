import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { receive } from "../data/receive.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// Each Balance a card that explains itself, with its Allowance drawn
// across the Leave year. The Default Policy has a 7h 30m Standard day, so a
// Full-time week of 37h 30m over five days, 187h 30m of Annual leave in
// hours and 5 days of Volunteering. Oliver Bennett works the Working week
// until 1 July 2026, then 28h over four days; he has an Adjustment of 4h
// for Long service. Hannah Price has no Working pattern.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const oliver = worker("Oliver Bennett");
const hannah = worker("Hannah Price");
const lotte = worker("Lotte Peeters");
const today = "2026-06-15";

/** `worker`'s own User. */
const ownerOf = (worker: { id: string; email: string }) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
  today,
});

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, counting] of [
    [
      "Annual leave",
      {
        per: "leaveYear",
        unit: "hours",
        allowance: 187 * 60 + 30,
        carryOver: noCarryOver,
      },
    ],
    [
      "Volunteering",
      { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
    ],
    [
      "Long service leave",
      {
        per: "leaveYear",
        allowance: 25,
        steps: {
          countFrom: "reachedIn",
          list: [
            { months: 60, allowance: 30 },
            { months: 72, allowance: 31 },
            { months: 84, allowance: 32 },
          ],
        },
        carryOver: noCarryOver,
      },
    ],
  ] as const) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting,
      },
      setUpDay,
    );
    if (name === "Annual leave") {
      const adjusted = await entitlements.addAdjustment(
        {
          workerId: oliver.id,
          typeId: added.value.id,
          minutes: 4 * 60,
          reason: "Long service",
          leaveYear: "this",
        },
        today,
      );
      if (!adjusted.ok) throw new Error("The Adjustment was refused");
    }
  }
  // Credited with more than four years before she started.
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker changed",
      detail: {
        id: "01KH0000000000000000000E01",
        by: alice,
        worker: {
          id: lotte.id,
          name: lotte.name,
          role: lotte.role,
          location: lotte.location,
          status: lotte.status,
          email: lotte.email,
          country: lotte.country,
          region: null,
          startDate: "2025-09-01",
          serviceDate: "2021-03-01",
          leavingDate: null,
          accountId: lotte.accountId ?? null,
          payGroupId: null,
          archived: false,
          version: 2,
          updatedAt: `${today}T10:00:00.000Z`,
          updatedBy: alice,
        },
      },
    },
    today,
  );
  const set = await policies.setStandardDay(defaultId, 450, today);
  if (!set.ok) throw new Error("The Standard day was refused");
  const pattern = await patterns.addPattern(
    {
      workerId: oliver.id,
      from: "2026-07-01",
      weeks: 1,
      minutes: [480, 480, 480, 240, 0, 0, 0],
    },
    today,
  );
  if (!pattern.ok) throw new Error(`Refused: ${pattern.failure}`);
});

/** The card of the Type `name`, once the Balances show. */
const card = async (name: string) =>
  within(
    within(await screen.findByRole("region", { name: "Balances" }))
      .getByText(name)
      .closest("li")!,
  );

/**
 * The strip's parts on `card`: each one's label, width and height, as the
 * DOM rounds them: 181 and 184 of 365 days are 49.589% and 50.411%.
 */
const partsOf = (card: ReturnType<typeof within>) =>
  within(
    card.getByRole("list", { name: "Your Allowance across the Leave year" }),
  )
    .getAllByRole("listitem")
    .map((part) => ({
      label: part.textContent,
      width: part.style.width,
      height: (part.querySelector("[data-part=share]") as HTMLElement).style
        .height,
    }));

describe("a Balance card", () => {
  it("in hours, says what's left, then draws the Allowance split at each Working pattern's date", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(oliver));

    const annual = await card("Annual leave");
    expect(annual.getByText("in hours")).toBeVisible();
    expect(annual.getByText("167h 34m left")).toBeVisible();
    expect(annual.getByText("of 167h 34m")).toBeVisible();
    expect(
      annual.getByText("0h taken · 0h booked · 0h awaiting a decision"),
    ).toBeVisible();
    expect(partsOf(annual)).toEqual([
      {
        label: "from 1 Jan: 37h 30m/wk",
        width: "49.589%",
        height: "100%",
      },
      {
        label: "from 1 Jul: 28h/wk · 74.7%",
        width: "50.411%",
        height: "74.6667%",
      },
    ]);
    expect(
      annual.getByText(
        "187h 30m full-time, pro-rated to 163h 34m, + 4h Long service",
      ),
    ).toBeVisible();
  });

  it("in days, measures each part by its days a week", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(oliver));

    const volunteering = await card("Volunteering");
    expect(volunteering.getByText("in days")).toBeVisible();
    expect(volunteering.getByText("4.5 days left")).toBeVisible();
    expect(volunteering.getByText("of 4.5 days")).toBeVisible();
    expect(partsOf(volunteering)).toEqual([
      {
        label: "from 1 Jan: 5 days/wk",
        width: "49.589%",
        height: "100%",
      },
      {
        label: "from 1 Jul: 4 days/wk · 80%",
        width: "50.411%",
        height: "80%",
      },
    ]);
    expect(
      volunteering.getByText("5 days full-time, pro-rated to 4.5 days"),
    ).toBeVisible();
  });

  it("draws no strip for a Worker full-time all year, only the line under it", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(hannah));

    for (const [name, line] of [
      ["Annual leave", "187h 30m full-time"],
      ["Volunteering", "5 days full-time"],
    ] as const) {
      const shown = await card(name);
      expect(shown.getByText(line)).toBeVisible();
      expect(
        shown.queryByRole("list", {
          name: "Your Allowance across the Leave year",
        }),
      ).toBeNull();
      expect(
        shown.queryByText("Your Allowance across the Leave year"),
      ).toBeNull();
    }
  });

  it("shows the same on the Worker's page in Team", async () => {
    renderAt(`/team/${oliver.id}/2026`, data, {
      email: "approver@example.com",
      grants: {
        [`worker:${oliver.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as Grants,
      policies,
      timeOff,
      today,
    });

    const annual = await card("Annual leave");
    expect(partsOf(annual).map(({ label }) => label)).toEqual([
      "from 1 Jan: 37h 30m/wk",
      "from 1 Jul: 28h/wk · 74.7%",
    ]);
    expect(
      annual.getByText(
        "187h 30m full-time, pro-rated to 163h 34m, + 4h Long service",
      ),
    ).toBeVisible();
  });

  it("gives the service behind an Allowance by Steps and only the next one, under the strip, and opens to say why", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(oliver));

    const shown = await card("Long service leave");
    const line = shown.getByText(/^31 days at 6 years’ service/);
    // The next is reached on 7 September 2027, it counts for the whole of that year.
    expect(line).toHaveTextContent(
      /^31 days at 6 years’ service · 32 days from 1 Jan 2027$/,
    );
    expect(
      shown
        .getByRole("list", { name: "Your Allowance across the Leave year" })
        .compareDocumentPosition(line),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    fireEvent.click(shown.getByRole("button"));
    expect(
      await screen.findByText(
        "Your Allowance is 31 days because you reach 6 years’ service on 7 Sep 2026, and it counts for the whole of this Leave year.",
      ),
    ).toBeVisible();
    cleanup();

    // The next Leave year's own card has none after its last Step.
    renderAt("/my-time-off/2027", data, ownerOf(oliver));
    expect(
      (await card("Long service leave")).getByText(/’ service/),
    ).toHaveTextContent(/^32 days at 7 years’ service$/);
    cleanup();

    renderAt("/my-time-off/2026", data, ownerOf(oliver));
    expect((await card("Volunteering")).queryByText(/service$/)).toBeNull();
  });

  it("says the same to an Approver on the Worker's page in Team, as theirs", async () => {
    renderAt(`/team/${hannah.id}/2026`, data, {
      email: "approver@example.com",
      grants: {
        [`worker:${hannah.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as Grants,
      policies,
      timeOff,
      today,
    });

    const shown = await card("Long service leave");
    expect(shown.getByText(/’ service/)).toHaveTextContent(
      "30 days at 5 years’ service · 31 days from 1 Jan 2027",
    );
    fireEvent.click(shown.getAllByRole("button")[0]!);
    expect(
      await screen.findByText(
        "Their Allowance is 30 days because they reached 5 years’ service on 1 Jun 2026, and it counts for the whole of this Leave year.",
      ),
    ).toBeVisible();
  });
  it("counts from a Service date, the opened card saying so, and leaves the Leave year alone", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(lotte));

    const shown = await card("Long service leave");
    expect(shown.getByText(/’ service/)).toHaveTextContent(
      "30 days at 5 years’ service · 31 days from 1 Jan 2027",
    );
    expect(shown.getByText("1 Jan 2026 – 31 Dec 2026")).toBeVisible();
    fireEvent.click(shown.getByRole("button"));
    const reason = await screen.findByText(
      "Your Allowance is 30 days because you reached 5 years’ service on 1 Mar 2026, and it counts for the whole of this Leave year.",
    );
    expect(reason.nextElementSibling).toHaveTextContent(
      "Service counts from 1 Mar 2021, before the Start date.",
    );
    cleanup();

    renderAt("/my-time-off/2026", data, ownerOf(oliver));
    fireEvent.click((await card("Long service leave")).getByRole("button"));
    await screen.findByText(/^Your Allowance is 31 days because/);
    expect(screen.queryByText(/^Service counts from/)).toBeNull();
  });
  it("judges a request by the Step a Service date gives", async () => {
    const types = await policies.listTypes();
    const asked = await createTimeOffData(
      db,
      { id: "auth0|lotte", name: lotte.name, email: lotte.email },
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: lotte.id,
        typeId: types.find(({ name }) => name === "Long service leave")!.id,
        firstDay: "2026-06-22",
        lastDay: "2026-06-22",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!asked.ok) throw new Error(`Refused: ${asked.failure}`);
    renderAt(`/team/${lotte.id}/2026`, data, {
      email: "approver@example.com",
      grants: {
        [`worker:${lotte.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as Grants,
      policies,
      timeOff,
      today,
    });

    expect(await screen.findByText(/^Left: /)).toHaveTextContent(
      "Left: 30 days → 29 days",
    );
  });
});

describe("the Time off form, of a Type with Steps", () => {
  /** The form, asking for Long service leave from `first` to `last`. */
  async function asking(
    who: typeof oliver,
    year: number,
    [first, last]: [string, string],
  ) {
    renderAt(`/my-time-off/${year}`, data, ownerOf(who));
    fireEvent.click(await screen.findByLabelText(new RegExp(`^${first}:`)));
    fireEvent.click(screen.getByLabelText(new RegExp(`^${last}:`)));
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    await chooseOption(form, "Type", /^Long service leave/);
    return within(form.getByRole("region", { name: "What it counts" }));
  }

  it("says what the Leave year has throughout before a Step still to come, and nothing once it's reached", async () => {
    const next = await asking(hannah, 2027, [
      "Monday 1 February 2027",
      "Tuesday 2 February 2027",
    ]);
    expect(
      next.getByText(
        "That Leave year has 31 days throughout, for the 6 years’ service reached on 1 Jun 2027.",
      ),
    ).toBeVisible();
    cleanup();

    const reached = await asking(hannah, 2026, [
      "Monday 6 July 2026",
      "Tuesday 7 July 2026",
    ]);
    expect(
      reached.getByText(
        "Leaves 28 days of Long service leave in the Leave year to 31 Dec 2026.",
      ),
    ).toBeVisible();
    expect(reached.queryByText(/throughout/)).toBeNull();
  });

  it("says it's before pro-rating where the Leave year has only a part of it", async () => {
    const pattern = await asking(oliver, 2026, [
      "Monday 6 July 2026",
      "Tuesday 7 July 2026",
    ]);

    expect(
      pattern.getByText(
        "That Leave year has 31 days throughout, before pro-rating, for the 6 years’ service reached on 7 Sep 2026.",
      ),
    ).toBeVisible();
  });
});

describe("a first part year that gives nothing", () => {
  const kenji = worker("Kenji Watanabe");

  beforeAll(async () => {
    // Japan's scheme: 10 days from 6 months after 1 October 2026.
    const added = await policies.addType({
      name: "First leave",
      family: "leave",
    });
    const japan = await policies.addPolicy({
      country: "JP",
      region: null,
      accountId: null,
    });
    if (!added.ok || !japan.ok) throw new Error("Japan was refused");
    await policies.setLeaveYear(japan.value.id, {
      from: "startDate",
      months: 6,
    });
    const set = await policies.setPolicyType(
      japan.value.id,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 10,
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 18, allowance: 11 }],
          },
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    if (!set.ok) throw new Error("First leave was refused");
    const owner = await testDb<DB>({ owner: true });
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-10-01", leavingDate: null })
      .where("id", "=", kenji.id)
      .execute();
  });

  it("says None yet and what's to come, not what's earned so far, over the whole Leave year, its days before the Start date struck out", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(kenji),
      today: "2026-11-02",
    });

    const first = await card("First leave");
    expect(first.getByText("None yet")).toBeVisible();
    expect(first.getByText("10 days from 1 Apr 2027")).toBeVisible();
    expect(first.queryByText(/0 days left|of 0 days|Earned so far/)).toBeNull();
    expect(first.getByText("1 Apr 2026 – 31 Mar 2027")).toBeVisible();

    const day = (label: RegExp) =>
      screen.getAllByRole("button", { name: label })[0]!;
    expect(screen.getByRole("heading", { name: "April 2026" })).toBeVisible();
    const before = day(/^Wednesday,? 30 September.*before the Start date/);
    expect(before).toBeDisabled();
    expect(before.closest("li")).toHaveClass("line-through");
    const start = day(/^Thursday,? 1 October(?!.*before the Start date)/);
    expect(start.closest("li")).not.toHaveClass("line-through");
  });

  it("says the same to an Approver, and has them all on the day the next begins", async () => {
    const as = { email: alice.email, policies, timeOff };
    renderAt(`/team/${kenji.id}/time-off`, data, {
      ...as,
      today: "2027-03-31",
    });
    expect((await card("First leave")).getByText("None yet")).toBeVisible();
    cleanup();

    renderAt(`/team/${kenji.id}/time-off`, data, {
      ...as,
      today: "2027-04-01",
    });
    const next = await card("First leave");
    expect(next.getByText("10 days left")).toBeVisible();
    expect(next.queryByText("None yet")).toBeNull();
  });
});
