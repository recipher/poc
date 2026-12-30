// @vitest-environment node
import type { WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { leaveYearFixtures, upTo } from "../test/leave-year-fixtures.ts";
import { atWorkers, waitingForLocks } from "../test/lock-waits.ts";
import { leaveYearsHolding } from "../lib/leave-year.ts";
import { noCarryOver } from "../lib/policies.ts";
import type { YearlyAddition } from "../lib/yearly-additions.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import type { YearlyAdditionChange } from "./changing-yearly-additions.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import {
  insertYearlyAddition,
  yearlyAdditionRecord,
} from "./yearly-additions.server.ts";

// An Administrator changing, ending and stopping Yearly additions (ADR 0124),
// and the Leave years that had ended staying as they were.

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
await sql`update carry_over_go_live set go_live = '2025-03-01'`.execute(owner);

const data = createEntitlementsData(db, alice, memoryPublisher());
const june = "2026-06-15";
const newYear = "2027-01-03";
const refused = (failure: string) => ({ ok: false, failure });

/** One of 5 days from 2026 with no end, unless `more` says. */
const given = (
  worker: WorkerRecord,
  typeId: string,
  more: Partial<YearlyAddition> = {},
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
        ...more,
      },
      alice,
    ),
  );

/** What the Section's form would send of `id` as it is, but for `to`. */
const changeOf = (
  id: string,
  to: Partial<YearlyAdditionChange> = {},
): YearlyAdditionChange => ({
  id,
  version: 1,
  amount: 5,
  firstYearStart: "2026-01-01",
  lastYearStart: null,
  reason: "Extra days by law",
  ...to,
});
const changes = (id: string, to: Partial<YearlyAdditionChange>, today = june) =>
  data.changeYearlyAddition(changeOf(id, to), today);

/** The days of their Entitlement in each Leave year that holds one of `days`. */
async function entitled(
  worker: WorkerRecord,
  typeId: string,
  days: string[],
  today = newYear,
) {
  const { years } = (
    await leaveYearFigures(db, [worker.id], {
      today,
      years: ({ leaveYears }) => leaveYearsHolding(leaveYears, days),
    })
  ).get(worker.id)!;
  return years.map(
    ({ balances }) =>
      balances.find(({ type }) => type.id === typeId)!.entitlement.days,
  );
}
const lastYearAndThis = ["2026-06-01", "2027-06-01"];

const historyOf = async (id: string) =>
  (await readHistory(db, { record: yearlyAdditionRecord, id })).changes;

const listed = async (workerId: string, today = june) =>
  (await data.madeYearlyAdditions({ workerId, limit: 20 }, today)).additions;

describe("Changing a Yearly addition", () => {
  it("changes its amount, Leave years and reason, with the old and new values in its History", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);

    expect(
      await changes(id, {
        amount: 2.5,
        firstYearStart: "2027-01-01",
        lastYearStart: "2028-01-01",
        reason: "  Less by law ",
      }),
    ).toEqual({ ok: true, value: undefined });

    expect(await listed(ada.id)).toMatchObject([
      {
        version: 2,
        amount: 2.5,
        first: { start: "2027-01-01" },
        last: { start: "2028-01-01" },
        reason: "Less by law",
      },
    ]);
    expect(
      await entitled(ada, annual, ["2026-06-01", "2027-06-01"], june),
    ).toEqual([25, 27.5]);
    expect((await historyOf(id))[0]).toMatchObject({
      kind: "edited",
      by: alice,
      before: {
        days: 5,
        firstYearStart: "2026-01-01",
        lastYearStart: null,
        reason: "Extra days by law",
      },
      after: {
        days: 2.5,
        firstYearStart: "2027-01-01",
        lastYearStart: "2028-01-01",
        reason: "Less by law",
      },
    });
  });

  it("ends one after this Leave year or a later one, and takes its end away", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);
    const next = () => entitled(ada, annual, ["2026-06-01", "2027-06-01"]);

    await changes(id, { lastYearStart: "2026-01-01" });
    expect(await next()).toEqual([30, 25]);
    await changes(id, { version: 2, lastYearStart: "2027-01-01" });
    expect(await next()).toEqual([30, 30]);
    await changes(id, { version: 3 });
    expect(await listed(ada.id)).toMatchObject([{ last: null }]);
  });

  it("ends one with the Leave year that now holds its first day, whose start has moved before it", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual, { firstYearStart: "2027-01-01" });
    await movesTo({ day: 1, month: 4 });
    // April 2026 to March 2027 holds it now: its first Leave year, and last.
    const alone = { firstYearStart: "2026-04-01", lastYearStart: "2026-04-01" };

    expect(
      await data.previewYearlyAdditionChange(changeOf(id, alone), june),
    ).toMatchObject({
      ok: true,
      value: { was: { current: 30, next: 30 }, now: { current: 30, next: 25 } },
    });
    expect(await changes(id, alone)).toEqual({ ok: true, value: undefined });
    expect(await listed(ada.id)).toMatchObject([
      { first: { start: "2026-04-01" }, last: { start: "2026-04-01" } },
    ]);
    // Moved back, it's still the one Leave year it was made from.
    await movesTo({ day: 1, month: 1 });
    expect(await listed(ada.id)).toMatchObject([
      { first: { start: "2027-01-01" }, last: { start: "2027-01-01" } },
    ]);
  });

  it("writes nothing where nothing has changed", async () => {
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, await counted());
    expect(await changes(id, {})).toMatchObject({ ok: true });
    expect(await historyOf(id)).toHaveLength(1);
    expect(await listed(ada.id)).toMatchObject([{ version: 1 }]);
  });

  it("leaves a first or last Leave year that has ended as it is, but takes no other that has", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual, {
      firstYearStart: "2023-01-01",
      lastYearStart: "2024-01-01",
    });
    const was = { firstYearStart: "2023-01-01", lastYearStart: "2024-01-01" };

    expect(await changes(id, { ...was, reason: "Clearer" })).toMatchObject({
      ok: true,
    });
    const again = { ...was, version: 2 };
    expect(
      await changes(id, { ...again, firstYearStart: "2024-01-01" }),
    ).toEqual(refused("yearEnded"));
    expect(
      await changes(id, { ...again, lastYearStart: "2025-01-01" }),
    ).toEqual(refused("lastYearEnded"));
    // It goes on from this Leave year: the one between had ended without it.
    expect(await changes(id, { ...again, lastYearStart: null })).toMatchObject({
      ok: true,
    });
    expect(
      await entitled(ada, annual, ["2024-06-01", "2025-06-01", "2026-06-01"]),
    ).toEqual([30, 25, 30]);
  });

  it("refuses what making one does", async () => {
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, await counted());

    for (const [to, failure] of [
      [{ amount: 0 }, "amount"],
      [{ amount: 1.25 }, "amount"],
      [{ reason: " " }, "noReason"],
      [{ lastYearStart: undefined }, "endNotChosen"],
      [{ firstYearStart: "2025-01-01" }, "yearEnded"],
      [{ firstYearStart: "2026-02-01" }, "notALeaveYear"],
      [{ lastYearStart: "soon" }, "notALeaveYear"],
      [
        { firstYearStart: "2028-01-01", lastYearStart: "2027-01-01" },
        "lastBeforeFirst",
      ],
      [{ id: "nobody" }, "notFound"],
      [{ id: "01KH0000000000000000000000" }, "notFound"],
    ] as const) {
      expect(await changes(id, to)).toEqual(refused(failure));
    }
    expect(await historyOf(id)).toHaveLength(1);
  });

  it("refuses an Archived Worker's, to change or stop", async () => {
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, await counted());
    await announced({ ...ada, archived: true, version: 2 }, june);
    expect(await changes(id, { amount: 2 })).toEqual(refused("workerNotFound"));
    expect(await data.stopYearlyAddition({ id, version: 1 }, june)).toEqual(
      refused("workerNotFound"),
    );
  });

  it("keeps its Unit and Country, and may end while neither counts for them", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);
    await counts(annual, { unit: "hours", allowance: 9_000 }, june);
    await announced({ ...ada, country: "TO", version: 2 }, june);

    expect(
      await changes(id, { amount: 4, lastYearStart: "2026-01-01" }),
    ).toMatchObject({ ok: true });
    expect(await listed(ada.id)).toMatchObject([
      { unit: "days", amount: 4, notCounting: { why: "country" } },
    ]);
  });
});

describe("A Leave year that had ended when a Yearly addition was changed", () => {
  const cut = { version: 1, amount: 1, reason: "Less" };

  it("stays as it was before the daily job has fixed it, and is fixed as it was", async () => {
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);

    await changes(id, cut, newYear);
    expect(await entitled(ada, annual, lastYearAndThis)).toEqual([30, 26]);

    await makeCarryOvers(db, newYear);
    const kept = [{ id, days: 5, reason: "Extra days by law" }];
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { leftOver: 30, yearlyAdditions: kept },
    ]);
    // Late Time off in it fixes it again, after another change.
    await changes(id, { ...cut, version: 2, amount: 3 }, newYear);
    await asks(ada, annual, "2026-11-02", "2026-11-03");
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { leftOver: 28, yearlyAdditions: kept },
    ]);
  });

  it("stays as it was for a Type that carries nothing over, fixed or not, however often it's changed", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);
    await makeCarryOvers(db, newYear);
    expect(await carryOversOf(ada, annual)).toMatchObject([{ days: 0 }]);

    await changes(id, cut, newYear);
    await changes(id, { ...cut, version: 2, amount: 2 }, newYear);
    await changes(
      id,
      {
        ...cut,
        version: 3,
        firstYearStart: "2028-01-01",
        lastYearStart: "2028-01-01",
      },
      "2027-05-01",
    );
    expect(
      await entitled(ada, annual, [...lastYearAndThis, "2028-06-01"]),
    ).toEqual([30, 25, 26]);
    // The next that ends keeps what it had when it did.
    await changes(
      id,
      {
        ...cut,
        version: 4,
        amount: 9,
        firstYearStart: "2028-01-01",
        lastYearStart: null,
      },
      "2029-02-01",
    );
    expect(
      await entitled(
        ada,
        annual,
        [...lastYearAndThis, "2028-06-01", "2029-06-01"],
        "2029-02-01",
      ),
    ).toEqual([30, 25, 26, 34]);
  });

  it("stays as it was where no Carry-over is ever stored for it, as before Time went live", async () => {
    const annual = await counted({ carryOver: upTo(50, null) });
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual, { firstYearStart: "2023-01-01" });

    const before = ["2023-06-01", "2024-06-01", "2025-06-01", "2026-06-01"];
    await changes(
      id,
      { ...cut, firstYearStart: "2023-01-01", lastYearStart: "2026-01-01" },
      "2026-01-03",
    );
    expect(await entitled(ada, annual, before, june)).toEqual([30, 30, 30, 26]);
    await makeCarryOvers(db, june);
    expect(
      (await carryOversOf(ada, annual)).map(({ yearFirstDay }) => yearFirstDay),
    ).toEqual(["2025-01-01"]);
    await data.stopYearlyAddition({ id, version: 2 }, june);
    // 2026 has the 30 left of 2025 carried into it.
    expect(await entitled(ada, annual, before, june)).toEqual([30, 30, 30, 55]);
  });

  it("keeps the average Working day its amount converted by", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);
    await sql`
      update yearly_additions
      set created_at = '2026-01-05', amount_set_at = '2026-01-05'
      where id = ${id}
    `.execute(owner);
    const setAt = async () =>
      (
        await db
          .selectFrom("yearlyAdditions")
          .select("amountSetAt")
          .where("id", "=", id)
          .executeTakeFirstOrThrow()
      ).amountSetAt
        .toISOString()
        .slice(0, 10);

    await changes(id, { reason: "Clearer" }, newYear);
    expect(await setAt()).toBe("2026-01-05");
    await changes(id, { version: 2, amount: 4 }, newYear);
    expect(await setAt()).not.toBe("2026-01-05");
  });

  it("moves with a corrected Start date, still as it was", async () => {
    await movesTo({ from: "startDate", months: 0 });
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await hired("2025-03-15");
    const { id } = await given(ada, annual, { firstYearStart: "2025-03-15" });
    await changes(id, { amount: 1, firstYearStart: "2026-03-15" }, june);
    await announced({ ...ada, startDate: "2025-04-01", version: 2 }, june);
    expect(
      await entitled(ada, annual, ["2025-06-01", "2026-06-01"], june),
    ).toEqual([30, 26]);
    await movesTo({ day: 1, month: 1 });
  });
});

describe("Stopping a Yearly addition made by mistake", () => {
  it("stops it in every Leave year that hasn't ended, and none that has", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);

    expect(
      await data.stopYearlyAddition({ id, version: 1 }, newYear),
    ).toMatchObject({ ok: true });
    expect(
      await entitled(ada, annual, [...lastYearAndThis, "2028-06-01"]),
    ).toEqual([30, 25, 25]);
    expect(await listed(ada.id, newYear)).toMatchObject([
      { version: 2, notCounting: { why: "stopped" } },
    ]);
    expect((await historyOf(id))[0]).toMatchObject({
      by: alice,
      before: { stopped: false },
      after: { stopped: true },
    });
  });

  it("stops one yet to start, and one saved again counts again", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual, { firstYearStart: "2027-01-01" });
    await data.stopYearlyAddition({ id, version: 1 }, june);
    const next = () => entitled(ada, annual, ["2027-06-01"], june);
    expect(await next()).toEqual([25]);
    await changes(id, { version: 2, firstYearStart: "2027-01-01" });
    expect(await next()).toEqual([30]);
  });
});

describe("Two Administrators changing one Yearly addition", () => {
  it("refuses the second what it hasn't seen, change or stop, and changes nothing by it", async () => {
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, await counted());

    const both = await Promise.all([
      changes(id, { amount: 2 }),
      changes(id, { amount: 3 }),
    ]);
    expect(both.filter(({ ok }) => ok)).toHaveLength(1);
    expect(both).toContainEqual(refused("changed"));
    expect(await data.stopYearlyAddition({ id, version: 1 }, june)).toEqual(
      refused("changed"),
    );
    expect(await historyOf(id)).toHaveLength(2);
  });

  it("waits for a corrected Start date, or any other write to the Worker's Time off", async () => {
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, await counted());
    const { made } = await atWorkers(owner, [ada.id], async () => {
      const made = changes(id, { amount: 2 });
      await waitingForLocks(owner, 1);
      return { made };
    });
    expect(await made).toMatchObject({ ok: true });
  });
});

describe("What a change to a Yearly addition would come to", () => {
  it("is this Leave year's Entitlement and the next's, before and after, and writes nothing", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);

    expect(
      await data.previewYearlyAdditionChange(
        changeOf(id, { amount: 2, lastYearStart: "2026-01-01" }),
        june,
      ),
    ).toEqual({
      ok: true,
      value: {
        unit: "days",
        was: { current: 30, next: 30 },
        now: { current: 27, next: 25 },
      },
    });
    expect(
      await data.previewStoppingYearlyAddition({ id, version: 1 }, june),
    ).toMatchObject({ value: { now: { current: 25, next: 25 } } });
    expect(
      await data.previewYearlyAdditionChange(
        changeOf(id, { version: 9 }),
        june,
      ),
    ).toEqual(refused("changed"));
    expect(await historyOf(id)).toHaveLength(1);
  });

  it("is nothing where its Type doesn't count per Leave year for them", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);
    const { id: policyId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      policyId,
      annual,
      { approval: true, backdating: "none", counting: { per: "none" } },
      june,
    );
    expect(
      await data.previewYearlyAdditionChange(changeOf(id, { amount: 2 }), june),
    ).toEqual({ ok: true, value: null });
  });
});

describe("A Yearly addition's History", () => {
  it("is found with whose it is, newest first, an Archived Worker's too, and nothing for none", async () => {
    const annual = await counted();
    const ada = await hired("2020-01-06");
    const { id } = await given(ada, annual);
    await changes(id, { amount: 2 });
    await announced({ ...ada, archived: true, version: 2 }, june);

    expect(await data.yearlyAdditionHistory(id)).toMatchObject({
      workerId: ada.id,
      workerName: ada.name,
      typeName: expect.stringMatching(/^Leave/),
      unit: "days",
      changes: [
        { kind: "edited", before: { days: 5 }, after: { days: 2 } },
        { kind: "added" },
      ],
      page: 1,
      pages: 1,
    });
    expect(
      await data.yearlyAdditionHistory("01KH0000000000000000000000"),
    ).toBeUndefined();
  });
});
