// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import type { PolicySetup } from "./policies-data.ts";

// Adding a Policy set up in one go: the Policy and every setting it's
// given, in one transaction, each setting its own Change in its History.
// Each case uses its own Countries and Types, so none clashes with
// another's.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

const counting = (allowance: number): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver: noCarryOver },
});
const notCounting: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
};

const nothing: PolicySetup = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
};

/** Adds a Type, failing the case if it's refused. */
async function added(name: string) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

const policyHistory = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

describe("adding a Policy set up in one go", () => {
  it("adds it with its Leave year, Holidays, Timesheet and Types, each an Edited Change after its Added one", async () => {
    const annual = await added("Setup annual leave");
    const study = await added("Setup study leave");

    const result = await data.addPolicyWith(
      "KE",
      null,
      {
        leaveYear: { day: 1, month: 7 },
        holidays: { kind: "floating", typeId: annual.id },
        timesheet: { state: "optional" },
        entries: { [annual.id]: counting(25), [study.id]: notCounting },
      },
      "2026-12-15",
    );

    expect(result).toMatchObject({ ok: true });
    const policy = await data.policyAt("KE", null);
    expect(policy).toMatchObject({
      leaveYear: { day: 1, month: 7 },
      holidays: { kind: "floating", typeId: annual.id },
      timesheet: { state: "optional" },
      entries: { [annual.id]: counting(25), [study.id]: notCounting },
    });
    const changes = await policyHistory(policy!.id);
    expect(changes.map(({ kind }) => kind)).toEqual([
      ...Array(5).fill("edited"),
      "added",
    ]);
  });

  it("with nothing set, adds it empty, as adding does", async () => {
    expect(
      await data.addPolicyWith("KR", null, nothing, "2026-12-15"),
    ).toMatchObject({
      ok: true,
      value: { country: "KR", leaveYear: null, entries: {} },
    });
  });

  it("adds an Account Policy's Country Policy too, empty, and withdraws nothing there", async () => {
    const annual = await added("Setup account leave");

    const result = await data.addPolicyWith(
      "MN",
      acme,
      { ...nothing, entries: { [annual.id]: counting(30) } },
      "2026-12-15",
    );

    expect(result).toMatchObject({ ok: true, value: { accountId: acme } });
    expect(await data.policyAt("MN", null)).toMatchObject({ entries: {} });
    expect(await data.policyAt("MN", acme)).toMatchObject({
      entries: { [annual.id]: counting(30) },
    });
  });

  it("refuses a Policy already in use, writing nothing to it", async () => {
    await data.addPolicy("MZ", null);

    expect(
      await data.addPolicyWith(
        "MZ",
        null,
        { ...nothing, leaveYear: { day: 6, month: 4 } },
        "2026-12-15",
      ),
    ).toEqual({ ok: false, failure: "inUse" });
    expect(await data.policyAt("MZ", null)).toMatchObject({ leaveYear: null });
  });

  it("refuses an Account it holds no Copy of", async () => {
    expect(
      await data.addPolicyWith(
        "NA",
        "01KZ00000000000000000000ZZ",
        nothing,
        "2026-12-15",
      ),
    ).toEqual({ ok: false, failure: "accountNotFound" });
  });

  it("refused any one setting, adds nothing at all, and says which setting and why", async () => {
    const annual = await added("Setup refused leave");

    const result = await data.addPolicyWith(
      "NP",
      acme,
      {
        ...nothing,
        leaveYear: { day: 1, month: 4 },
        entries: { [annual.id]: "withdrawn" },
      },
      "2026-12-15",
    );

    expect(result).toEqual({
      ok: false,
      failure: "refused",
      part: annual.id,
      refusal: { ok: false, failure: "notCountryPolicy" },
    });
    // Neither the Account Policy nor the Country Policy under it.
    expect(await data.policyAt("NP", null)).toBeUndefined();
    expect(await data.policyAt("NP", acme)).toBeUndefined();
  });

  it("floats Holidays into a Type it sets counting itself, as it's set before them", async () => {
    const own = await added("Setup own counting leave");

    const result = await data.addPolicyWith(
      "OM",
      null,
      {
        ...nothing,
        holidays: { kind: "floating", typeId: own.id },
        entries: { [own.id]: counting(10) },
      },
      "2026-12-15",
    );

    expect(result).toMatchObject({
      ok: true,
      value: { holidays: { kind: "floating", typeId: own.id } },
    });
  });

  it("refuses Holidays floating into a Type that doesn't count, naming Holidays", async () => {
    const notCounted = await added("Setup uncounted leave");

    expect(
      await data.addPolicyWith(
        "PE",
        null,
        {
          ...nothing,
          holidays: { kind: "floating", typeId: notCounted.id },
          entries: { [notCounted.id]: notCounting },
        },
        "2026-12-15",
      ),
    ).toEqual({
      ok: false,
      failure: "refused",
      part: "holidays",
      refusal: { ok: false, failure: "typeNotCounting" },
    });
    expect(await data.policyAt("PE", null)).toBeUndefined();
  });
});
