// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { unlimited } from "../lib/policies.ts";
import { leaveYearPolicies } from "../test/leave-year-policies.ts";
import { extendCarryOver } from "./carry-over-extensions.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Days carried that an Administrator extended, in the Carry-over they passed
// into, before sickness recorded late has it fixed again (ADR 0125).

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const { db, owner, received, annual, typeNamed, policyAt, set, entitled } =
  await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });
const timeOff = createTimeOffData(db, alice, memoryPublisher());

beforeAll(async () => {
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
});

/**
 * A Worker in `country` whose 20 days from 2026 passed out of 2027 to use by
 * 30 June 2028, with Sickness protecting for `expiryMonths`.
 */
async function passedOnIn(country: Country, expiryMonths: number) {
  const typeId = await typeNamed(`Annual leave ${country}`);
  const sickness = await typeNamed(`Sickness ${country}`);
  const policy = await policyAt(country);
  await set(policy, sickness, {
    approval: false,
    backdating: "unlimited",
    counting: { per: "none" },
  });
  await set(
    policy,
    typeId,
    annual({
      accrual: "monthly",
      canBeTaken: "nextYear",
      carryOver: {
        tiers: [{ cap: unlimited, expiryMonths: 18 }],
        deficitCarries: false,
        protectedBy: [{ typeId: sickness, expiryMonths }],
      },
    }),
  );
  const { id: workerId } = await received(country);
  await makeCarryOvers(db, "2027-01-01");
  await makeCarryOvers(db, "2028-01-01");

  const out = async (year: number) =>
    (await readCarryOvers(db, [workerId])).find(
      (carryOver) =>
        carryOver.typeId === typeId &&
        carryOver.yearFirstDay === `${year}-01-01`,
    )!;
  const partsOut = async (year: number) =>
    ((await out(year)).parts ?? [])
      .filter(({ days }) => days > 0)
      .map(({ protectorTypeId, passing, useBy, days, extendedBy }) => ({
        kept: protectorTypeId === null ? "carried" : "protected",
        passing,
        useBy,
        days,
        ...(extendedBy && { extendedBy }),
      }));

  return {
    partsOut,
    /** Extends by 365 days those out of 2027 that pass through, or that it protected. */
    async extend(which: "passing" | "protected") {
      const { id, parts } = await out(2027);
      const part = parts!.find(
        ({ passing }) => passing === (which === "passing"),
      )!;
      const extended = await extendCarryOver(db, alice, {
        workerId,
        typeId,
        carryOverId: id,
        part: { tier: null, partId: part.partId! },
        extensionDays: 365,
        reason: "Long illness",
      });
      if (!extended.ok) throw new Error(`Refused: ${JSON.stringify(extended)}`);
    },
    /** What 2027 says of its use of the days carried into it. */
    use2027: async () =>
      (await entitled(workerId, typeId, 2027, "2028-03-01"))?.uses?.[0],
    /** Records sickness in 2027, late, on `on`: 5 Working days unless said. */
    async sick(on: string, firstDay = "2027-03-01", lastDay = "2027-03-05") {
      const added = await timeOff.addTimeOff(
        {
          workerId,
          typeId: sickness,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
        },
        on,
        { recording: { roles: asWorkforceManager } },
      );
      if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
      return () => timeOff.cancelTimeOff({ id: added.value.id, workerId }, on);
    },
  };
}

const allExtended = {
  kept: "carried",
  passing: true,
  useBy: "2029-06-30",
  days: 20,
  extendedBy: 365,
};

/** As `passedOnIn`, those 20 days then extended to 30 June 2029. */
async function extendedIn(...asked: Parameters<typeof passedOnIn>) {
  const worker = await passedOnIn(...asked);
  await worker.extend("passing");
  return worker;
}

describe("Extended days carried, as late sickness has their Carry-over fixed again", () => {
  it("keep their extended date where protecting them would give an earlier one", async () => {
    const { partsOut, sick, use2027 } = await extendedIn("FI", 12);
    expect(await partsOut(2027)).toEqual([allExtended]);

    await sick("2028-02-01");

    expect(await partsOut(2027)).toEqual([allExtended]);
    // Nor does the Leave year that closed say it protected them.
    expect(await use2027()).toMatchObject({ unused: 20 });
    expect(await use2027()).not.toHaveProperty("protected");
  });

  it("are protected where that gives a later date, the rest keeping theirs, and come back as the sickness is withdrawn", async () => {
    const { partsOut, sick, use2027 } = await extendedIn("IS", 24);

    const withdraw = await sick("2028-02-01");

    expect(await partsOut(2027)).toEqual([
      { ...allExtended, days: 15 },
      { kept: "protected", passing: false, useBy: "2029-12-31", days: 5 },
    ]);
    expect(await use2027()).toMatchObject({ unused: 20, protected: 5 });

    expect(await withdraw()).toMatchObject({ ok: true });
    expect(await partsOut(2027)).toEqual([allExtended]);
  });

  it("pass on with their extended date into the Carry-over after", async () => {
    const { partsOut, sick } = await extendedIn("BE", 12);
    await makeCarryOvers(db, "2029-01-01");
    const passedOn = {
      kept: "carried",
      passing: true,
      useBy: "2029-06-30",
      days: 20,
    };
    expect(await partsOut(2028)).toContainEqual(passedOn);

    await sick("2029-02-01");

    expect(await partsOut(2027)).toEqual([allExtended]);
    expect(await partsOut(2028)).toContainEqual(passedOn);
    expect((await partsOut(2028)).map(({ kept }) => kept)).not.toContain(
      "protected",
    );
  });
});

describe("Days extended once late sickness has protected some of them", () => {
  it("leave the Leave year that closed saying what its Carry-over still holds", async () => {
    const { partsOut, extend, sick, use2027 } = await passedOnIn("FR", 12);
    await sick("2028-02-01");
    const before = await use2027();
    expect(before).toMatchObject({ unused: 20, protected: 5 });

    await extend("passing");

    expect(await partsOut(2027)).toEqual([
      { ...allExtended, days: 15 },
      { kept: "protected", passing: false, useBy: "2028-12-31", days: 5 },
    ]);
    expect(await use2027()).toEqual(before);
  });

  it("stay Protected where that part was extended to last longer still", async () => {
    const { partsOut, extend, sick, use2027 } = await passedOnIn("DE", 12);
    await sick("2028-02-01");
    await extend("passing");
    await extend("protected");

    await sick("2028-02-02", "2027-03-08", "2027-03-08");

    expect(await partsOut(2027)).toEqual([
      { ...allExtended, days: 14 },
      {
        kept: "protected",
        passing: false,
        useBy: "2029-12-31",
        days: 6,
        extendedBy: 365,
      },
    ]);
    expect(await use2027()).toMatchObject({ unused: 20, protected: 6 });
  });
});
