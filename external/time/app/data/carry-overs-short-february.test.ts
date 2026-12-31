// @vitest-environment node
import type { WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { ordinaryUseByOf } from "../lib/carry-overs.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import {
  type CarryOverRule,
  noCarryOver,
  type PerLeaveYear,
  unlimited,
} from "../lib/policies.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { leaveYearFixtures, upTo } from "../test/leave-year-fixtures.ts";
import { extendCarryOver } from "./carry-over-extensions.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Days carried on a 28 February that starts a Leave year only because that
// year has no 29th, for a whole number of years (ADR 0104).

const {
  db,
  owner,
  alice,
  policies,
  time,
  counted,
  movesTo,
  announced,
  hired,
  timeOffOf,
  asks,
  carryOversOf,
} = await leaveYearFixtures();

const byStart = (months = 0): LeaveYear => ({ from: "startDate", months });

beforeEach(async () => {
  await sql`
    truncate carry_overs, policy_type_counting_since,
      worker_type_counting_since, policy_types, outbox cascade
  `.execute(owner);
  await sql`update carry_over_go_live set go_live = '2024-06-01'`.execute(
    owner,
  );
  await sql`update worker_copies set archived = true`.execute(owner);
  await movesTo(byStart());
});

async function corrected(worker: WorkerRecord, startDate: string, on: string) {
  worker.version += 1;
  worker.startDate = startDate;
  await announced({ ...worker }, on);
}

const outOn = async (worker: WorkerRecord, typeId: string, anchor: string) =>
  (await carryOversOf(worker, typeId)).find(
    (carryOver) => carryOver.anchor === anchor,
  )!;

/** The use-by date of the days `worker` carried on each anchor day. */
const useByOn = async (worker: WorkerRecord, typeId: string) =>
  Object.fromEntries(
    (await carryOversOf(worker, typeId)).map((carryOver) => [
      carryOver.anchor,
      ordinaryUseByOf(carryOver),
    ]),
  );

/** The parts of the Carry-over on `anchor` that hold days. */
const partsOn = async (worker: WorkerRecord, typeId: string, anchor: string) =>
  ((await outOn(worker, typeId, anchor)).parts ?? [])
    .filter(({ days }) => days > 0)
    .map(({ protectorTypeId, passing, tier, useBy, days, carriedFrom }) => ({
      of: tier
        ? "second Tier"
        : `${protectorTypeId === null ? "carried" : "Protected"}${passing ? `, passing from ${carriedFrom}` : ""}`,
      useBy,
      days,
    }));

async function balanceIn(
  worker: WorkerRecord,
  typeId: string,
  year: number,
  today: string,
) {
  const timeOff = timeOffOf(worker);
  const found = (await timeOff.workerPolicy(worker.id))!;
  const read = await readWorkerYear(
    { time, timeOff, policies },
    found,
    year,
    today,
  );
  return read!.view.balances.find(
    (balance) => balance.year === year && balance.type.id === typeId,
  )!;
}

const twoTiers = (first: number, second: number): CarryOverRule => ({
  tiers: [
    { cap: 5, expiryMonths: first },
    { cap: 3, expiryMonths: second },
  ],
  deficitCarries: false,
  protectedBy: [],
});

/** Records Time off for `worker` in a closed Leave year, as an Administrator may. */
async function records(
  worker: WorkerRecord,
  typeId: string,
  firstDay: string,
  lastDay: string,
) {
  const added = await createTimeOffData(
    db,
    alice,
    memoryPublisher(),
  ).addTimeOff(
    {
      workerId: worker.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2028-03-05",
    { recording: { roles: asWorkforceManager } },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** Extends a part of the days `worker` carried on `anchor`. */
async function extendsBy(
  worker: WorkerRecord,
  typeId: string,
  anchor: string,
  part: Parameters<typeof extendCarryOver>[2]["part"],
  extensionDays = 10,
) {
  const extended = await extendCarryOver(db, alice, {
    workerId: worker.id,
    typeId,
    carryOverId: (await outOn(worker, typeId, anchor)).id,
    part,
    extensionDays,
    reason: "Was away",
  });
  if (!extended.ok) throw new Error(`Refused: ${extended.failure}`);
}

/** Closes the Leave years ending from `from`, the job's first run, to `to`. */
async function closes(from: string, to: string) {
  await makeCarryOvers(db, from);
  await makeCarryOvers(db, to);
}

/** Stores every use-by date of 28 February 2028 as it was before: the 27th. */
async function asBefore() {
  for (const table of ["carry_over_tier_parts", "carry_over_protected_days"]) {
    await sql`
      update ${sql.table(table)} set use_by = '2028-02-27'
      where use_by = '2028-02-28'
    `.execute(owner);
  }
}

describe("Days carried for whole years from a Start date of 29 February", () => {
  it.each([
    { months: 12, on: "2027-02-28" },
    { months: 24, on: "2026-02-28" },
    { months: 36, on: "2025-02-28" },
  ])(
    "last to the Leave year's end on 28 February 2028, carried on $on for $months months",
    async ({ months, on }) => {
      const annual = await counted({ carryOver: upTo(5, months) });
      const ada = await hired("2024-02-29");
      await closes("2025-03-02", "2027-03-01");
      expect((await useByOn(ada, annual))[on]).toBe("2028-02-28");
    },
  );

  it("do in a second Tier too, and as Protected days", async () => {
    const sick = await counted({ carryOver: noCarryOver });
    const annual = await counted({
      carryOver: {
        ...twoTiers(3, 12),
        protectedBy: [{ typeId: sick, expiryMonths: 24 }],
      },
    });
    const ada = await hired("2024-02-29");
    await asks(ada, sick, "2025-06-02", "2025-06-06");
    await closes("2025-03-02", "2027-03-01");
    expect(await useByOn(ada, annual)).toMatchObject({
      "2026-02-28": "2026-05-27",
      "2027-02-28": "2027-05-27",
    });
    expect(await partsOn(ada, annual, "2026-02-28")).toEqual([
      { of: "Protected", useBy: "2028-02-28", days: 5 },
      { of: "second Tier", useBy: "2027-02-27", days: 3 },
    ]);
    expect(await partsOn(ada, annual, "2027-02-28")).toEqual([
      {
        of: "Protected, passing from 2025-02-28",
        useBy: "2028-02-28",
        days: 5,
      },
      { of: "second Tier", useBy: "2028-02-28", days: 3 },
    ]);
  });

  it("do where the Leave year starts months after the Start date", async () => {
    await movesTo(byStart(6));
    const annual = await counted({ carryOver: upTo(5, 12) });
    const ada = await hired("2026-08-31");
    await closes("2025-03-02", "2027-03-01");
    expect(await useByOn(ada, annual)).toEqual({ "2027-02-28": "2028-02-28" });
  });

  it("are forecast to last as long as their Carry-over then says", async () => {
    const annual = await counted({ carryOver: twoTiers(12, 24) });
    const ada = await hired("2024-02-29");
    const forecast = (await balanceIn(ada, annual, 2026, "2027-02-10")).yearEnd;
    await closes("2025-03-02", "2027-03-01");
    const ended = (await balanceIn(ada, annual, 2026, "2027-03-01")).yearEnd;
    expect(ended).toMatchObject({
      expiryDate: "2028-02-28",
      tiers: [{ expiryDate: "2028-02-28" }, { expiryDate: "2029-02-27" }],
    });
    expect(forecast).toMatchObject({
      expiryDate: ended!.expiryDate,
      tiers: ended!.tiers!.map(({ expiryDate }) => ({ expiryDate })),
    });
  });
});

describe("Days carried where the next Leave year always starts on the day", () => {
  it.each([
    { startDate: "2024-02-28", on: "02-28", lastTo: "2028-02-27" },
    { startDate: "2024-03-01", on: "03-01", lastTo: "2028-02-29" },
  ])(
    "last as they did, from a Start date of $startDate",
    async ({ startDate, on, lastTo }) => {
      const types = await Promise.all(
        [12, 24, 36].map((months) => counted({ carryOver: upTo(5, months) })),
      );
      const ada = await hired(startDate);
      await closes("2025-03-02", "2027-03-02");
      const [one, two, three] = await Promise.all(
        types.map((typeId) => useByOn(ada, typeId)),
      );
      expect(one![`2027-${on}`]).toBe(lastTo);
      expect(two![`2026-${on}`]).toBe(lastTo);
      expect(three![`2025-${on}`]).toBe(lastTo);
    },
  );
});

/** A Type taken from the next Leave year, all of it carried for 24 months, that Sickness protects. */
async function takenNextYear(more: Partial<PerLeaveYear> = {}) {
  const sick = await counted({ carryOver: noCarryOver });
  const annual = await counted({
    accrual: "monthly",
    canBeTaken: "nextYear",
    carryOver: {
      tiers: [{ cap: unlimited, expiryMonths: 24 }],
      deficitCarries: false,
      protectedBy: [{ typeId: sick, expiryMonths: 24 }],
    },
    ...more,
  });
  return { sick, annual };
}

describe("Protecting days that lapse with the Leave year ending 28 February 2028", () => {
  it("keeps those carried on 28 February 2026 that sickness in it covered", async () => {
    await sql`update carry_over_go_live set go_live = '2026-02-01'`.execute(
      owner,
    );
    const { sick, annual } = await takenNextYear();
    const ada = await hired("2024-02-29");
    await asks(ada, sick, "2027-06-07", "2027-06-11");
    await closes("2026-03-01", "2028-02-29");
    expect(await useByOn(ada, annual)).toMatchObject({
      "2026-02-28": "2028-02-28",
    });
    expect(await partsOn(ada, annual, "2028-02-29")).toContainEqual({
      of: "Protected",
      useBy: "2030-02-27",
      days: 5,
    });
  });
});

describe("A Carry-over stored with the date from before", () => {
  async function storedBefore() {
    const annual = await counted({ carryOver: upTo(5, 24) });
    const ada = await hired("2024-02-29");
    // 22 of 25 days taken in the Leave year to 27 February 2026: 3 left.
    await asks(ada, annual, "2025-03-03", "2025-04-01");
    await closes("2025-03-02", "2027-03-01");
    await asBefore();
    return { annual, ada };
  }
  const old = {
    "2025-02-28": "2027-02-27",
    "2026-02-28": "2028-02-27",
    "2027-02-28": "2029-02-27",
  };

  it("reads the same, and still does once fixed again with nothing changed", async () => {
    const { annual, ada } = await storedBefore();
    expect(await useByOn(ada, annual)).toEqual(old);
    const before = await carryOversOf(ada, annual);
    // Another Type's Time off, which changes none of its days.
    const other = await counted({ carryOver: noCarryOver });
    await records(ada, other, "2025-06-02", "2025-06-03");
    expect(await carryOversOf(ada, annual)).toEqual(before);
  });

  it("has the new date once fixed again with a change, with its extension, reminder and days, on down the chain", async () => {
    const annual = await counted({ carryOver: upTo(5, 24) });
    const ada = await hired("2024-02-29");
    await asks(ada, annual, "2025-03-03", "2025-04-01");
    await closes("2025-03-02", "2026-03-02");
    await asBefore();
    await extendsBy(ada, annual, "2026-02-28", { tier: 1, partId: null });
    await makeCarryOvers(db, "2027-03-02");
    /** What each later Carry-over holds of them, passing on. */
    const passed = async () =>
      (await carryOversOf(ada, annual)).flatMap(({ parts = [] }) =>
        parts.filter(
          ({ passing, carriedFrom }) => passing && carriedFrom === "2025-02-28",
        ),
      );
    const [first] = await passed();
    expect(first).toMatchObject({ useBy: "2028-03-08", days: 3 });
    await extendsBy(ada, annual, "2027-02-28", {
      tier: null,
      partId: first!.partId!,
    });
    await makeCarryOvers(db, "2028-03-02");
    const before = await passed();
    expect(before).toMatchObject([
      { useBy: "2028-03-18", extendedBy: 10, days: 3 },
      { useBy: "2028-03-18", days: 3 },
    ]);
    const at = "2028-03-01T09:00:00.000Z";
    for (const table of [
      "carry_over_tier_parts",
      "carry_over_protected_days",
    ]) {
      await sql`update ${sql.table(table)} set reminded_at = ${at}`.execute(
        owner,
      );
    }

    // One more day of the Leave year they were left in taken: 2 left.
    await records(ada, annual, "2025-04-07", "2025-04-07");

    const fixed = await outOn(ada, annual, "2026-02-28");
    expect(fixed).toMatchObject({ days: 2, extendedBy: 10, remindedAt: at });
    expect(ordinaryUseByOf(fixed)).toBe("2028-03-09");
    expect(await passed()).toMatchObject(
      before.map(({ partId }) => ({
        partId,
        useBy: "2028-03-19",
        days: 2,
        remindedAt: at,
      })),
    );
  });

  it("isn't changed by another Type's Time off where Sickness covered days it passed on", async () => {
    await sql`update carry_over_go_live set go_live = '2026-02-01'`.execute(
      owner,
    );
    const { sick, annual } = await takenNextYear();
    const other = await counted({ carryOver: noCarryOver });
    const ada = await hired("2024-02-29");
    await asks(ada, sick, "2026-06-08", "2026-06-12");
    await makeCarryOvers(db, "2026-03-01");
    await asBefore();
    await makeCarryOvers(db, "2027-03-01");
    // As the end of that Leave year left them by the old date: all passed on.
    await sql`
      update carry_over_protected_days part
      set days = case when passing then 25 else 0 end
      from carry_overs where carry_overs.id = part.carry_over_id
        and carry_overs.type_id = ${annual} and anchor = '2027-02-28'
    `.execute(owner);
    const before = await partsOn(ada, annual, "2027-02-28");
    expect(before).toEqual([
      {
        of: "carried, passing from 2025-02-28",
        useBy: "2028-02-27",
        days: 25,
      },
    ]);
    await records(ada, other, "2026-07-06", "2026-07-06");
    expect(await partsOn(ada, annual, "2027-02-28")).toEqual(before);
  });

  it("corrects Protected days in place too, keeping their part", async () => {
    const sick = await counted({ carryOver: noCarryOver });
    const annual = await counted({
      carryOver: {
        ...noCarryOver,
        protectedBy: [{ typeId: sick, expiryMonths: 24 }],
      },
    });
    const ada = await hired("2024-02-29");
    await asks(ada, sick, "2025-06-02", "2025-06-06");
    await closes("2025-03-02", "2027-03-01");
    await asBefore();
    const idsOn = async (anchor: string) =>
      (await outOn(ada, annual, anchor)).parts!.map(({ partId }) => partId);
    const before = [await idsOn("2026-02-28"), await idsOn("2027-02-28")];

    await records(ada, sick, "2025-06-09", "2025-06-09");

    expect(await partsOn(ada, annual, "2026-02-28")).toEqual([
      { of: "Protected", useBy: "2028-02-28", days: 6 },
    ]);
    expect(await partsOn(ada, annual, "2027-02-28")).toEqual([
      {
        of: "Protected, passing from 2025-02-28",
        useBy: "2028-02-28",
        days: 6,
      },
    ]);
    expect([await idsOn("2026-02-28"), await idsOn("2027-02-28")]).toEqual(
      before,
    );
  });
});

describe("Correcting a Start date onto or off 29 February", () => {
  it("redraws the dates by the Leave years it gives, extensions kept", async () => {
    const annual = await counted({ carryOver: upTo(5, 24) });
    const ada = await hired("2024-02-28");
    await closes("2025-03-02", "2026-03-02");
    await extendsBy(ada, annual, "2026-02-28", { tier: 1, partId: null });
    await makeCarryOvers(db, "2027-03-01");
    const passing = async () =>
      (await partsOn(ada, annual, "2027-02-28")).map(({ useBy }) => useBy);
    const [onThe28th, after] = ["2028-03-08", "2028-03-09"];
    expect((await useByOn(ada, annual))["2026-02-28"]).toBe(onThe28th);
    expect(await passing()).toEqual([onThe28th]);

    await corrected(ada, "2024-02-29", "2027-03-10");
    expect((await useByOn(ada, annual))["2026-02-28"]).toBe(after);
    expect(await passing()).toEqual([after]);

    await corrected(ada, "2024-02-28", "2027-03-11");
    expect((await useByOn(ada, annual))["2026-02-28"]).toBe(onThe28th);
    expect(await passing()).toEqual([onThe28th]);
  });
});

describe("Two Tiers' days passing on, to dates a correction makes the same", () => {
  /** The first Tier's 5 extended to 28 February 2028, the second's 3 to use by the 27th. */
  async function passingApart(startDate: string) {
    const annual = await counted({ carryOver: twoTiers(12, 24) });
    const ada = await hired(startDate);
    await closes("2025-03-02", "2026-03-02");
    await asBefore();
    await extendsBy(ada, annual, "2026-02-28", { tier: 1, partId: null }, 366);
    await makeCarryOvers(db, "2027-03-01");
    expect(await fromBefore(ada, annual)).toEqual([
      { useBy: "2028-02-28", days: 5 },
      { useBy: "2028-02-27", days: 3 },
    ]);
    return { annual, ada };
  }
  const fromBefore = async (ada: WorkerRecord, annual: string) =>
    (await partsOn(ada, annual, "2027-02-28"))
      .filter(({ of }) => of === "carried, passing from 2025-02-28")
      .map(({ useBy, days }) => ({ useBy, days }));

  it("are one part once fixed again, none lost", async () => {
    const { annual, ada } = await passingApart("2024-02-29");
    // 24 days taken, the 5 carried in that lapse first: 6 of 25 left, 3 in each Tier.
    await records(ada, annual, "2025-03-03", "2025-04-03");
    expect(await fromBefore(ada, annual)).toEqual([
      { useBy: "2028-02-28", days: 6 },
    ]);
  });

  it("are one part once a corrected Start date redraws them", async () => {
    const { annual, ada } = await passingApart("2024-02-28");
    await corrected(ada, "2024-02-29", "2027-03-10");
    expect(await fromBefore(ada, annual)).toEqual([
      { useBy: "2028-02-28", days: 8 },
    ]);
  });

  it("are one part from the start where an extension already made them the same", async () => {
    const annual = await counted({ carryOver: twoTiers(12, 24) });
    const ada = await hired("2024-02-28");
    await closes("2025-03-02", "2026-03-02");
    await extendsBy(ada, annual, "2026-02-28", { tier: 1, partId: null }, 365);
    await makeCarryOvers(db, "2027-03-01");
    expect(await fromBefore(ada, annual)).toEqual([
      { useBy: "2028-02-27", days: 8 },
    ]);
  });
});
