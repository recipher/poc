// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";

// The cases add and edit Pay groups, so they get their own database. Each
// case adds its own Legal Entity.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** Adds an Internal Legal Entity with no Pay group, returning its id. */
async function addLegalEntity(archived = false) {
  const id = newId();
  await owner
    .insertInto("legalEntities")
    .values({
      id,
      legalName: `Payroll ${id} Ltd`,
      country: "GB",
      registrationNumber: null,
      accountId: null,
      payrollProviderId: recipherPayroll,
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Archives the Legal Entity with `id`, as Archive does. */
const archiveLegalEntity = (id: string) =>
  owner
    .updateTable("legalEntities")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

/** Archives the Pay group with `id`, as Archive will. */
const archivePayGroup = (id: string) =>
  owner
    .updateTable("payGroups")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

/** The Legal Entity's Pay group Changes, newest first. */
async function payGroupChanges(legalEntityId: string) {
  const { changes } = await data.listChanges(legalEntityId);
  return changes.filter(({ record }) => record === "pay-group");
}

/** Adds a Pay group to `legalEntityId`, expecting it added, returning it. */
async function added(legalEntityId: string, input: PayGroupInput) {
  const result = await data.addPayGroup(legalEntityId, input);
  if (!result.ok) throw new Error(`Not added: ${result.failure}`);
  return result.value;
}

const weeklyHourly: PayGroupInput = {
  name: "Weekly hourly",
  frequency: "weekly",
  periodStart: "2026-01-05",
  rule: { kind: "days-after-end", days: 5 },
  payrollProviderId: null,
  milestoneSetId: null,
};

describe("addPayGroup", () => {
  it("adds a Pay group to the Legal Entity, by the User, with its Added Change", async () => {
    const legalEntityId = await addLegalEntity();

    const result = await data.addPayGroup(legalEntityId, weeklyHourly);

    expect(result).toEqual({
      ok: true,
      value: {
        id: expect.any(String),
        legalEntityId,
        name: "Weekly hourly",
        frequency: "weekly",
        periodStart: "2026-01-05",
        rule: { kind: "days-after-end", days: 5 },
        payrollProviderId: null,
        milestoneSetId: null,
        archived: false,
      },
    });
    expect(await data.listPayGroups(legalEntityId)).toEqual([
      result.ok && result.value,
    ]);
    const changes = await payGroupChanges(legalEntityId);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      kind: "added",
      version: 1,
      by: alice,
      before: null,
      after: {
        name: "Weekly hourly",
        frequency: "weekly",
        periodStart: "2026-01-05",
        rule: { kind: "days-after-end", days: 5 },
        payrollProviderId: "legal-entity",
        archived: false,
      },
    });
  });

  it("refuses a name one of the Legal Entity's Pay groups has, ignoring case, naming it", async () => {
    const legalEntityId = await addLegalEntity();
    await added(legalEntityId, monthlyPayGroup);

    expect(
      await data.addPayGroup(legalEntityId, {
        ...weeklyHourly,
        name: "MONTHLY",
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Monthly", archived: false },
    });
    expect(await data.listPayGroups(legalEntityId)).toHaveLength(1);
  });

  it("refuses the name of an Archived one, saying it's Archived", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);
    await archivePayGroup(monthly.id);

    expect(await data.addPayGroup(legalEntityId, monthlyPayGroup)).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Monthly", archived: true },
    });
  });

  it("lets two Legal Entities use the same name", async () => {
    const one = await addLegalEntity();
    const other = await addLegalEntity();
    await added(one, monthlyPayGroup);

    expect(await data.addPayGroup(other, monthlyPayGroup)).toMatchObject({
      ok: true,
    });
  });

  it("refuses the second of two added at once with the same name", async () => {
    const legalEntityId = await addLegalEntity();

    const results = await Promise.all([
      data.addPayGroup(legalEntityId, monthlyPayGroup),
      data.addPayGroup(legalEntityId, monthlyPayGroup),
    ]);

    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.find(({ ok }) => !ok)).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Monthly", archived: false },
    });
  });

  it("refuses an Archived Legal Entity, writing nothing", async () => {
    const legalEntityId = await addLegalEntity(true);

    expect(await data.addPayGroup(legalEntityId, monthlyPayGroup)).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await data.listPayGroups(legalEntityId)).toEqual([]);
    expect(await payGroupChanges(legalEntityId)).toEqual([]);
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "refuses an unknown Legal Entity, %s",
    async (legalEntityId) => {
      expect(await data.addPayGroup(legalEntityId, monthlyPayGroup)).toEqual({
        ok: false,
        failure: "notFound",
      });
    },
  );
});

describe("findPayGroup", () => {
  it("finds the Legal Entity's Pay group, Archived or not", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);
    await archivePayGroup(monthly.id);

    expect(await data.findPayGroup(legalEntityId, monthly.id)).toEqual({
      ...monthly,
      archived: true,
    });
  });

  it("finds none for another Legal Entity's, an unknown or a malformed id", async () => {
    const legalEntityId = await addLegalEntity();
    const other = await addLegalEntity();
    const theirs = await added(other, monthlyPayGroup);

    expect(await data.findPayGroup(legalEntityId, theirs.id)).toBeUndefined();
    expect(
      await data.findPayGroup(legalEntityId, "01KJZZZZZZZZZZZZZZZZZZZZZZ"),
    ).toBeUndefined();
    expect(await data.findPayGroup(legalEntityId, "not-an-id")).toBeUndefined();
    expect(await data.findPayGroup("not-an-id", theirs.id)).toBeUndefined();
  });
});

describe("editPayGroup", () => {
  it("saves every field, by the User, with an Edited Change of only what changed", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);

    const result = await data.editPayGroup(legalEntityId, monthly.id, {
      name: "Monthly",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "day-of-month", day: 25, month: "period-month" },
      payrollProviderId: null,
      milestoneSetId: null,
    });

    const expected = {
      ...monthly,
      rule: { kind: "day-of-month", day: 25, month: "period-month" },
    };
    expect(result).toEqual({ ok: true, value: expected });
    expect(await data.findPayGroup(legalEntityId, monthly.id)).toEqual(
      expected,
    );
    const [edited] = await payGroupChanges(legalEntityId);
    expect(edited).toMatchObject({
      kind: "edited",
      version: 2,
      by: alice,
      before: { rule: { kind: "last-day" } },
      after: {
        rule: { kind: "day-of-month", day: 25, month: "period-month" },
      },
    });
    expect(Object.keys(edited!.after)).toEqual(["rule"]);
  });

  it("changes its name, Pay frequency and period start", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);

    await data.editPayGroup(legalEntityId, monthly.id, weeklyHourly);

    expect(await data.findPayGroup(legalEntityId, monthly.id)).toEqual({
      ...monthly,
      ...weeklyHourly,
    });
    const [edited] = await payGroupChanges(legalEntityId);
    expect(edited).toMatchObject({
      before: {
        name: "Monthly",
        frequency: "monthly",
        periodStart: null,
        rule: { kind: "last-day" },
      },
      after: {
        name: "Weekly hourly",
        frequency: "weekly",
        periodStart: "2026-01-05",
        rule: { kind: "days-after-end", days: 5 },
      },
    });
  });

  it("writes nothing for a save that changes nothing", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);

    expect(
      await data.editPayGroup(legalEntityId, monthly.id, monthlyPayGroup),
    ).toEqual({ ok: true, value: monthly });
    expect(
      (await payGroupChanges(legalEntityId)).map(({ kind }) => kind),
    ).toEqual(["added"]);
  });

  it("lets the last save win", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);

    await data.editPayGroup(legalEntityId, monthly.id, {
      ...monthlyPayGroup,
      name: "First",
    });
    await data.editPayGroup(legalEntityId, monthly.id, {
      ...monthlyPayGroup,
      name: "Second",
    });

    expect(await data.findPayGroup(legalEntityId, monthly.id)).toMatchObject({
      name: "Second",
    });
  });

  it("keeps its own name in another case", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);

    expect(
      await data.editPayGroup(legalEntityId, monthly.id, {
        ...monthlyPayGroup,
        name: "MONTHLY",
      }),
    ).toMatchObject({ ok: true, value: { name: "MONTHLY" } });
  });

  it("refuses a name another of the Legal Entity's Pay groups has, Archived ones included", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);
    const weekly = await added(legalEntityId, weeklyHourly);
    await archivePayGroup(weekly.id);

    expect(
      await data.editPayGroup(legalEntityId, monthly.id, {
        ...monthlyPayGroup,
        name: "weekly hourly",
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Weekly hourly", archived: true },
    });
    expect(await data.findPayGroup(legalEntityId, monthly.id)).toEqual(monthly);
  });

  it("refuses an Archived Legal Entity's, writing nothing", async () => {
    const legalEntityId = await addLegalEntity();
    const monthly = await added(legalEntityId, monthlyPayGroup);
    await archiveLegalEntity(legalEntityId);

    expect(
      await data.editPayGroup(legalEntityId, monthly.id, weeklyHourly),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.findPayGroup(legalEntityId, monthly.id)).toEqual(monthly);
    expect(await payGroupChanges(legalEntityId)).toHaveLength(1);
  });

  it("refuses another Legal Entity's Pay group, an unknown one, or an unknown Legal Entity", async () => {
    const legalEntityId = await addLegalEntity();
    const other = await addLegalEntity();
    const theirs = await added(other, monthlyPayGroup);

    for (const [entity, payGroup] of [
      [legalEntityId, theirs.id],
      [legalEntityId, "01KJZZZZZZZZZZZZZZZZZZZZZZ"],
      [legalEntityId, "not-an-id"],
      ["not-an-id", theirs.id],
      ["01KJZZZZZZZZZZZZZZZZZZZZZZ", theirs.id],
    ] as const) {
      expect(await data.editPayGroup(entity, payGroup, weeklyHourly)).toEqual({
        ok: false,
        failure: "notFound",
      });
    }
    expect(await data.findPayGroup(other, theirs.id)).toEqual(theirs);
  });
});
