// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import type { CarryOverExpiringEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import { extendCarryOver } from "./carry-over-extensions.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import type { TierNumber } from "../lib/policies.ts";
import { setUpDay } from "../test/set-up-day.ts";

// An Administrator extends a Tier part's use-by date by hand (ADR 0088),
// as Austria's Karenz needs. Urlaub: 25 days a Leave year from 1 January,
// up to 5 days carried for 6 months, then up to 10 for 24 months, under
// the Default Policy. Carry-overs are made on 5 January.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Took 10 days in 2026: 15 left, 10 in the second Tier, 5 in the first. */
const jonas = worker("Jonas Weber");
/** As Jonas, his first Tier extended past the end of 2027. */
const lena = worker("Lena Hoffmann");

let urlaub: { id: string };

/** Records whole days of Urlaub, failing the case if refused. */
async function records(who: { id: string }, firstDay: string, lastDay: string) {
  const added = await timeOff.addTimeOff(
    {
      workerId: who.id,
      typeId: urlaub.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    firstDay,
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** The Worker's Carry-over of Urlaub out of the Leave year starting in `year`. */
const carryOverOut = async (who: { id: string }, year: number) =>
  (await readCarryOvers(db, [who.id])).find(
    (carryOver) =>
      carryOver.typeId === urlaub.id &&
      carryOver.yearFirstDay === `${year}-01-01`,
  )!;

/** Extends `who`'s Carry-over out of 2026's Tier part by `extensionDays`, failing the case if refused. */
async function extended(
  who: { id: string },
  tier: TierNumber,
  extensionDays: number,
) {
  const made = await extendCarryOver(db, alice, {
    workerId: who.id,
    typeId: urlaub.id,
    carryOverId: (await carryOverOut(who, 2026)).id,
    part: { tier, partId: null },
    extensionDays,
    reason: "Karenz",
  });
  if (!made.ok) throw new Error(`Refused: ${JSON.stringify(made)}`);
}

/** The reminders in the outbox of `who`. */
const remindersOf = async (who: { id: string }) =>
  (
    await owner
      .selectFrom("outbox")
      .select("detail")
      .where("detailType", "=", "Carry-over expiring")
      .execute()
  )
    .map(({ detail }) => detail as CarryOverExpiringEvent["detail"])
    .filter(({ workerId }) => workerId === who.id);

beforeAll(async () => {
  const { id: defaultPolicy } = await policies.defaultPolicy();
  const added = await policies.addType({ name: "Urlaub", family: "leave" });
  if (!added.ok) throw new Error("Refused");
  urlaub = added.value;
  const set = await policies.setPolicyType(
    defaultPolicy,
    urlaub.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [
            { cap: 5, expiryMonths: 6 },
            { cap: 10, expiryMonths: 24 },
          ],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    setUpDay,
  );
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await records(jonas, "2026-08-03", "2026-08-14");
  await records(lena, "2026-08-03", "2026-08-14");
  await makeCarryOvers(db, "2027-01-05");
});

describe("Extending a Tier part's use-by date", () => {
  it("moves the first Tier's date, and reminds 28 days before the new one, not the old", async () => {
    await extended(jonas, 1, 56);

    const carryOver = await carryOverOut(jonas, 2026);
    expect(carryOver).toMatchObject({
      extendedBy: 56,
      extensions: [
        { tier: 1, extensionDays: 56, reason: "Karenz", madeBy: alice },
      ],
    });
    await remindCarryOvers(db, "2027-06-10");
    expect(await remindersOf(jonas)).toEqual([]);
    await remindCarryOvers(db, "2027-08-01");
    expect(await remindersOf(jonas)).toEqual([
      expect.objectContaining({ unusedDays: 5, lastDay: "2027-08-25" }),
    ]);
  });

  it("holds each extension in the Carry-over's History, by whoever made it, with its reason", async () => {
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: (await carryOverOut(jonas, 2026)).id,
    });

    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: alice,
      reason: "Karenz",
      before: { extensions: [] },
      after: {
        extensions: [{ tier: 1, partId: null, extensionDays: 56 }],
      },
    });
  });

  it("refuses shortening a date, and another Worker's Carry-over", async () => {
    const carryOverId = (await carryOverOut(jonas, 2026)).id;
    const extending = (extensionDays: number) =>
      extendCarryOver(db, alice, {
        workerId: jonas.id,
        typeId: urlaub.id,
        carryOverId,
        part: { tier: 1, partId: null },
        extensionDays,
        reason: "Karenz",
      });
    expect(await extending(-7)).toEqual({ ok: false, failure: "nothing" });
    expect(
      await extendCarryOver(db, alice, {
        workerId: lena.id,
        typeId: urlaub.id,
        carryOverId,
        part: { tier: 1, partId: null },
        extensionDays: 7,
        reason: "Karenz",
      }),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("reminds again 28 days before the new date, when extended after its reminder", async () => {
    // Reminded of 25 August by the first case; 14 days more, 8 September.
    await extended(jonas, 1, 14);
    await owner.deleteFrom("outbox").execute();

    await remindCarryOvers(db, "2027-08-11");
    expect(await remindersOf(jonas)).toEqual([
      expect.objectContaining({ unusedDays: 5, lastDay: "2027-09-08" }),
    ]);
    await remindCarryOvers(db, "2027-08-12");
    expect(await remindersOf(jonas)).toHaveLength(1);
  });

  it("passes days extended past the year's end into the next Carry-over with their new date, and takes no more once it's fixed", async () => {
    // 30 June 2027 and 183 days: 30 December 2027; and 2 more, 1 January 2028.
    await extended(lena, 1, 185);
    await makeCarryOvers(db, "2028-01-05");

    const parts = (await carryOverOut(lena, 2027)).parts ?? [];
    expect(
      parts
        .filter(({ passing }) => passing)
        .map(({ useBy, days, carriedFrom }) => ({ useBy, days, carriedFrom })),
    ).toEqual([
      { useBy: "2028-12-31", days: 10, carriedFrom: "2026-01-01" },
      { useBy: "2028-01-01", days: 5, carriedFrom: "2026-01-01" },
    ]);
    // Its year has ended, and its next Carry-over is fixed.
    expect(
      await extendCarryOver(db, alice, {
        workerId: lena.id,
        typeId: urlaub.id,
        carryOverId: (await carryOverOut(lena, 2026)).id,
        part: { tier: 1, partId: null },
        extensionDays: 7,
        reason: "Karenz",
      }),
    ).toEqual({ ok: false, failure: "yearClosed" });
  });
});
