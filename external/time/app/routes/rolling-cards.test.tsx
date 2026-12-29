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
import type { TypeSettings } from "../lib/policies";
import type { RollingSetting } from "../lib/rolling-setting";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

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
  const set = await policies.setPolicyType(policyId, carers, to, setUpDay);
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
    const tonga = await policies.addPolicy({
      country: "TO",
      region: null,
      accountId: null,
    });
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

  describe("running forward", () => {
    const forward = (setting: Partial<RollingSetting> = {}) =>
      settings({ runs: "forward", ...setting });
    beforeEach(async () => {
      await setTo((await policies.defaultPolicy()).id, forward());
    });

    it("gives the open period's dates and what's left, then any later one booked leave opens, whichever Leave year is on screen, in Team too", async () => {
      await leave("2026-09-07", "2026-09-08");
      await leave("2027-08-02", "2027-08-02", true);
      // After it ends, on 6 Sep 2027.
      await leave("2027-10-04", "2027-10-06");

      for (const [url, as] of [
        ["/my-time-off/2027", asOliver],
        ["/my-time-off/2026", asOliver],
        [`/team/${oliver.id}/time-off/2026`, asApprover],
      ] as const) {
        const card = await cardAt(url, as);
        expect(card).toHaveTextContent("2 days left of 5 days");
        expect(card).toHaveTextContent("7 Sep 2026 – 6 Sep 2027");
        expect(card).toHaveTextContent(
          "2 days taken · 0 days booked · 1 day awaiting a decision",
        );
        expect(within(card).getByText("After that")).toBeVisible();
        expect(changesOn(card)).toEqual([
          "4 Oct 2027 | 2 days left | a new 12 months",
        ]);
        expect(card).not.toHaveTextContent(/rolling|in any|when that changes/i);
      }
    });

    it("opens on an Open Absence's first day, counting it to today", async () => {
      const sickness = await policies.addType({
        name: "Self-certified illness",
        family: "absence",
      });
      if (!sickness.ok) throw new Error("The Type was refused");
      const { id } = await policies.defaultPolicy();
      await policies.setPolicyType(
        id,
        sickness.value.id,
        {
          ...forward(),
          approval: false,
        },
        setUpDay,
      );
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

      await cardAt("/my-time-off/2027");
      const card = screen.getByRole("listitem", {
        name: "Self-certified illness",
      });
      expect(card).toHaveTextContent("2 days left of 5 days");
      expect(card).toHaveTextContent("10 Jun 2027 – 9 Jun 2028");
    });

    it("gives the full amount with none open, and says what starts one", async () => {
      // Ended on 1 June.
      await leave("2026-06-02");

      const card = await cardAt("/my-time-off/2027");

      expect(card).toHaveTextContent("5 days left of 5 days");
      expect(card).toHaveTextContent(
        "12 months start with the first day taken",
      );
      expect(card).not.toHaveTextContent("After that");
    });

    it("is reworked, every later period with it, by leave recorded late, moved, Declined and Cancelled", async () => {
      const said = async () => {
        const card = await cardAt("/my-time-off/2027");
        return [
          within(card).getByText(/ – \d|start with/).textContent,
          within(card).getByText(/ (left|over)$/, { selector: "strong" })
            .textContent,
          ...changesOn(card).map((row) => row.replace(/ \| a new.*/, "")),
        ];
      };
      await leave("2026-09-07");
      const autumn = await leave("2027-09-07", "2027-09-07", true);
      const first = ["7 Sep 2026 – 6 Sep 2027", "4 days left"];
      expect(await said()).toEqual([...first, "7 Sep 2027 | 4 days left"]);

      // Recorded late, it holds September 2026 and ends sooner.
      const late = await leave("2026-08-03", "2026-08-03", true);
      await leave("2027-08-09");
      expect(await said()).toEqual([
        "3 Aug 2026 – 2 Aug 2027",
        "3 days left",
        "9 Aug 2027 | 3 days left",
      ]);
      const decided = await approver.decideTimeOff(
        { id: late, workerId: oliver.id, decision: "declined" },
        today,
      );
      expect(decided.ok).toBe(true);
      const restored = ["7 Sep 2026 – 6 Sep 2027", "3 days left"];
      expect(await said()).toEqual([...restored, "7 Sep 2027 | 4 days left"]);

      const moved = await own.changeOwnTimeOff(
        {
          id: autumn,
          workerId: oliver.id,
          firstDay: "2027-09-06",
          lastDay: "2027-09-06",
          startsAfternoon: false,
          endsMorning: false,
        },
        today,
      );
      expect(moved.ok).toBe(true);
      expect(await said()).toEqual(["7 Sep 2026 – 6 Sep 2027", "2 days left"]);

      const cancelled = await own.cancelOwnTimeOff(
        { id: autumn, workerId: oliver.id },
        today,
      );
      expect(cancelled.ok).toBe(true);
      expect(await said()).toEqual(restored);
    });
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
    await policies.setPolicyType(
      id,
      sickness.value.id,
      {
        ...settings(),
        approval: false,
      },
      setUpDay,
    );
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
