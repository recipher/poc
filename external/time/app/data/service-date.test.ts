// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import { entitlementsPageData } from "./entitlements-page.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { policyPageData } from "./policy-page.server.ts";
import { receive } from "./receive.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Worker's Length of service counts from their Service date wherever an
// Entitlement is worked out (ADR 0105). Austria's: 30 days, 36 at 25 years,
// on a Leave year from 1 January. Lotte started on 1 September 2026,
// credited with service from 1 March 2002, and it's 15 February 2027.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const today = "2027-02-15";
const lotte = seededWorkers.find(({ name }) => name === "Lotte Peeters")!;

const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

let annual: { id: string };
let defaultId: string;

/** Lotte's Copy as Worker's Event with `version` gives it. */
const arrives = (serviceDate: string | null, version: number) =>
  receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker changed",
      detail: {
        id: `01KH0000000000000000000E0${version}`,
        by: alice,
        worker: {
          id: lotte.id,
          name: lotte.name,
          role: lotte.role,
          location: lotte.location,
          status: lotte.status,
          email: lotte.email,
          country: lotte.country,
          region: null,
          startDate: "2026-09-01",
          serviceDate,
          leavingDate: null,
          accountId: lotte.accountId ?? null,
          payGroupId: null,
          archived: false,
          version,
          updatedAt: `${today}T10:00:00.000Z`,
          updatedBy: alice,
        },
      },
    },
    today,
  );

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  defaultId = (await policies.defaultPolicy()).id;
  await policies.setPolicyType(
    defaultId,
    annual.id,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 30,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 300, allowance: 36 }],
        },
        carryOver: noCarryOver,
      },
    },
    setUpDay,
  );
  await arrives("2002-03-01", 2);
});

describe("A Worker with a Service date", () => {
  it("has its Step on the Entitlements page, in the Policy's Leave year", async () => {
    const page = await entitlementsPageData(
      entitlements,
      policies,
      { query: lotte.name, page: 1, adjustments: 1, view: "entitlements" },
      today,
      async () => undefined,
    );
    expect(page.rows).toMatchObject([
      {
        name: lotte.name,
        current: { start: "2027-01-01", end: "2027-12-31" },
        entitlements: [{ current: { allowance: 36, days: 36 } }],
      },
    ]);
  });

  it("has it among a Policy's Workers", async () => {
    const added = await policies.addPolicy({
      country: lotte.country,
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("Her Country's Policy was refused");
    const { workers } = await policyPageData(
      policies,
      entitlements,
      added.value,
      { view: "settings", page: 1 },
      today,
    );
    expect(workers.find(({ id }) => id === lotte.id)).toMatchObject({
      leaveYear: { start: "2027-01-01", end: "2027-12-31" },
      entitlements: [{ entitlement: { allowance: 36 } }],
    });
  });

  it("follows one changed, then cleared, by Worker's Events", async () => {
    const allowance = async () => {
      const { rows } = await entitlementsPageData(
        entitlements,
        policies,
        { query: lotte.name, page: 1, adjustments: 1, view: "entitlements" },
        today,
        async () => undefined,
      );
      return rows[0]!.entitlements[0]!.current.allowance;
    };
    // 24 years in 2027, then none of her own.
    await arrives("2003-03-01", 3);
    expect(await allowance()).toBe(30);
    await arrives("2002-03-01", 4);
    expect(await allowance()).toBe(36);
    await arrives(null, 5);
    expect(await allowance()).toBe(30);
    await arrives("2002-03-01", 6);
  });

  it("has it in what a Working pattern would change", async () => {
    const preview = await createWorkingPatternsData(
      db,
      alice,
      memoryPublisher(),
    ).previewChange(
      {
        intent: "add",
        workerId: lotte.id,
        from: "2027-01-01",
        weeks: 1,
        minutes: [480, 480, 480, 480, 0, 0, 0],
      },
      today,
    );
    if (!preview.ok) throw new Error(`Refused: ${preview.failure}`);
    expect(preview.value.balances).toMatchObject([
      { before: { entitlement: 36 }, after: { entitlement: 29 } },
    ]);
  });
});
