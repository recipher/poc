// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { isRegionOf } from "@poc/ui/lib/regions";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { earnedBy } from "../lib/balances.ts";
import { adoptable } from "../lib/country-templates/adopting.ts";
import {
  countryTemplates,
  regionTemplates,
  templateFor,
  templateForLayer,
} from "../lib/country-templates/index.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Region templates (ADR 0120): adopted as a Country's are, into a Region
// Policy that sets only what the Region's law adds. `country-templates.test`
// holds each to what a saved Policy is.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const entitlements = createEntitlementsData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const today = "2026-12-28";

describe("the Region templates there are", () => {
  it("are each for a Region of its Country, apart from the Countries'", () => {
    for (const { country, region } of regionTemplates) {
      expect(region && isRegionOf(country, region), region).toBe(true);
    }
    expect(countryTemplates.filter(({ region }) => region)).toEqual([]);
  });

  it("leave the Leave year, Holidays and Timesheet to the Country", () => {
    for (const { region, setup } of regionTemplates) {
      expect(setup, region).toMatchObject({
        leaveYear: null,
        holidays: null,
        timesheet: null,
      });
    }
  });

  it("are found for their own layer alone", () => {
    const at = (region: string | null, accountId: string | null = null) =>
      templateForLayer({ country: "US", region, accountId })?.region;

    expect(at("US-CA")).toBe("US-CA");
    expect(at("US-WY")).toBeUndefined();
    expect(at(null)).toBeUndefined();
    expect(at("US-CA", newId())).toBeUndefined();
    expect(
      templateForLayer({ country: null, region: null, accountId: null }),
    ).toBeUndefined();
    expect(
      templateForLayer({ country: "CL", region: null, accountId: null }),
    ).toBe(templateFor("CL"));
  });
});

describe("California's template, adopted", () => {
  let typeIds: Record<string, string> = {};
  let policyId = "";

  beforeAll(async () => {
    const { setup } = adoptable(
      templateFor("US-CA")!,
      await policies.listTypes(),
      newId,
    );
    const added = await policies.addPolicyWith(
      { country: "US", region: "US-CA", accountId: null },
      setup,
      today,
    );
    if (!added.ok) throw new Error(JSON.stringify(added));
    policyId = added.value.id;
    typeIds = Object.fromEntries(
      (await policies.listTypes()).map(({ name, id }) => [name, id]),
    );
  });

  let ids = 0;
  const idOf = (tag: string) =>
    `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

  /** Receives a Worker in the USA, in `region`, employed from `startDate`. */
  async function received(
    region: string | null,
    startDate: string,
    leavingDate: string | null = null,
  ) {
    const worker = {
      id: idOf("W"),
      name: "Ada Lovelace",
      role: "Engineer",
      location: "Somewhere",
      status: "Active",
      email: `ada${ids}@example.com`,
      country: "US",
      region,
      startDate,
      leavingDate,
      serviceDate: null,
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
      startDate,
    );
    return worker.id;
  }

  /** The Worker's hours of sick leave to take by `on`, or nothing where they have none. */
  async function sickHours(workerId: string, on: string) {
    const figures = await entitlements.leaveYearFigures([workerId], {
      today: on,
    });
    const balance = figures
      .get(workerId)!
      .years[0]!.balances.find(({ type }) => type.id === typeIds.Sickness);
    return balance && earnedBy(balance, on) / 60;
  }

  it("keeps the Region's code and version, and adds an empty Country Policy above it", async () => {
    expect(
      await policies.policyAt({
        country: "US",
        region: "US-CA",
        accountId: null,
      }),
    ).toMatchObject({
      id: policyId,
      region: "US-CA",
      template: { code: "US-CA", version: 2 },
    });
    expect(
      await policies.policyAt({ country: "US", region: null, accountId: null }),
    ).toMatchObject({
      template: null,
      entries: {},
    });
    const { changes } = await readHistory(db, {
      record: "policy",
      id: policyId,
    });
    expect(changes.at(-1)).toMatchObject({
      kind: "added",
      after: { region: "US-CA", template: { code: "US-CA", version: 2 } },
    });
  });

  it("gives a joiner 40 hours of sick leave from their 90th day, and 40 more each year", async () => {
    // 4 January is the first day, so 3 April is the 90th.
    const early = await received("US-CA", "2027-01-04");
    expect(await sickHours(early, "2027-04-02")).toBe(0);
    expect(await sickHours(early, "2027-04-03")).toBe(40);

    // The 90th day is in the next Leave year, by when an hour for every 30
    // worked is under 18.
    const late = await received("US-CA", "2027-11-15");
    expect(await sickHours(late, "2028-02-11")).toBe(0);
    expect(await sickHours(late, "2028-02-12")).toBeGreaterThanOrEqual(40);
  });

  it("gives nobody of the USA outside California anything", async () => {
    const elsewhere = await received("US-WY", "2027-01-04");
    const nowhere = await received(null, "2027-01-04");

    expect(await sickHours(elsewhere, "2027-06-01")).toBeUndefined();
    expect(await sickHours(nowhere, "2027-06-01")).toBeUndefined();
  });

  it("cuts a leaver's sick leave below an hour for every 30 worked, which it says to put back", async () => {
    // Half a year is 1,040 hours, which earn 34 hours and 40 minutes.
    const leaver = await received("US-CA", "2025-01-06", "2027-06-30");

    expect(await sickHours(leaver, "2027-06-30")).toBeLessThan(1040 / 30);
    expect(templateFor("US-CA")!.forEachWorker).toContainEqual(
      expect.stringMatching(/^Leaves part-way through a Leave year/),
    );
  });

  it("gives a mother 30 weeks for a birth, the other parent 12, and five days for a death or a reproductive loss", async () => {
    const mother = await received("US-CA", "2025-01-06");
    const father = await received("US-CA", "2025-01-06");
    const birth = {
      kind: "birth" as const,
      children: 1,
      expectedDate: "2027-03-01",
    };
    const leave = {
      firstDay: "2027-03-01",
      lastDay: "2027-03-07",
      startsAfternoon: false,
      endsMorning: false,
    };
    const added = async (workerId: string, more: object) => {
      const result = await timeOff.addTimeOff(
        { workerId, ...leave, ...more } as Parameters<
          typeof timeOff.addTimeOff
        >[0],
        "2027-02-01",
      );
      if (!result.ok) throw new Error(JSON.stringify(result));
    };
    await added(mother, {
      typeId: typeIds["Maternity leave"],
      newArrival: birth,
    });
    await added(father, {
      typeId: typeIds["Paternity leave"],
      newArrival: birth,
    });
    const allowanceOf = async (workerId: string, name: string) =>
      (await timeOff.arrivals(workerId, "2027-03-08"))[0]!.types.find(
        ({ typeId }) => typeId === typeIds[name],
      )!.setting;

    expect(await allowanceOf(mother, "Maternity leave")).toMatchObject({
      unit: "weeks",
      allowance: 30,
    });
    expect(await allowanceOf(father, "Paternity leave")).toMatchObject({
      unit: "weeks",
      allowance: 12,
    });
    const { entries } = (await policies.policyAt({
      country: "US",
      region: "US-CA",
      accountId: null,
    }))!;
    const finish = { by: "finish", count: 3, unit: "months" };
    expect(entries[typeIds["Bereavement leave"]!]).toMatchObject({
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: {
          cases: [
            { allowance: 5, deadline: finish },
            { allowance: 5, deadline: finish },
          ],
        },
      },
    });
  });
});
