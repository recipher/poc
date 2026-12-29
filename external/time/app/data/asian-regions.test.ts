// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { earnedBy } from "../lib/balances.ts";
import { adoptable } from "../lib/country-templates/adopting.ts";
import { templateFor } from "../lib/country-templates/index.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";

// India's and Pakistan's Region templates over their Countries' (ADR 0120), as
// a Worker has them.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const entitlements = createEntitlementsData(db, alice, publisher);

describe("the law, as a Worker in a Region has it", () => {
  beforeAll(async () => {
    for (const code of ["IN", "IN-PB", "IN-RJ", "IN-KL", "IN-MP"].concat([
      "PK",
      "PK-PB",
      "PK-SD",
      "PK-BA",
    ])) {
      const template = templateFor(code)!;
      const { setup } = adoptable(template, await policies.listTypes(), newId);
      const added = await policies.addPolicyWith(
        {
          country: template.country,
          region: template.region ?? null,
          accountId: null,
        },
        setup,
        "2026-12-28",
      );
      if (!added.ok) throw new Error(`${code}: ${JSON.stringify(added)}`);
    }
  });

  let ids = 0;
  const idOf = (tag: string) =>
    `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

  /** Receives a Worker in `region`, employed from 1 January 2027. */
  async function received(country: Country, region: string | null) {
    const worker = {
      id: idOf("W"),
      name: "Ada Lovelace",
      role: "Engineer",
      location: "Somewhere",
      status: "Active",
      email: `ada${ids}@example.com`,
      country,
      region,
      startDate: "2027-01-01",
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
      "2027-01-01",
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
      .years[0]!.balances.find(({ type }) => type.name === name);
    return balance && earnedBy(balance, on);
  }

  it.each([
    // The Region, and its Annual leave and Sickness by the end of a year.
    [null, 15, undefined],
    ["IN-PB", 18, 7],
    ["IN-RJ", 25, undefined],
    ["IN-KL", 15, 12],
    ["IN-MP", 31, undefined],
  ])(
    "India, %s: %d days of annual leave by the year's end, and %s of sick leave from its start",
    async (region, annual, sick) => {
      const worker = await received("IN", region);

      expect(await theirs(worker, "Annual leave", "2027-12-31")).toBe(annual);
      expect(await theirs(worker, "Sickness", "2027-01-01")).toBe(sick);
    },
  );

  it.each([
    // The Region, and its Annual leave after a year and Sickness before it.
    [null, 14, 8],
    ["PK-KP", 14, 8],
    ["PK-SD", 14, 8],
    ["PK-PB", 18, 8],
    ["PK-BA", 20, 20],
  ])(
    "Pakistan, %s: %d days of annual leave after a year, and %d of sick leave from the start",
    async (region, annual, sick) => {
      const worker = await received("PK", region);

      expect(await theirs(worker, "Annual leave", "2027-12-31")).toBe(0);
      expect(await theirs(worker, "Annual leave", "2028-01-01")).toBe(annual);
      expect(await theirs(worker, "Sickness", "2027-01-01")).toBe(sick);
    },
  );
});
