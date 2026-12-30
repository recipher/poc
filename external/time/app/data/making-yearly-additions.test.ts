// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { unlimited } from "../lib/policies.ts";
import { leaveYearFixtures, upTo } from "../test/leave-year-fixtures.ts";
import { atWorkers, waitingForLocks } from "../test/lock-waits.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import type { NewYearlyAddition } from "./making-yearly-additions.server.ts";
import {
  readYearlyAdditions,
  yearlyAdditionRecord,
} from "./yearly-additions.server.ts";

// An Administrator making Yearly additions (ADR 0124), and those listed.

const {
  db,
  owner,
  alice,
  policies,
  counts,
  counted,
  movesTo,
  announced,
  hired,
} = await leaveYearFixtures();
await sql`update carry_over_go_live set go_live = '2025-03-01'`.execute(owner);

const data = createEntitlementsData(db, alice, memoryPublisher());
const june = "2026-06-15";

const given = (
  workerId: string,
  typeId: string,
  more: Partial<NewYearlyAddition> = {},
): NewYearlyAddition => ({
  workerId,
  typeId,
  country: "GB",
  unit: "days",
  amount: 5,
  firstYearStart: "2026-01-01",
  lastYearStart: null,
  reason: "Extra days by law",
  ...more,
});

const adds = (...of: Parameters<typeof given>) =>
  data.addYearlyAddition(given(...of), june);

const refused = (failure: string) => ({ ok: false, failure });

describe("Making a Yearly addition", () => {
  it("keeps it for the Worker's Country, by the User, with its History, several for one Type", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");

    const made = await adds(ada.id, annual, { reason: "  Extra days by law " });
    const another = await adds(ada.id, annual, {
      amount: 0.5,
      firstYearStart: "2028-01-01",
      lastYearStart: "2030-01-01",
    });

    expect(made).toMatchObject({ ok: true });
    expect(another).toMatchObject({ ok: true });
    expect(await readYearlyAdditions(db, [ada.id])).toMatchObject([
      {
        typeId: annual,
        country: "GB",
        days: 5,
        firstYearStart: "2026-01-01",
        lastYearStart: null,
        reason: "Extra days by law",
      },
      {
        days: 0.5,
        firstYearStart: "2028-01-01",
        lastYearStart: "2030-01-01",
      },
    ]);
    if (!made.ok) throw new Error("Refused");
    const { changes } = await readHistory(db, {
      record: yearlyAdditionRecord,
      id: made.value.id,
    });
    expect(changes).toMatchObject([
      {
        kind: "added",
        by: alice,
        after: { days: 5, reason: "Extra days by law" },
      },
    ]);
  });

  it("takes minutes for a Type in hours and whole calendar days, with the Day count, for one in them", async () => {
    const hours = await counted({ unit: "hours", allowance: 6000 });
    const calendar = await counted({
      unit: "calendarDays",
      dayCount: { days: "exceptHolidays" },
      allowance: 30,
    });
    const ada = await hired("2020-01-06");

    expect(
      await adds(ada.id, hours, { unit: "hours", amount: 455 }),
    ).toMatchObject({ ok: true, value: { unit: "hours", days: 455 } });
    expect(
      await adds(ada.id, calendar, { unit: "calendarDays", amount: 2 }),
    ).toMatchObject({
      ok: true,
      value: { dayCount: { days: "exceptHolidays" }, days: 2 },
    });
    expect(
      await adds(ada.id, calendar, { unit: "calendarDays", amount: 2.5 }),
    ).toEqual(refused("amount"));
    expect(await adds(ada.id, hours, { unit: "hours", amount: 0.5 })).toEqual(
      refused("amount"),
    );
    expect(await adds(ada.id, hours)).toEqual(refused("wrongUnit"));
  });

  it("refuses an amount that isn't above zero in halves, no reason and no end chosen", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");

    for (const amount of [0, -1, 1.25, 366.5, NaN]) {
      expect(await adds(ada.id, annual, { amount })).toEqual(refused("amount"));
    }
    expect(await adds(ada.id, annual, { reason: "  " })).toEqual(
      refused("noReason"),
    );
    expect(await adds(ada.id, annual, { lastYearStart: undefined })).toEqual(
      refused("endNotChosen"),
    );
    expect(await readYearlyAdditions(db, [ada.id])).toEqual([]);
  });

  it("refuses a first Leave year that has ended, a last before the first, and a day no Leave year starts on", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");

    expect(
      await adds(ada.id, annual, { firstYearStart: "2025-01-01" }),
    ).toEqual(refused("yearEnded"));
    expect(
      await adds(ada.id, annual, {
        firstYearStart: "2028-01-01",
        lastYearStart: "2027-01-01",
      }),
    ).toEqual(refused("lastBeforeFirst"));
    for (const day of ["2026-02-01", "2026-02-31", "9999-01-01", "soon"]) {
      expect(await adds(ada.id, annual, { firstYearStart: day })).toEqual(
        refused("notALeaveYear"),
      );
      expect(await adds(ada.id, annual, { lastYearStart: day })).toEqual(
        refused("notALeaveYear"),
      );
    }
  });

  it("refuses a Type not counted per Leave year, a Worker Time doesn't hold, an Archived one, and one who has moved Country", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const bob = await hired("2020-01-06");
    const none = await policies.addType({ name: "Uncounted", family: "leave" });
    if (!none.ok) throw new Error("Refused");

    expect(await adds(ada.id, none.value.id)).toEqual(
      refused("typeNotCounted"),
    );
    expect(await adds("01KH0000000000000000000000", annual)).toEqual(
      refused("workerNotFound"),
    );
    expect(await adds("nobody", annual)).toEqual(refused("workerNotFound"));
    await announced({ ...bob, archived: true, version: 2 }, june);
    expect(await adds(bob.id, annual)).toEqual(refused("workerNotFound"));
    await announced({ ...ada, country: "TO", version: 2 }, june);
    expect(await adds(ada.id, annual)).toEqual(refused("countryMoved"));
    expect(await adds(ada.id, annual, { country: "TO" })).toMatchObject({
      ok: true,
      value: { country: "TO" },
    });
  });

  it("waits for any other write to the Worker's Time off", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { made } = await atWorkers(owner, [ada.id], async () => {
      const made = adds(ada.id, annual);
      await waitingForLocks(owner, 1);
      return { made };
    });
    expect(await made).toMatchObject({ ok: true });
  });

  it("refuses this Leave year once the Type's Carry-over out of it is fixed", async () => {
    const annual = await counted({ carryOver: upTo(5, null) });
    const ada = await hired("2020-01-06");
    await makeCarryOvers(db, "2027-01-05");

    expect(await adds(ada.id, annual)).toEqual(refused("yearEnded"));
    expect(
      await adds(ada.id, annual, { firstYearStart: "2027-01-01" }),
    ).toMatchObject({ ok: true });
  });
});

describe("What a Yearly addition would come to", () => {
  it("is this Leave year's Entitlement and the next's, cut down as the Allowance is, and writes nothing", async () => {
    const annual = await counted({ allowance: 24 });
    // Employed for half of 2026: 184 of its 365 days.
    const ada = await hired("2026-07-01");

    expect(
      await data.previewYearlyAddition(
        given(ada.id, annual, { amount: 6, lastYearStart: "2026-01-01" }),
        june,
      ),
    ).toEqual({ ok: true, value: { current: 15.5, next: 24 } });
    expect(await readYearlyAdditions(db, [ada.id])).toEqual([]);
    expect(
      await data.previewYearlyAddition(
        given(ada.id, annual, { amount: 0 }),
        june,
      ),
    ).toEqual(refused("amount"));
  });
});

describe("What one to a Type taken only from the next Leave year would come to", () => {
  it("is what each Leave year earns for the next", async () => {
    const annual = await counted({
      allowance: 20,
      accrual: "monthly",
      canBeTaken: "nextYear",
      carryOver: upTo(unlimited, 12),
    });
    const ada = await hired("2020-01-06");
    expect(
      await data.previewYearlyAddition(
        given(ada.id, annual, { amount: 6, lastYearStart: "2026-01-01" }),
        june,
      ),
    ).toEqual({
      ok: true,
      value: { current: 26, next: 20, forNextYear: true },
    });
  });
});

describe("The Yearly additions made", () => {
  const listed = async (workerId: string, today = june) =>
    (await data.madeYearlyAdditions({ workerId, limit: 20 }, today)).additions;

  it("gives each its Leave years, who made it and when, newest first, a Worker's alone or of those matched", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06", { name: "Ada Findable" });
    await adds(ada.id, annual);
    await adds(ada.id, annual, {
      amount: 2,
      lastYearStart: "2027-01-01",
      reason: "Second",
    });

    expect(await listed(ada.id)).toEqual([
      {
        id: expect.any(String),
        version: 1,
        workerName: "Ada Findable",
        typeName: expect.stringMatching(/^Leave/),
        unit: "days",
        amount: 2,
        reason: "Second",
        first: { start: "2026-01-01", end: "2026-12-31" },
        last: { start: "2027-01-01", end: "2027-12-31" },
        madeAt: expect.any(String),
        madeBy: { name: "Alice" },
        leaveYears: expect.objectContaining({ startDate: "2020-01-06" }),
      },
      expect.objectContaining({ amount: 5, last: null }),
    ]);
    const matched = await data.madeYearlyAdditions(
      { query: "findable", limit: 1 },
      june,
    );
    expect(matched.additions).toMatchObject([{ reason: "Second" }]);
    expect(matched.more).toBe(true);
  });

  it("says why one doesn't count now", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    await adds(ada.id, annual, { lastYearStart: "2026-01-01" });
    const why = async (today = june) =>
      (await listed(ada.id, today)).map(({ notCounting }) => notCounting);

    expect(await why()).toEqual([undefined]);
    expect(await why("2027-01-01")).toEqual([{ why: "ended" }]);
    expect(await why("2025-06-01")).toEqual([
      { why: "toCome", from: "2026-01-01" },
    ]);
    await announced({ ...ada, country: "TO", version: 2 }, june);
    expect(await why()).toEqual([{ why: "country", madeFor: "GB" }]);
    await announced({ ...ada, version: 3 }, june);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      annual,
      { approval: true, backdating: "none", counting: { per: "none" } },
      june,
    );
    expect(await why()).toEqual([{ why: "type" }]);
    await counts(annual, {}, june);
  });

  it("follows a Leave year whose start has moved", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    await adds(ada.id, annual);

    await movesTo({ day: 1, month: 4 });
    expect(await listed(ada.id)).toMatchObject([
      { first: { start: "2025-04-01", end: "2026-03-31" } },
    ]);
    await movesTo({ day: 1, month: 1 });
  });
});
