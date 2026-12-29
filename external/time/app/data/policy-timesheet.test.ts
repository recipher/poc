// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";

// A Policy's Timesheet (ADR 0075): Off, Optional, Required from a date, or
// left to the layer above, each a Change in its History. Each case uses
// its own Countries, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const data = createPoliciesData(db, alice, publisher);

const acme = seededAccount("Acme Construction");

/** A well-formed id nothing has. */
const unknown = "01KZ00000000000000000000ZZ";

const off = { state: "off" } as const;
const optional = { state: "optional" } as const;
const required = (from: string) => ({ state: "required", from }) as const;

/** Adds the Policy at a layer, failing the case if it's refused. */
async function addedPolicy(country: Country, accountId: string | null = null) {
  const result = await data.addPolicy({ country, region: null, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value;
}

const policyHistory = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

describe("the Default Policy's Timesheet", () => {
  it("ships as Off", async () => {
    expect((await data.defaultPolicy()).timesheet).toEqual(off);
  });

  it("is never left blank", async () => {
    const policy = await data.defaultPolicy();

    expect(await data.setTimesheet(policy.id, null)).toEqual({
      ok: false,
      failure: "timesheetRequired",
    });
    expect((await data.defaultPolicy()).timesheet).toEqual(off);
  });
});

describe("setting a Policy's Timesheet", () => {
  it("makes it Required from a date, Optional, Off, then leaves it to the layer above, each an Edited Change", async () => {
    const policy = await addedPolicy("LA");

    const set = await data.setTimesheet(policy.id, required("2027-03-01"));

    expect(set).toMatchObject({
      ok: true,
      value: { timesheet: required("2027-03-01"), version: 2 },
    });
    expect(
      await data.policyAt({ country: "LA", region: null, accountId: null }),
    ).toMatchObject({
      timesheet: required("2027-03-01"),
    });
    const [requiredChange] = await policyHistory(policy.id);
    expect(requiredChange).toMatchObject({
      kind: "edited",
      by: alice,
      version: 2,
      before: { timesheet: null },
      after: { timesheet: required("2027-03-01") },
    });

    await data.setTimesheet(policy.id, optional);
    await data.setTimesheet(policy.id, off);
    // Newest first.
    const [toOff, toOptional] = await policyHistory(policy.id);
    expect(toOptional).toMatchObject({
      before: { timesheet: required("2027-03-01") },
      after: { timesheet: optional },
    });
    expect(toOff).toMatchObject({
      before: { timesheet: optional },
      after: { timesheet: off },
    });

    const cleared = await data.setTimesheet(policy.id, null);
    expect(cleared).toMatchObject({ ok: true, value: { timesheet: null } });
    const [clearChange] = await policyHistory(policy.id);
    expect(clearChange).toMatchObject({
      before: { timesheet: off },
      after: { timesheet: null },
    });
  });

  it("edits the Required date, the History showing when it changed", async () => {
    const policy = await addedPolicy("BT");
    await data.setTimesheet(policy.id, required("2027-03-01"));

    await data.setTimesheet(policy.id, required("2027-02-01"));

    const [change] = await policyHistory(policy.id);
    expect(change).toMatchObject({
      before: { timesheet: required("2027-03-01") },
      after: { timesheet: required("2027-02-01") },
    });
  });

  it("writes nothing for the Timesheet it has", async () => {
    const policy = await addedPolicy("MV");
    await data.setTimesheet(policy.id, required("2027-01-04"));
    const changes = (await policyHistory(policy.id)).length;

    const again = await data.setTimesheet(policy.id, required("2027-01-04"));

    expect(again).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await policyHistory(policy.id)).toHaveLength(changes);
  });

  it("announces nothing, as no Policy edit does", async () => {
    const policy = await addedPolicy("SV");
    const before = publisher.published.length;

    await data.setTimesheet(policy.id, optional);

    expect(publisher.published).toHaveLength(before);
  });

  it("refuses an unknown Policy", async () => {
    expect(await data.setTimesheet(unknown, off)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("keeps the Required date with Required alone, by the check", async () => {
    const policy = await addedPolicy("NI");

    await expect(
      sql`update policies set timesheet = 'required' where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_timesheet_from_check/);
    await expect(
      sql`update policies set timesheet = 'optional', timesheet_from = '2027-01-04' where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_timesheet_from_check/);
    await expect(
      sql`update policies set timesheet = 'sometimes' where id = ${policy.id}`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_timesheet_check/);
  });
});

describe("an Account Policy's Timesheet", () => {
  it("may raise its Country's, and match it", async () => {
    await data.setTimesheet((await addedPolicy("PA")).id, optional);
    const policy = await addedPolicy("PA", acme);

    expect(
      await data.setTimesheet(policy.id, required("2027-01-04")),
    ).toMatchObject({ ok: true, value: { timesheet: required("2027-01-04") } });
    expect(await data.setTimesheet(policy.id, optional)).toMatchObject({
      ok: true,
      value: { timesheet: optional },
    });
  });

  it("refuses a setting lower than its Country's, or than what its Country inherits", async () => {
    await data.setTimesheet(
      (await addedPolicy("CR")).id,
      required("2027-01-04"),
    );
    const policy = await addedPolicy("CR", acme);

    for (const lower of [off, optional]) {
      expect(await data.setTimesheet(policy.id, lower)).toEqual({
        ok: false,
        failure: "belowCountry",
      });
    }
    expect(
      (await data.policyAt({ country: "CR", region: null, accountId: acme }))
        ?.timesheet,
    ).toBeNull();

    await data.setTimesheet(
      (await data.policyAt({ country: "CR", region: null, accountId: null }))!
        .id,
      null,
    );
    // The Country now inherits the Default's Off, which anything matches.
    expect(await data.setTimesheet(policy.id, off)).toMatchObject({
      ok: true,
    });
  });
});

describe("removing a Policy that sets its Timesheet", () => {
  it("refuses one that sets only its Timesheet, and removes it once it's left to the layer above", async () => {
    const policy = await addedPolicy("LB");
    await data.setTimesheet(policy.id, off);

    expect(await data.removePolicy(policy.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });

    await data.setTimesheet(policy.id, null);
    expect(await data.removePolicy(policy.id)).toEqual({
      ok: true,
      value: undefined,
    });
  });
});
