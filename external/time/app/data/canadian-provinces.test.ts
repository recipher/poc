// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { regionsOf } from "@poc/ui/lib/regions";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { earnedBy } from "../lib/balances.ts";
import { adoptable } from "../lib/country-templates/adopting.ts";
import { canadianProvinces } from "../lib/country-templates/canadian-provinces.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";

// The templates of Canada's provinces and territories (ADR 0120), over a
// Country Policy for Canada with the Leave year its own template sets.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const entitlements = createEntitlementsData(db, alice, publisher);

describe("Canada's provinces and territories", () => {
  it("each have a template, with every Type set but Marriage leave, which only Quebec gives", () => {
    expect(canadianProvinces.map(({ region }) => region).sort()).toEqual(
      regionsOf("CA")
        .map(({ code }) => code)
        .sort(),
    );
    for (const { region, setup } of canadianProvinces) {
      const notGiven = Object.entries(setup.entries).flatMap(([key, entry]) =>
        entry === "none" ? [key] : [],
      );
      expect(notGiven, region).toEqual(region === "CA-QC" ? [] : ["marriage"]);
    }
  });

  it("each say what to do for Workers under the federal code", () => {
    for (const { region, forEachWorker } of canadianProvinces) {
      expect(forEachWorker[0], region).toMatch(/Canada Labour Code/);
    }
  });
});

describe("their law, as a Worker has it", () => {
  beforeAll(async () => {
    await policies.addPolicyWith(
      { country: "CA", region: null, accountId: null },
      {
        leaveYear: { from: "startDate", months: 0 },
        holidays: { kind: "fixed" },
        timesheet: null,
        entries: {},
        inheritedUnits: {},
        newTypes: [],
      },
      "2026-12-28",
    );
    for (const template of canadianProvinces) {
      const { setup } = adoptable(template, await policies.listTypes(), newId);
      const added = await policies.addPolicyWith(
        { country: "CA", region: template.region, accountId: null },
        setup,
        "2026-12-28",
      );
      if (!added.ok) throw new Error(JSON.stringify(added));
    }
  });

  let ids = 0;
  const idOf = (tag: string) =>
    `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

  /** Receives a Worker in `region`, employed from 4 January 2027. */
  async function received(region: string, serviceDate: string | null = null) {
    const worker = {
      id: idOf("W"),
      name: "Ada Lovelace",
      role: "Engineer",
      location: "Somewhere",
      status: "Active",
      email: `ada${ids}@example.com`,
      country: "CA",
      region,
      startDate: "2027-01-04",
      serviceDate,
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2027-01-01T10:00:00.000Z",
      updatedBy: alice,
    } as WorkerRecord;
    await receive(
      db,
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: { id: idOf("E"), by: alice, worker },
      } as Parameters<typeof receive>[1],
      "2027-01-04",
    );
    return worker.id;
  }

  /** What the Worker has of the Type `name` on `on`, having taken nothing. */
  async function theirs(workerId: string, name: string, on: string) {
    const figures = await entitlements.leaveYearFigures([workerId], {
      today: on,
    });
    const balance = figures
      .get(workerId)!
      .years[0]!.balances.find(({ type }) => type.name === name)!;
    return earnedBy(balance, on);
  }

  it.each([
    // The Region, and its first and later vacation from which anniversary.
    ["CA-AB", 10, 5, 15],
    ["CA-BC", 10, 5, 15],
    ["CA-MB", 10, 5, 15],
    ["CA-NL", 10, 15, 15],
    ["CA-NS", 10, 8, 15],
    ["CA-NT", 10, 5, 15],
    ["CA-NU", 10, 6, 15],
    ["CA-ON", 10, 5, 15],
    ["CA-PE", 10, 5, 15],
    ["CA-SK", 15, 10, 20],
    ["CA-YT", 10, 20, 10],
  ])(
    "%s: no vacation in the first year, %d days after it, and from %d years %d",
    async (region, first, years, later) => {
      const joiner = await received(region);
      // Has served all but a year of it by the Start date, and all a year on.
      const before = await received(region, `${2027 - years + 2}-01-04`);
      const reached = await received(region, `${2027 - years + 1}-01-04`);

      expect(await theirs(joiner, "Annual leave", "2028-01-03")).toBe(0);
      expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(first);
      expect(await theirs(before, "Annual leave", "2028-01-04")).toBe(first);
      expect(await theirs(reached, "Annual leave", "2028-01-04")).toBe(later);
    },
  );

  it.each([
    ["CA-NB", 8],
    ["CA-QC", 3],
  ])(
    "%s: 10 days from the first day, and 15 from %d years",
    async (region, years) => {
      const joiner = await received(region);
      const reached = await received(region, `${2027 - years}-01-04`);

      expect(await theirs(joiner, "Annual leave", "2027-01-04")).toBe(10);
      expect(await theirs(reached, "Annual leave", "2027-01-04")).toBe(15);
    },
  );

  it("British Columbia: 8 days of sick leave after 90 days' employment", async () => {
    const worker = await received("CA-BC");

    expect(await theirs(worker, "Sickness", "2027-04-03")).toBe(0);
    expect(await theirs(worker, "Sickness", "2027-04-04")).toBe(8);
  });

  it.each([
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
    [9, 7],
  ])(
    "Prince Edward Island: after %d years, %d days of sick leave",
    async (years, days) => {
      const worker = await received("CA-PE", `${2027 - years}-01-04`);

      expect(await theirs(worker, "Sickness", "2027-02-02")).toBe(0);
      expect(await theirs(worker, "Sickness", "2027-02-03")).toBe(days);
    },
  );
});
