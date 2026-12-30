// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import {
  doesNotCount,
  noCarryOver,
  type Counting,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { insertYearlyAddition } from "./yearly-additions.server.ts";
import { decideAsShown } from "../../db/decide-as-shown.ts";

const team = await toolFixtures();
const { db, owner, policies, approver, time } = team;
const entitlements = createEntitlementsData(db, team.alice, memoryPublisher());
const today = "2026-06-15";
const date = "2026-06-05";
const none = {
  noMore: 0,
  uncounted: 0,
  rolled: 0,
  adjustments: 0,
  yearlyAdditions: 0,
  keptUnits: [],
};

const settings = (counting: Counting): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting,
});
const occasion = (given: Partial<OccasionSetting> = {}): Counting => ({
  per: "occasion",
  unit: "days",
  proRate: false,
  gives: { allowance: 3, deadline: null, mostBlocks: null },
  ...given,
});
const leaveYear: Counting = {
  per: "leaveYear",
  allowance: 10,
  carryOver: noCarryOver,
};
const rolling: Extract<Counting, { per: "rolling" }> = {
  per: "rolling",
  allowance: 5,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: false,
};

const forward: Counting = { ...rolling, runs: "forward" };

let types = 0;
async function typeIn(country: Country, counting: Counting) {
  const added = await policies.addType({
    name: `Leave ${++types}`,
    family: "leave",
  });
  const policy = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!added.ok || !policy.ok) throw new Error("Refused");
  const typeId = added.value.id;
  const { id } = policy.value;
  const counts = async (next: Counting) => {
    const set = await policies.setPolicyType(
      id,
      typeId,
      settings(next),
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${set.failure}`);
  };
  await counts(counting);
  return {
    typeId,
    counts,
    withdrawn: () => policies.withdrawPolicyType(id, typeId, setUpDay),
    effects: (
      per: Counting["per"],
      unit: OccasionSetting["unit"] = "days",
      accountId: string | null = null,
      runs = per === "rolling" ? rolling.runs : undefined,
    ) =>
      policies.countingEffects(
        { country, region: null, accountId },
        { typeId, per, unit, runs },
        today,
      ),
  };
}

async function workerIn(country: Country, more: { archived?: boolean } = {}) {
  const worker = await team.aWorker();
  await owner
    .updateTable("workerCopies")
    .set({ country, ...more })
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

const takes = (
  worker: Worker,
  typeId: string,
  [firstDay, lastDay = firstDay]: [string, string?],
  newOccasion?: { date: string },
) =>
  team.added(
    worker,
    { typeId, firstDay, lastDay, ...(newOccasion && { newOccasion }) },
    today,
  );

const adjusts = async (worker: Worker, typeId: string, days: number) => {
  const made = await entitlements.addAdjustment(
    { workerId: worker.id, typeId, leaveYear: "this", days, reason: "Kept" },
    today,
  );
  if (!made.ok) throw new Error(`Refused: ${made.failure}`);
};

/** Adds a day to the Worker's Rolling periods of the Type on `date`. */
const dates = async (workerId: string, typeId: string, date: string) => {
  const made = await entitlements.addRollingAdjustment({
    workerId,
    typeId,
    date,
    unit: "days",
    amount: 1,
    reason: "Kept",
  });
  if (!made.ok) throw new Error(`Refused: ${made.failure}`);
};

/** The figures of the Worker's Type, however it counts. */
async function figuresOf(worker: Worker, typeId: string) {
  const { view } = (await readWorkerYear(
    { time, timeOff: approver, policies },
    (await approver.workerPolicy(worker.id))!,
    2026,
    today,
  ))!;
  const made = await entitlements.madeAdjustments({
    workerId: worker.id,
    limit: 9,
  });
  return {
    balances: view.balances.filter(({ type }) => type.id === typeId),
    rolling: view.rollingCards.filter((card) => card.typeId === typeId),
    occasions: view.occasionCards.filter((card) => card.typeId === typeId),
    offered: view.offered.find(({ id }) => id === typeId),
    adjustments: made.adjustments,
  };
}

describe("what changing how a Type counts would do", () => {
  it("counts the Workers with some left, no fixed amount included, when an Occasion would take no more", async () => {
    const { typeId, effects, counts } = await typeIn("AO", occasion());
    const [some, all, over, unlimited, cancelled] = [
      await workerIn("AO"),
      await workerIn("AO"),
      await workerIn("AO"),
      await workerIn("AO"),
      await workerIn("AO"),
    ];
    // Two with some left are one Worker still.
    await takes(some, typeId, ["2026-07-06"], { date });
    await takes(some, typeId, ["2026-07-07"], { date: "2026-06-06" });
    await takes(all, typeId, ["2026-07-06", "2026-07-08"], { date });
    await takes(over, typeId, ["2026-07-06", "2026-07-09"], { date });
    const { id } = await takes(cancelled, typeId, ["2026-07-06"], { date });
    await decideAsShown(
      approver,
      { id, workerId: cancelled.id, decision: "declined", reason: "" },
      today,
    );
    await counts(
      occasion({
        gives: { allowance: null, deadline: null, mostBlocks: null },
      }),
    );
    await takes(unlimited, typeId, ["2026-07-06"], { date });

    const noMore = { ...none, noMore: 2 };
    for (const per of ["leaveYear", "none", "rolling", "arrival"] as const) {
      expect((await effects(per)).set).toEqual(noMore);
    }
    // An Adjustment to an Occasion counts among what's left.
    const [used] = await approver.occasions(all.id, today);
    const more = await entitlements.addOccasionAdjustment({
      workerId: all.id,
      occasionId: used!.id,
      amount: 1,
      reason: "More",
    });
    if (!more.ok) throw new Error(`Refused: ${more.failure}`);
    noMore.noMore = 3;
    expect((await effects("leaveYear")).set).toEqual(noMore);
    // Nothing above offers it, so handing it back takes it off too.
    expect(await effects("occasion")).toEqual({
      set: none,
      clear: noMore,
      withdraw: noMore,
    });
  });

  it("counts the Workers whose leave would count against nothing, and the Adjustments that stop", async () => {
    const { typeId, effects, counts } = await typeIn("BI", leaveYear);
    const [adjusted, taken, archived] = [
      await workerIn("BI"),
      await workerIn("BI"),
      await workerIn("BI"),
    ];
    await adjusts(adjusted, typeId, 1);
    await adjusts(adjusted, typeId, 2);
    await takes(taken, typeId, ["2026-07-06"]);
    await takes(taken, typeId, ["2026-07-13"]);
    await takes(archived, typeId, ["2026-07-06"]);
    await team.archived(archived);

    expect((await effects("occasion")).set).toEqual({
      ...none,
      uncounted: 1,
      adjustments: 2,
    });
    // Rolling periods count it at once, but none of a Leave year's Adjustments.
    expect(await effects("rolling")).toEqual({
      set: { ...none, rolled: 1, adjustments: 2 },
      clear: none,
      withdraw: none,
    });

    await counts(rolling);
    expect((await effects("occasion")).set).toEqual({ ...none, uncounted: 1 });
    // Already so, unless they're run the other way.
    expect((await effects("rolling")).set).toEqual(none);
    expect((await effects("rolling", "days", null, "forward")).set).toEqual({
      ...none,
      rolled: 1,
    });
    // What doesn't count can't stop counting.
    await counts(doesNotCount);
    expect((await effects("occasion")).set).toEqual(none);
    expect((await effects("rolling")).set).toEqual({ ...none, rolled: 1 });
  });

  it("counts the Yearly additions that stop, of those that may still count in the Worker's Country", async () => {
    const { typeId, effects } = await typeIn("KM", leaveYear);
    const worker = await workerIn("KM");
    await db.transaction().execute(async (trx) => {
      for (const [country, lastYearStart] of [
        ["KM", null],
        ["KM", "2026-01-01"],
        // Its last Leave year has ended.
        ["KM", "2025-01-01"],
        ["BI", null],
      ] as const) {
        await insertYearlyAddition(
          trx,
          {
            workerId: worker.id,
            typeId,
            country,
            days: 5,
            firstYearStart: "2025-01-01",
            lastYearStart,
            reason: "Extra days by law",
          },
          team.alice,
        );
      }
    });
    const stops = { ...none, yearlyAdditions: 2 };
    for (const per of ["occasion", "rolling"] as const) {
      expect((await effects(per)).set).toEqual(stops);
    }
    expect((await effects("leaveYear")).set).toEqual(none);
  });

  it("counts the dated Adjustments that stop when Rolling periods do, however they stop", async () => {
    const { typeId, effects, counts } = await typeIn("CV", rolling);
    const [worker, archived] = [await workerIn("CV"), await workerIn("CV")];
    for (const { id } of [worker, archived]) {
      for (const on of ["2026-03-02", "2026-06-05"])
        await dates(id, typeId, on);
    }
    await team.archived(archived);

    const stops = { ...none, adjustments: 2 };
    for (const per of ["leaveYear", "none", "occasion", "arrival"] as const) {
      expect((await effects(per)).set).toEqual(stops);
    }
    // Nothing above offers it, so handing it back takes it off too.
    expect(await effects("rolling")).toEqual({
      set: none,
      clear: stops,
      withdraw: stops,
    });
    // Run the other way, or in hours, they still count.
    expect((await effects("rolling", "hours", null, "forward")).set).toEqual(
      none,
    );
    // A Leave year's stop on the way in, and these on the way out.
    await counts(leaveYear);
    await adjusts(worker, typeId, 1);
    expect((await effects("rolling")).set.adjustments).toBe(1);
    await counts(rolling);
    expect((await effects("leaveYear")).set).toEqual(stops);
  });

  it("names the units kept when a Type stays per Occasion in another", async () => {
    const { typeId, effects, counts } = await typeIn("BJ", occasion());
    expect((await effects("occasion", "hours")).set).toEqual(none);
    const worker = await workerIn("BJ");
    await takes(worker, typeId, ["2026-07-06"], { date });
    await counts(
      occasion({
        unit: "weeks",
        gives: { allowance: 1, deadline: null, mostBlocks: null },
      }),
    );
    await takes(worker, typeId, ["2026-07-13", "2026-07-19"], {
      date: "2026-06-06",
    });

    expect((await effects("occasion", "hours")).set).toEqual({
      ...none,
      keptUnits: ["days", "weeks"],
    });
    expect((await effects("occasion", "calendarDays")).set).toEqual({
      ...none,
      keptUnits: ["days", "weeks"],
    });
    expect((await effects("occasion", "days")).set).toEqual({
      ...none,
      keptUnits: ["weeks"],
    });
    expect((await effects("occasion", "weeks")).set).toEqual(none);
  });

  it("reaches only Workers whose own Account's Policy leaves the Type alone, and a Policy not added yet", async () => {
    const { typeId, effects } = await typeIn("BW", occasion());
    const accounts = [
      "01KH0000000000000000AC0001",
      "01KH0000000000000000AC0002",
    ];
    await owner
      .insertInto("accountCopies")
      .values(
        accounts.map((id, index) => ({
          id,
          name: `Account ${index}`,
          country: "GB" as const,
          archived: false,
          version: 1,
        })),
      )
      .execute();
    for (const accountId of accounts) {
      const worker = await workerIn("BW");
      await owner
        .updateTable("workerCopies")
        .set({ accountId })
        .where("id", "=", worker.id)
        .execute();
      await takes(worker, typeId, ["2026-07-06"], { date });
    }

    expect((await effects("none")).set.noMore).toBe(2);
    expect((await effects("none", "days", accounts[0]!)).set.noMore).toBe(1);

    const own = await policies.addPolicy({
      country: "BW",
      region: null,
      accountId: accounts[0]!,
    });
    if (!own.ok) throw new Error("Refused");
    await policies.setPolicyType(
      own.value.id,
      typeId,
      settings(occasion()),
      setUpDay,
    );
    expect((await effects("none")).set.noMore).toBe(1);
    // Handed back, the Account's counts as its Country's does.
    expect((await effects("none", "days", accounts[0]!)).clear).toEqual(none);
  });
});

describe("changing how a Type counts, and back", () => {
  it.each([
    ["per Leave year", "GH" as const, leaveYear],
    ["per Rolling period run the other way", "GM" as const, rolling],
    ["not at all", "GN" as const, doesNotCount],
  ])(
    "from %s to a forward Rolling period counts what's there at once, then restores it",
    async (_how, country, counting) => {
      const { typeId, counts } = await typeIn(country, counting);
      const worker = await workerIn(country);
      await takes(worker, typeId, ["2026-06-08", "2026-06-09"]);
      await takes(worker, typeId, ["2027-07-05"]);
      if (counting.per === "leaveYear") await adjusts(worker, typeId, 2);
      const before = await figuresOf(worker, typeId);

      await counts(forward);
      expect((await figuresOf(worker, typeId)).rolling).toMatchObject([
        {
          runs: "forward",
          left: 3,
          period: { start: "2026-06-08", end: "2027-06-07" },
          later: [{ start: "2027-07-05", end: "2028-07-04", left: 4 }],
        },
      ]);

      await counts(counting);
      expect(await figuresOf(worker, typeId)).toEqual(before);
    },
  );

  it.each([
    ["per Leave year", "CF" as const, leaveYear],
    ["per Rolling period", "CG" as const, rolling],
    ["per forward Rolling period", "DZ" as const, forward],
    ["not at all", "CI" as const, doesNotCount],
  ])(
    "to per Occasion from %s counts what's there against nothing, then restores it",
    async (_how, country, counting) => {
      const { typeId, counts } = await typeIn(country, counting);
      const worker = await workerIn(country);
      await takes(worker, typeId, ["2026-06-08", "2026-06-09"]);
      if (counting.per === "leaveYear") await adjusts(worker, typeId, 2);
      if (counting.per === "rolling") await dates(worker.id, typeId, date);
      const before = await figuresOf(worker, typeId);

      await counts(occasion());
      const changed = await figuresOf(worker, typeId);
      expect(changed).toMatchObject({
        balances: [],
        rolling: [],
        occasions: [],
        offered: { uncounted: { amount: 2, unit: "days" } },
        adjustments: before.adjustments.map((one) => ({
          id: one.id,
          counts: false,
        })),
      });

      await counts(counting);
      expect(await figuresOf(worker, typeId)).toEqual(before);
    },
  );

  it.each([
    ["per Leave year", "CM" as const, leaveYear],
    ["per Rolling period", "DJ" as const, rolling],
    ["per forward Rolling period", "GA" as const, forward],
    ["not at all", "ER" as const, doesNotCount],
    ["withdrawn", "ET" as const, undefined],
  ])(
    "from per Occasion to %s keeps what's there against it alone, taking no more, then restores it",
    async (_how, country, counting) => {
      const { typeId, counts, withdrawn } = await typeIn(country, occasion());
      const worker = await workerIn(country);
      const { occasionId } = await takes(
        worker,
        typeId,
        ["2026-06-08", "2026-06-09"],
        { date },
      );
      const before = await figuresOf(worker, typeId);
      expect(before.occasions[0]!.rows).toMatchObject([
        { awaiting: 2, left: 1 },
      ]);

      await (counting ? counts(counting) : withdrawn());
      const changed = await figuresOf(worker, typeId);
      expect(changed.occasions[0]!.rows).toEqual([
        { ...before.occasions[0]!.rows[0]!, takesNoMore: true },
      ]);
      expect(changed.offered?.occasion).toBeUndefined();
      for (const { awaiting } of changed.balances) expect(awaiting).toBe(0);
      expect(
        (
          await approver.addTimeOff(
            {
              workerId: worker.id,
              typeId,
              firstDay: "2026-07-06",
              lastDay: "2026-07-06",
              startsAfternoon: false,
              endsMorning: false,
              occasionId: occasionId!,
            },
            today,
          )
        ).ok,
      ).toBe(false);

      await counts(occasion());
      expect(await figuresOf(worker, typeId)).toEqual(before);
    },
  );
});
