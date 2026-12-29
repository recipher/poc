import { testDb } from "@poc/db/testing";
import type { CountryYearSnapshotEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { seededCountryYears } from "../../db/seeded-holiday-country-years.ts";
import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { entitlementsPageData } from "./entitlements-page.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Floating Holidays (ADR 0078): under a Policy whose Holidays float, the
// named Type's Entitlement gains as many days as the Worker has Holidays
// in the Leave year, worked out when read from the Copies (ADR 0069).

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const today = "2026-06-15";

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
// In England, employed all 2026.
const oliver = worker("Oliver Bennett");
// In Scotland.
const callum = worker("Callum Reid");

let annual: { id: string };
let lieu: { id: string };

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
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
  for (const [typeId, allowance] of [
    [annual.id, 20],
    [lieu.id, 0],
  ] as const) {
    await policies.setPolicyType(
      id,
      typeId,
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance, carryOver: noCarryOver },
      },
      setUpDay,
    );
  }
  const gb = await policies.addPolicy({
    country: "GB",
    region: null,
    accountId: null,
  });
  if (!gb.ok) throw new Error("GB was refused");
  const set = await policies.setHolidays(
    gb.value.id,
    {
      kind: "floating",
      typeId: annual.id,
    },
    "2026-06-15",
  );
  if (!set.ok) throw new Error("Floating was refused");
});

/** The Entitlements Section's row for `name`. */
async function entitlementsRow(name: string) {
  const page = await entitlementsPageData(
    entitlements,
    policies,
    { query: name, page: 1, adjustments: 20, view: "entitlements" },
    today,
    (workerId, years) =>
      createTimeData(db).workingCalendarInput(workerId, years),
  );
  return page.rows.find((row) => row.name === name)!;
}

/** The Worker's Balances in the Leave year 2026, as My time off reads them. */
async function balances2026(workerId: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/2026`),
    { workerId, year: "2026", path: "/my-time-off" },
  );
  return view.balances.filter(({ year }) => year === 2026);
}

describe("Floating Holidays", () => {
  it("join the named Type's Entitlement in the Entitlements Section, by the Worker's Country and Region", async () => {
    // England's 8 Holidays on a weekday in 2026, Scotland's 10.
    const england = await entitlementsRow("Oliver Bennett");
    expect(
      england.entitlements.map(({ type, current }) => ({
        type: type.id,
        current,
      })),
    ).toEqual([
      {
        type: annual.id,
        current: { allowance: 20, days: 28, floatingHolidays: 8 },
      },
      { type: lieu.id, current: { allowance: 0, days: 0 } },
    ]);
    const scotland = await entitlementsRow("Callum Reid");
    expect(scotland.entitlements[0]!.current).toEqual({
      allowance: 20,
      days: 30,
      floatingHolidays: 10,
    });
  });

  it("join the named Type's Balance on My time off", async () => {
    const [annual2026, lieu2026] = await balances2026(oliver.id);
    expect(annual2026).toMatchObject({
      type: { id: annual.id },
      entitlement: { allowance: 20, days: 28, floatingHolidays: 8 },
      left: 28,
    });
    expect(lieu2026!.entitlement).toEqual({ allowance: 0, days: 0 });
  });

  it("gain a day when a Holiday is added to the Country-year mid-year", async () => {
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
    await receive(db, added);

    expect((await balances2026(callum.id))[0]!.entitlement).toMatchObject({
      days: 31,
      floatingHolidays: 11,
    });
    expect(
      (await entitlementsRow("Oliver Bennett")).entitlements[0]!.current,
    ).toMatchObject({ days: 29, floatingHolidays: 9 });
  });

  it("follow a Worker who moves Country, for the whole Leave year", async () => {
    const southAfrica = await policies.addPolicy({
      country: "ZA",
      region: null,
      accountId: null,
    });
    if (!southAfrica.ok) throw new Error("South Africa was refused");
    await policies.setHolidays(
      southAfrica.value.id,
      {
        kind: "floating",
        typeId: annual.id,
      },
      "2026-06-15",
    );
    const hannah = worker("Hannah Price");
    // As Worker's Event would leave the Copy: from Wales to KwaZulu-Natal.
    await owner
      .updateTable("workerCopies")
      .set({ country: "ZA", region: "ZA-KZN" })
      .where("id", "=", hannah.id)
      .execute();

    // South Africa's 11 Holidays on a weekday in 2026, January's included.
    expect((await balances2026(hannah.id))[0]!.entitlement).toMatchObject({
      days: 31,
      floatingHolidays: 11,
    });
  });

  it("add nothing where the Worker's Holidays are Fixed", async () => {
    const japan = await entitlementsRow("Kenji Watanabe");
    expect(japan.entitlements[0]!.current).toEqual({ allowance: 20, days: 20 });
  });

  it("count only the Holidays falling on days the Worker's Working pattern works", async () => {
    const daniel = worker("Daniel Okafor");
    const added = await createWorkingPatternsData(
      db,
      alice,
      memoryPublisher(),
    ).addPattern(
      {
        workerId: daniel.id,
        from: "2025-12-29",
        weeks: 1,
        minutes: [450, 450, 450, 450, 0, 0, 0],
      },
      today,
    );
    if (!added.ok) throw new Error("The pattern was refused");

    // England's 9, the Royal Occasion included, less Good Friday and
    // Christmas Day, both Fridays, beside 20 pro-rated to 4 days of 5.
    expect((await balances2026(daniel.id))[0]!.entitlement).toMatchObject({
      days: 23,
      floatingHolidays: 7,
    });
    expect(
      (await entitlementsRow("Daniel Okafor")).entitlements[0]!.current,
    ).toMatchObject({ days: 23, floatingHolidays: 7 });
  });
});

describe("Floating Holidays in a Type counted in hours", () => {
  it("add each Holiday's length on the day, by the Working pattern in force", async () => {
    const cobalt = await policies.addPolicy({
      country: "GB",
      region: null,
      accountId: seededAccount("Cobalt Facilities"),
    });
    const hours = await policies.addType({
      name: "Hours in lieu",
      family: "leave",
    });
    if (!cobalt.ok || !hours.ok) throw new Error("Refused");
    await policies.setPolicyType(
      cobalt.value.id,
      hours.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 0,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    await policies.setHolidays(
      cobalt.value.id,
      { kind: "floating", typeId: hours.value.id },
      today,
    );

    // Daniel works Mon to Thu at 7h 30m: England's 7 Holidays on those
    // days, 7h 30m each. Emily has no pattern: her 9, each a Standard day.
    const ofHours = async (name: string) =>
      (await balances2026(worker(name).id)).find(
        ({ type }) => type.id === hours.value.id,
      )?.entitlement;
    expect(await ofHours("Daniel Okafor")).toMatchObject({
      days: 7 * 450,
      floatingHolidays: 7 * 450,
    });
    expect(await ofHours("Emily Carter")).toMatchObject({
      days: 9 * 480,
      floatingHolidays: 9 * 480,
    });
  });
});
