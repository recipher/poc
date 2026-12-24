import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { sql } from "kysely";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import type { RollingSetting, TypeSettings } from "../lib/policies";
import { renderAt } from "../test/render";

// A Type counted per Rolling period on My time off and in Team (ADR 0103):
// Carer's leave, 5 days in any 12 months, in the Default Policy. Worked
// out when read, so every case changes one thing and reads the card again.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const approver = createTimeOffData(db, alice, memoryPublisher());
const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
const own = createTimeOffData(
  db,
  { id: "auth0|oliver", name: oliver.name, email: oliver.email },
  memoryPublisher(),
);
const today = "2027-06-14";

const settings = (setting: Partial<RollingSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: true,
    ...setting,
  },
});

let carers: string;
const setTo = async (policyId: string, to: TypeSettings) => {
  const set = await policies.setPolicyType(policyId, carers, to);
  if (!set.ok) throw new Error(JSON.stringify(set));
};

beforeAll(async () => {
  const added = await policies.addType({
    name: "Carer’s leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Carer’s leave was refused");
  carers = added.value.id;
});

beforeEach(async () => {
  await sql`truncate time_off cascade`.execute(owner);
  await setTo((await policies.defaultPolicy()).id, settings());
});

/** Oliver's Carer's leave from `firstDay` to `lastDay`, Approved unless `asked`. */
async function leave(firstDay: string, lastDay = firstDay, asked = false) {
  const added = await own.addTimeOff(
    {
      workerId: oliver.id,
      typeId: carers,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!added.ok) throw new Error(JSON.stringify(added));
  if (!asked) {
    const decided = await approver.decideTimeOff(
      { id: added.value.id, workerId: oliver.id, decision: "approved" },
      today,
    );
    if (!decided.ok) throw new Error(JSON.stringify(decided));
  }
  return added.value.id;
}

const asOliver = {
  email: oliver.email,
  grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff: own,
  today,
};
const asApprover = {
  email: alice.email,
  grants: {
    [`worker:${oliver.id}`]: [
      "can_view",
      "account_approver",
      "can_manage_time",
      "can_decide_time",
    ],
  } as Grants,
  policies,
  timeOff: approver,
  today,
};

/** The Type's card on the page last opened. */
async function cardAt(url: string, as: typeof asOliver = asOliver) {
  document.body.innerHTML = "";
  renderAt(url, data, as);
  return within(
    await screen.findByRole("region", { name: "Balances" }),
  ).getByRole("listitem", { name: "Carer’s leave" });
}

/** Each change the card lists, folded ones too. */
const changesOn = (card: HTMLElement) =>
  within(card)
    .queryAllByRole("row", { hidden: true })
    .map((row) =>
      [...row.children].map(({ textContent }) => textContent).join(" | "),
    );

describe("a Rolling period's card", () => {
  it("reads for today whichever Leave year is on screen, then the first three dates that changes, the rest folded, in Team too", async () => {
    for (const day of ["2026-07-06", "2026-09-07", "2026-11-02"]) {
      await leave(day);
    }
    // To come, and still to be decided.
    await leave("2027-07-05", "2027-07-05", true);

    for (const [url, as] of [
      ["/my-time-off/2027", asOliver],
      ["/my-time-off/2026", asOliver],
      ["/my-time-off/2028", asOliver],
      [`/team/${oliver.id}/time-off/2026`, asApprover],
    ] as const) {
      const card = await cardAt(url, as);
      expect(card).toHaveTextContent("1 day left of 5 days");
      expect(card).toHaveTextContent("Today, in any 12 months");
      expect(card).toHaveTextContent(
        "3 days taken · 0 days booked · 1 day awaiting a decision",
      );
      expect(within(card).getByText("When that changes")).toBeVisible();
      expect(changesOn(card)).toEqual([
        "6 Jul 2027 | 2 days left | 1 day back",
        "7 Sep 2027 | 3 days left | 1 day back",
        "2 Nov 2027 | 4 days left | 1 day back",
        "5 Jul 2028 | 5 days left | 1 day back",
      ]);
      expect(within(card).getByText("and 1 more")).toBeVisible();
      expect(card).not.toHaveTextContent(/rolling/i);
    }
  });

  it("counts days over as used, and says how far", async () => {
    await leave("2027-05-10", "2027-05-17");

    const card = await cardAt("/my-time-off/2027");

    expect(card).toHaveTextContent("1 day over");
    expect(card).not.toHaveTextContent("of 5 days");
    expect(changesOn(card)[0]).toBe("10 May 2028 | 0 days left | 1 day back");
  });

  it("has nothing to say of changes with nothing taken", async () => {
    const card = await cardAt("/my-time-off/2027");

    expect(card).toHaveTextContent("5 days left of 5 days");
    expect(card).not.toHaveTextContent("When that changes");
  });

  it("is reworked at once by Time off added late or Cancelled, a Policy edit and a move", async () => {
    const left = async () =>
      within(await cardAt("/my-time-off/2027")).getByText(/ (left|over)$/, {
        selector: "strong",
      }).textContent;
    const booked = await leave("2027-08-02", "2027-08-03");
    expect(await left()).toBe("3 days left");

    await leave("2026-07-13");
    // Gone from reach of the booked days, but not of today.
    expect(await left()).toBe("3 days left");
    await leave("2027-01-11");
    expect(await left()).toBe("2 days left");

    const cancelled = await own.cancelTimeOff(
      { id: booked, workerId: oliver.id },
      today,
    );
    expect(cancelled.ok).toBe(true);
    expect(await left()).toBe("3 days left");

    const { id } = await policies.defaultPolicy();
    await setTo(id, settings({ allowance: 10 }));
    expect(await left()).toBe("8 days left");
    await setTo(id, settings({ length: { count: 6, unit: "months" } }));
    expect(await left()).toBe("4 days left");

    // To a Country whose own Policy gives another amount.
    const tonga = await policies.addPolicy("TO", null);
    if (!tonga.ok) throw new Error("Tonga was refused");
    await setTo(tonga.value.id, settings({ allowance: 20 }));
    const move = (country: "TO" | "GB") =>
      db
        .updateTable("workerCopies")
        .set({ country })
        .where("id", "=", oliver.id)
        .execute();
    await move("TO");
    expect(await left()).toBe("18 days left");
    await move("GB");
  });

  it("counts no leave for an Arrival, and an Open Absence to today", async () => {
    const { id } = await policies.defaultPolicy();
    await setTo(id, {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "days",
        allowance: 10,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      },
    });
    const forArrival = await own.addTimeOff(
      {
        workerId: oliver.id,
        typeId: carers,
        firstDay: "2027-06-01",
        lastDay: "2027-06-02",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2027-05-20" },
      },
      today,
    );
    expect(forArrival.ok).toBe(true);
    await setTo(id, settings());
    const sickness = await policies.addType({
      name: "Self-certified sickness",
      family: "absence",
    });
    if (!sickness.ok) throw new Error("The Type was refused");
    await policies.setPolicyType(id, sickness.value.id, {
      ...settings(),
      approval: false,
    });
    const open = await own.addOpenAbsence(
      {
        workerId: oliver.id,
        typeId: sickness.value.id,
        // Thursday, so three Working days to Monday, today.
        firstDay: "2027-06-10",
        startsAfternoon: false,
      },
      today,
    );
    expect(open.ok).toBe(true);

    const card = await cardAt("/my-time-off/2027");
    expect(card).toHaveTextContent("5 days left of 5 days");
    expect(
      screen.getByRole("listitem", { name: "Self-certified sickness" }),
    ).toHaveTextContent("2 days left of 5 days");
  });

  it("gives a joiner the whole amount", async () => {
    const start = (startDate: string) =>
      db
        .updateTable("workerCopies")
        .set({ startDate })
        .where("id", "=", oliver.id)
        .execute();
    await start("2027-06-01");

    const card = await cardAt("/my-time-off/2027");
    await start(oliver.startDate);

    expect(card).toHaveTextContent("5 days left of 5 days");
  });
});

describe("a request of such a Type in Team", () => {
  /** What approving each request agrees to. */
  const agreeing = async () => {
    document.body.innerHTML = "";
    renderAt(`/team/${oliver.id}`, data, asApprover);
    return screen.findAllByRole("group", {
      name: /approving it agrees to$|^Within what they have$/,
    });
  };

  it("is within what they have until a day's period holds more than it gives", async () => {
    await leave("2026-08-03", "2026-08-06");
    await leave("2027-07-05", "2027-07-05", true);
    const [alone, ...others] = await agreeing();
    expect(others).toEqual([]);
    expect(alone).toHaveAccessibleName("Within what they have");

    await leave("2027-07-06", "2027-07-06", true);
    const both = await agreeing();
    expect(both).toHaveLength(2);
    for (const agreed of both) {
      expect(agreed).toHaveAccessibleName("1 thing approving it agrees to");
      expect(agreed).toHaveTextContent(
        /1 day more than the 5 days given in any 12 months\.$/,
      );
    }
  });
});
