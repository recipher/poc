// @vitest-environment node
import type { WorkerRecord } from "@poc/events";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { workerEntitlements, thisYearAndNext } from "../lib/entitlements.ts";
import { noCarryOver } from "../lib/policies.ts";
import type { YearlyAddition } from "../lib/yearly-additions.ts";
import { leaveYearFixtures, upTo } from "../test/leave-year-fixtures.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import {
  insertYearlyAddition,
  readYearlyAdditions,
  updateYearlyAddition,
  yearlyAdditionOf,
  yearlyAdditionRecord,
  type YearlyAdditionTerms,
} from "./yearly-additions.server.ts";

// Yearly additions (ADR 0124) in the figures every page, check, forecast and
// Tool reads, and in the Carry-overs the daily job makes and fixes again.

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
  asks,
  carryOversOf,
} = await leaveYearFixtures();

// The first Leave year the job may close: one that ended in March 2026.
await sql`update carry_over_go_live set go_live = '2026-03-01'`.execute(owner);

const adds = (
  worker: WorkerRecord,
  typeId: string,
  given: Partial<YearlyAddition> = {},
) =>
  db.transaction().execute((trx) =>
    insertYearlyAddition(
      trx,
      {
        workerId: worker.id,
        typeId,
        country: "GB",
        days: 5,
        firstYearStart: "2026-01-01",
        lastYearStart: null,
        reason: "Extra days by law",
        ...given,
      },
      alice,
    ),
  );

/** Their Entitlement of `typeId` this Leave year and next. */
async function entitled(worker: WorkerRecord, typeId: string, today: string) {
  const figures = (
    await leaveYearFigures(db, [worker.id], {
      today,
      years: thisYearAndNext(today),
    })
  ).get(worker.id)!;
  const { entitlements } = workerEntitlements(figures, {
    types: [],
    goLive: "2025-01-01",
    today,
  });
  const found = entitlements.find(({ type }) => type.id === typeId);
  return found && [found.current.days, found.next.days];
}

async function changed(
  worker: WorkerRecord,
  to: Partial<WorkerRecord>,
  on: string,
) {
  worker.version += 1;
  Object.assign(worker, to);
  await announced({ ...worker }, on);
}

const june = "2026-06-15";

/** Changes one's terms, as an Administrator may, on `june`. */
const updated = (id: string, to: Partial<YearlyAdditionTerms>) =>
  db.transaction().execute(async (trx) => {
    const row = await trx
      .selectFrom("yearlyAdditions")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    const { days, firstYearStart, lastYearStart, reason } =
      yearlyAdditionOf(row);
    await updateYearlyAddition(
      trx,
      row,
      { days, firstYearStart, lastYearStart, reason, stopped: false, ...to },
      alice,
      june,
    );
  });

describe("A Yearly addition", () => {
  it("counts this Leave year and next, for its own Worker and Type, with its History", async () => {
    const [annual, other] = [await counted(), await counted()];
    const [ada, bob] = [await hired("2020-01-06"), await hired("2020-01-06")];
    const { id } = await adds(ada, annual, { lastYearStart: "2026-01-01" });

    expect(await entitled(ada, annual, june)).toEqual([30, 25]);
    expect(await entitled(ada, other, june)).toEqual([25, 25]);
    expect(await entitled(bob, annual, june)).toEqual([25, 25]);
    const { changes } = await readHistory(db, {
      record: yearlyAdditionRecord,
      id,
    });
    expect(changes).toMatchObject([
      {
        kind: "added",
        by: alice,
        after: { days: 5, country: "GB", reason: "Extra days by law" },
      },
    ]);
  });

  it("stops while the Worker is in another Country, and counts again on their way back, whatever their Account", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    await adds(ada, annual);

    await changed(ada, { country: "TO" }, june);
    expect(await entitled(ada, annual, june)).toEqual([25, 25]);
    await changed(ada, { country: "GB", accountId: "another" }, june);
    expect(await entitled(ada, annual, june)).toEqual([30, 30]);
  });

  it("counts only while its Type counts per Leave year", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    await adds(ada, annual);
    const { id } = await policies.defaultPolicy();
    const none = await policies.setPolicyType(
      id,
      annual,
      { approval: true, backdating: "none", counting: { per: "none" } },
      june,
    );
    expect(none.ok).toBe(true);
    expect(await entitled(ada, annual, june)).toBeUndefined();
    await counts(annual, {}, june);
    expect(await entitled(ada, annual, june)).toEqual([30, 30]);
  });

  it("keeps the Unit it was made in, and converts if the Type's changes", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    await adds(ada, annual);
    await counts(annual, { unit: "hours", allowance: 9_000 }, june);
    const [hours] = (await entitled(ada, annual, june))!;
    const { standardDay } = (
      await leaveYearFigures(db, [ada.id], { today: june })
    ).get(ada.id)!.policy;
    expect(hours).toBe(9_000 + 5 * standardDay.minutes);
  });

  it("follows Leave years whose start moves", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    await adds(ada, annual, {
      firstYearStart: "2027-01-01",
      lastYearStart: "2027-01-01",
    });
    await movesTo({ day: 1, month: 4 });
    // April 2026 to March 2027 holds its first day, and last one's.
    expect(await entitled(ada, annual, june)).toEqual([30, 25]);
    await movesTo({ day: 1, month: 1 });
    expect(await entitled(ada, annual, june)).toEqual([25, 30]);
  });
});

describe("A Carry-over, of a Leave year with Yearly additions", () => {
  it("carries by them, stores them, and is fixed again by those whatever has changed since", async () => {
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2020-01-06");
    const { id } = await adds(ada, annual);
    await makeCarryOvers(db, "2027-01-05");

    const kept = [{ id, days: 5, reason: "Extra days by law" }];
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { allowance: 25, leftOver: 30, days: 30, yearlyAdditions: kept },
    ]);
    const [closed] = await carryOversOf(ada, annual);
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: closed!.id,
    });
    expect(changes[0]!.after).toMatchObject({ yearlyAdditions: kept });

    await db
      .updateTable("yearlyAdditions")
      .set({ days: "9", reason: "Changed" })
      .where("id", "=", id)
      .execute();
    await adds(ada, annual, { days: 2 });
    // Late Time off in the closed year fixes it again.
    await asks(ada, annual, "2026-11-02", "2026-11-03");
    await changed(
      ada,
      { leavingDate: "2028-06-30", country: "TO" },
      "2027-01-06",
    );
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { leftOver: 28, days: 28, yearlyAdditions: kept },
    ]);
  });

  it("cuts them with its Allowance when a corrected Start date fixes it again", async () => {
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2020-01-06");
    await adds(ada, annual);
    await makeCarryOvers(db, "2027-01-05");
    await changed(ada, { startDate: "2026-07-02" }, "2027-01-06");
    // 183 of 365 days: 30 × 183/365 = 15.04.
    expect(await carryOversOf(ada, annual)).toMatchObject([{ leftOver: 15.5 }]);
  });

  it("made before they were stored reads as having none", async () => {
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2020-01-06");
    await makeCarryOvers(db, "2027-01-05");
    await adds(ada, annual);

    const [closed] = await carryOversOf(ada, annual);
    expect(closed).not.toHaveProperty("yearlyAdditions");
    await asks(ada, annual, "2026-11-02", "2026-11-03");
    expect(await carryOversOf(ada, annual)).toMatchObject([{ leftOver: 23 }]);
    const [year] = (
      await leaveYearFigures(db, [ada.id], {
        today: "2027-01-05",
        years: ({ leaveYears }) => leaveYears.closed,
      })
    ).get(ada.id)!.years;
    expect(
      year!.balances.find(({ type }) => type.id === annual)!.entitlement,
    ).toMatchObject({ days: 25 });
  });

  it("is in hours for a Type in hours", async () => {
    const annual = await counted({
      unit: "hours",
      allowance: 9_000,
      carryOver: upTo(60_000, null),
    });
    const ada = await hired("2020-01-06");
    await adds(ada, annual, { unit: "hours", days: 90 });
    await makeCarryOvers(db, "2027-01-05");
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { unit: "hours", leftOver: 9_090, yearlyAdditions: [{ days: 90 }] },
    ]);
  });
});

describe("Yearly additions, when the Start date Leave years go by is corrected", () => {
  it("move with their first and last Leave years, with a Change by System, and their closed years keep them", async () => {
    await movesTo({ from: "startDate", months: 0 });
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2025-03-15");
    const { id } = await adds(ada, annual, {
      firstYearStart: "2025-03-15",
      lastYearStart: "2027-03-15",
    });
    await makeCarryOvers(db, "2026-03-16");
    await changed(ada, { startDate: "2025-03-01" }, june);

    expect(await readYearlyAdditions(db, [ada.id])).toMatchObject([
      { firstYearStart: "2025-03-01", lastYearStart: "2027-03-01" },
    ]);
    const { changes } = await readHistory(db, {
      record: yearlyAdditionRecord,
      id,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      reason: "Start date changed",
      before: { firstYearStart: "2025-03-15" },
      after: { firstYearStart: "2025-03-01" },
    });
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { yearFirstDay: "2025-03-01", leftOver: 30, yearlyAdditions: [{ id }] },
    ]);
    await movesTo({ day: 1, month: 1 });
  });

  it("move with the Leave years that hold them, where one was made before their start moved", async () => {
    await movesTo({ from: "startDate", months: 0 });
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await hired("2025-03-15");
    // The first is a day in the Leave year to 14 March 2026, not its start.
    const { id } = await adds(ada, annual, {
      firstYearStart: "2026-03-05",
      lastYearStart: "2026-03-15",
    });
    await updated(id, { days: 2, reason: "Less by law" });
    await changed(ada, { startDate: "2025-03-01" }, june);

    const moved = { firstYearStart: "2025-03-01", lastYearStart: "2026-03-01" };
    expect(await readYearlyAdditions(db, [ada.id])).toMatchObject([
      { ...moved, days: 2, before: [{ ...moved, days: 5 }] },
    ]);
    expect(await entitled(ada, annual, june)).toEqual([27, 25]);
    await movesTo({ day: 1, month: 1 });
  });

  it("leave its last Leave year after its first where the redraw swaps the two", async () => {
    await movesTo({ from: "startDate", months: 3 });
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2025-03-15");
    await adds(ada, annual, {
      firstYearStart: "2025-03-15",
      lastYearStart: "2025-06-15",
    });
    await makeCarryOvers(db, june);
    await movesTo({ from: "startDate", months: 0 });
    await changed(ada, { startDate: "2025-10-01" }, june);
    expect(await readYearlyAdditions(db, [ada.id])).toMatchObject([
      { firstYearStart: "2025-01-01", lastYearStart: "2026-01-01" },
    ]);
    await movesTo({ day: 1, month: 1 });
  });
});
