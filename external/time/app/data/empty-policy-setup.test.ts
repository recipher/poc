// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { earnedBy } from "../lib/balances.ts";
import { adoptable } from "../lib/country-templates/adopting.ts";
import {
  regionTemplates,
  templateFor,
} from "../lib/country-templates/index.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import type { PolicySetup } from "./policies-data.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";

// A Policy that sets nothing is set up as if there were none: a Region's or an
// Account's adds its Country's empty, and that mustn't shut out its Country's
// template (ADR 0120, ADR 0121). Each case starts with the Default Policy alone.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const today = "2026-12-28";

const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);

beforeEach(async () => {
  await sql`
    truncate policy_type_counting_since, worker_type_counting_since,
      policy_types cascade
  `.execute(owner);
  await sql`delete from policies where country is not null`.execute(owner);
});

/** Adopts the template with `code` as its layer's Policy. */
async function adopt(code: string) {
  const template = templateFor(code)!;
  const { setup } = adoptable(template, await policies.listTypes(), newId);
  const { country, region = null } = template;
  return policies.addPolicyWith(
    { country, region, accountId: null },
    setup,
    today,
  );
}

const nothing: PolicySetup = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
  inheritedUnits: {},
};

describe("a Country's template and one of its Regions'", () => {
  it.each([
    ["US", "US-CA", "the Region's first"],
    ["CA", "CA-ON", "the Region's first"],
    ["US", "US-CA", "the Country's first"],
    ["CA", "CA-ON", "the Country's first"],
  ])("%s and %s are both adopted, %s", async (country, region, order) => {
    for (const code of order === "the Region's first"
      ? [region, country]
      : [country, region]) {
      expect(await adopt(code)).toMatchObject({ ok: true });
    }

    expect(
      await policies.policyAt({
        country: country as Country,
        region: null,
        accountId: null,
      }),
    ).toMatchObject({
      template: { code: country, version: 1 },
      leaveYear: templateFor(country)!.setup.leaveYear,
    });
    expect(
      await policies.policyAt({
        country: country as Country,
        region,
        accountId: null,
      }),
    ).toMatchObject({
      template: { code: region, version: templateFor(region)!.version },
    });
  });

  // A case a Country: all of them in one outlasts a test's time on a slow run.
  it.each([...new Set(regionTemplates.map(({ country }) => country))])(
    "are both adopted, every Region's of %s before its own",
    async (country) => {
      const codes = regionTemplates
        .filter((one) => one.country === country)
        .map(({ region }) => region);
      for (const code of [...codes, country]) {
        expect(await adopt(code), code).toMatchObject({ ok: true });
      }
    },
  );

  it.each(["the Region's first", "the Country's first"])(
    "give an Ontario Worker 10 days' vacation a year after they start, %s",
    async (order) => {
      for (const code of order === "the Region's first"
        ? ["CA-ON", "CA"]
        : ["CA", "CA-ON"]) {
        await adopt(code);
      }
      const startDate = "2027-07-05";
      const worker = {
        id: newId(),
        name: "Ada Lovelace",
        role: "Engineer",
        location: "Toronto",
        status: "Active",
        email: "ada@example.com",
        country: "CA",
        region: "CA-ON",
        startDate,
        leavingDate: null,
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
          detail: { id: newId(), by: alice, worker },
        } as Parameters<typeof receive>[1],
        startDate,
      );
      const on = "2028-07-05";
      const figures = await createEntitlementsData(
        db,
        alice,
        publisher,
      ).leaveYearFigures([worker.id], { today: on });
      const annual = (await policies.listTypes()).find(
        ({ name }) => name === "Annual leave",
      )!;
      const balance = figures
        .get(worker.id)!
        .years[0]!.balances.find(({ type }) => type.id === annual.id)!;

      expect(earnedBy(balance, on)).toBe(10);
    },
  );
});

describe("setting up a Policy that's there already", () => {
  it("records its template in its History, and keeps its id", async () => {
    await adopt("US-CA");
    const { id } = (await policies.policyAt({
      country: "US",
      region: null,
      accountId: null,
    }))!;

    expect(await adopt("US")).toMatchObject({ ok: true, value: { id } });

    const { changes } = await policies.policyChanges(id);
    expect(
      changes.filter(({ after }) => "template" in after).at(-1),
    ).toMatchObject({
      kind: "edited",
      after: { template: { code: "US", version: 1 } },
    });
  });

  it("is refused once it sets anything, and leaves it as it is", async () => {
    const added = await policies.addPolicy({
      country: "US",
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("The Policy was refused");
    await policies.setTimesheet(added.value.id, { state: "optional" });
    const before = await policies.policyAt({
      country: "US",
      region: null,
      accountId: null,
    });
    const types = await policies.listTypes();

    expect(await adopt("US")).toEqual({ ok: false, failure: "inUse" });
    expect(
      await policies.policyAt({ country: "US", region: null, accountId: null }),
    ).toEqual(before);
    expect(await policies.listTypes()).toEqual(types);
  });

  it("needs no template", async () => {
    await policies.addPolicy({
      country: "US",
      region: "US-WY",
      accountId: null,
    });

    expect(
      await policies.addPolicyWith(
        { country: "US", region: "US-WY", accountId: null },
        { ...nothing, timesheet: { state: "optional" } },
        today,
      ),
    ).toMatchObject({
      ok: true,
      value: { timesheet: { state: "optional" }, template: null },
    });
  });
});

describe("the list of Policies", () => {
  it("says which set nothing", async () => {
    await adopt("US-CA");

    expect(
      (await policies.listPolicies()).map(({ country, region, empty }) => [
        region ?? country,
        empty,
      ]),
    ).toEqual([
      [null, false],
      ["US", true],
      ["US-CA", false],
    ]);
  });
});
