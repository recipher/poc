// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { CountryYearSnapshotEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededCountryYears } from "../../db/seeded-holiday-country-years.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// A Carry-over keeps its year's Floating Holidays (ADR 0078, ADR 0073):
// made by the Effective Policy of the day it's made, read by the closed
// year's Entitlement, re-used when it's fixed again and recounted, by the
// stored setting, only for a new Start date or Leaving date. Everyone's
// Leave year runs from 1 January under the Default Policy, with 20 days of
// Annual leave, up to 30 carrying for good; Great Britain's Holidays float
// into it. Carry-overs out of 2026 are made on 5 January 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
// In England, Wales and Scotland.
const oliver = worker("Oliver Bennett");
const hannah = worker("Hannah Price");
const callum = worker("Callum Reid");
// In South Africa, whose Holidays are Fixed when 2026 closes.
const thandiwe = worker("Thandiwe Nkosi");

/** The day the Carry-overs out of 2026 are made. */
const madeOn = "2027-01-05";
/** A day after, when the changes come. */
const today = "2027-01-11";

const settings = (allowance: number): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance,
    carryOver: {
      tiers: [{ cap: 30, expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

let annual: { id: string };
let lieu: { id: string };
let gb: string;
let za: string;

/** The Worker's Carry-over of `typeId` out of 2026. */
async function carryOverOf(workerId: string, typeId = annual.id) {
  const carried = await readCarryOvers(db, [workerId]);
  return carried.find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === "2026-12-31",
  )!;
}

/** The Changes to the Carry-over with `id`, oldest first. */
async function changesOf(id: string) {
  return (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();
}

/** The Worker's Entitlement of Annual leave in 2026, as My time off reads it. */
async function entitlement2026(workerId: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/2026`),
    { workerId, year: "2026", path: "/my-time-off" },
  );
  return view.balances.find(
    ({ year, type }) => year === 2026 && type.id === annual.id,
  )!.entitlement;
}

/** A `Worker changed` Event for `who`, as Worker publishes it, at `version`. */
const workerChanged = (
  who: (typeof seededWorkers)[number],
  version: number,
  changed: { startDate?: string },
) => ({
  source: "poc.worker" as const,
  detailType: "Worker changed" as const,
  detail: {
    id: `01KH0000000000000000000E${String(version).padStart(2, "0")}`,
    by: alice,
    worker: {
      id: who.id,
      name: who.name,
      role: who.role,
      location: who.location,
      status: who.status,
      email: who.email,
      country: who.country,
      region: who.region ?? null,
      startDate: who.startDate,
      leavingDate: who.leavingDate ?? null,
      accountId: who.accountId ?? null,
      payGroupId: null,
      archived: false,
      version,
      updatedAt: "2027-01-11T10:00:00.000Z",
      updatedBy: alice,
      ...changed,
    },
  },
});

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  const other = await policies.addType({
    name: "Time off in lieu",
    family: "leave",
  });
  if (!added.ok || !other.ok) throw new Error("A Type was refused");
  annual = added.value;
  lieu = other.value;
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, annual.id, settings(20), setUpDay);
  await policies.setPolicyType(id, lieu.id, settings(0), setUpDay);
  const britain = await policies.addPolicy({
    country: "GB",
    region: null,
    accountId: null,
  });
  const southAfrica = await policies.addPolicy({
    country: "ZA",
    region: null,
    accountId: null,
  });
  if (!britain.ok || !southAfrica.ok) throw new Error("A Policy was refused");
  gb = britain.value.id;
  za = southAfrica.value.id;
  const floating = await policies.setHolidays(
    gb,
    { kind: "floating", typeId: annual.id },
    "2026-06-15",
  );
  if (!floating.ok) throw new Error("Floating was refused");
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await makeCarryOvers(db, madeOn);
});

describe("A Carry-over's Floating Holidays", () => {
  it("are stored beside the Allowance when it's made, by the Effective Policy that day", async () => {
    // England's 8 Holidays on a weekday in 2026, Scotland's 10, all left
    // and all carried.
    expect(await carryOverOf(oliver.id)).toMatchObject({
      allowance: 20,
      floatingHolidays: 8,
      leftOver: 28,
      days: 28,
    });
    expect(await carryOverOf(callum.id)).toMatchObject({
      allowance: 20,
      floatingHolidays: 10,
      leftOver: 30,
      days: 30,
    });
    // None for a Type they don't float into, or a Worker whose are Fixed.
    expect(await carryOverOf(oliver.id, lieu.id)).not.toHaveProperty(
      "floatingHolidays",
    );
    expect(await carryOverOf(thandiwe.id)).not.toHaveProperty(
      "floatingHolidays",
    );
    expect(await carryOverOf(thandiwe.id)).toMatchObject({
      leftOver: 20,
      days: 20,
    });
  });

  it("are in its added Change", async () => {
    const { id } = await carryOverOf(oliver.id);
    expect((await changesOf(id))[0]).toEqual(
      expect.objectContaining({
        kind: "added",
        by: SYSTEM,
        after: expect.objectContaining({ allowance: 20, floatingHolidays: 8 }),
      }),
    );
  });

  it("are stored in a nullable column, null for Fixed, read as none", async () => {
    const { rows } = await sql<{ floatingHolidays: string | null }>`
      select floating_holidays from carry_overs
      where worker_id = ${thandiwe.id} and type_id = ${annual.id}
    `.execute(owner);
    expect(rows).toEqual([{ floatingHolidays: null }]);
  });

  it("are what the closed year's Entitlement reads, whichever way the Policy switches after", async () => {
    await policies.setHolidays(gb, { kind: "fixed" }, today);
    await policies.setHolidays(
      za,
      { kind: "floating", typeId: annual.id },
      today,
    );

    expect(await entitlement2026(oliver.id)).toMatchObject({
      allowance: 20,
      days: 28,
      floatingHolidays: 8,
    });
    const south = await entitlement2026(thandiwe.id);
    expect(south).toMatchObject({ allowance: 20, days: 20 });
    expect(south).not.toHaveProperty("floatingHolidays");
    expect(await carryOverOf(oliver.id)).toMatchObject({
      floatingHolidays: 8,
      leftOver: 28,
    });
  });

  it("aren't reached by a Holiday added to the closed year's Country-year", async () => {
    const gb2026 = seededCountryYears.find(
      ({ country, year }) => country === "GB" && year === 2026,
    )!;
    const added: CountryYearSnapshotEvent = {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: "01KH0000000000000000000F01",
        country: "GB",
        year: 2026,
        version: 1,
        holidays: [
          ...gb2026.holidays,
          { name: "A Royal Occasion", date: "2026-09-14", regions: [] },
        ],
      },
    };
    const before = await carryOverOf(oliver.id);

    await receive(db, added, today);

    expect(await carryOverOf(oliver.id)).toEqual(before);
    expect(await entitlement2026(oliver.id)).toMatchObject({
      days: 28,
      floatingHolidays: 8,
    });
  });

  it("are re-used when Time off in the closed year fixes it again", async () => {
    const added = await createTimeOffData(
      db,
      oliver,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: oliver.id,
        typeId: annual.id,
        firstDay: "2026-11-02",
        lastDay: "2026-11-02",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);

    expect(await carryOverOf(oliver.id)).toMatchObject({
      floatingHolidays: 8,
      leftOver: 27,
      days: 27,
    });
  });

  it("are counted again for a new Start date, from the Holidays held, because they were stored Floating", async () => {
    const before = await carryOverOf(hannah.id);
    expect(before).toMatchObject({ floatingHolidays: 8, leftOver: 28 });

    // From 1 July: 184 of 365 days, 10.08 of 20 rounded up to 10.5; and
    // Wales's 31 August, the Royal Occasion, Christmas and Boxing Day's
    // Monday.
    await receive(
      db,
      workerChanged(hannah, 2, { startDate: "2026-07-01" }),
      today,
    );

    expect(await carryOverOf(hannah.id)).toEqual({
      ...before,
      floatingHolidays: 4,
      leftOver: 14.5,
      days: 14.5,
    });
    expect((await changesOf(before.id))[1]).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: SYSTEM,
        reason: "Start date changed",
        before: { floatingHolidays: 8, leftOver: 28, days: 28 },
        after: { floatingHolidays: 4, leftOver: 14.5, days: 14.5 },
      }),
    );
  });

  it("stay none for a new Start date where they were stored Fixed, though the Policy floats them now", async () => {
    await receive(
      db,
      workerChanged(thandiwe, 2, { startDate: "2026-07-01" }),
      today,
    );

    const fixed = await carryOverOf(thandiwe.id);
    expect(fixed).toMatchObject({ leftOver: 10.5, days: 10.5 });
    expect(fixed).not.toHaveProperty("floatingHolidays");
  });
});
