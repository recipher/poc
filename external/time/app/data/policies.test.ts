// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";

// Types and the Default Policy: each write, each refusal and its
// History. Each case names its own Types, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

/** A well-formed id nothing has. */
const unknown = "01KZ00000000000000000000ZZ";

/** Annual leave as most Policies set it. */
const annual: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};

/** Adds a Type, failing the case if it's refused. */
async function added(name: string, family: "leave" | "absence" = "leave") {
  const result = await data.addType({ name, family });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

const typeHistory = async (id: string) =>
  (await readHistory(db, { record: "type", id })).changes;
const policyHistory = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

describe("the Default Policy", () => {
  it("is seeded, starting its Leave year on 1 January, setting no Type, by System", async () => {
    const policy = await data.defaultPolicy();

    expect(policy).toMatchObject({
      leaveYear: { day: 1, month: 1 },
      entries: {},
      version: 1,
    });
    const [change] = await policyHistory(policy.id);
    expect(change).toMatchObject({
      kind: "added",
      version: 1,
      by: SYSTEM,
      before: null,
      after: {
        country: null,
        accountId: null,
        leaveYearMonth: 1,
        leaveYearDay: 1,
        removed: false,
      },
    });
  });

  it("can't be had twice, by the partial unique index", async () => {
    await expect(
      sql`insert into policies (id, leave_year_month, leave_year_day, standard_day_minutes, created_by, updated_by)
        values ('01KZ0000000000000000000DF2', 1, 1, 480, ${JSON.stringify(SYSTEM)}, ${JSON.stringify(SYSTEM)})`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_default_key/);
  });

  it("never loses its Leave year, by the check", async () => {
    await expect(
      sql`update policies set leave_year_month = null, leave_year_day = null where country is null`.execute(
        owner,
      ),
    ).rejects.toThrow(/policies_default_check/);
  });
});

describe("adding a Type", () => {
  it("adds it in its Family, with an Added Change, offered by no Policy", async () => {
    const type = await added("Compassionate leave");

    expect(type).toMatchObject({
      name: "Compassionate leave",
      family: "leave",
      archived: false,
    });
    expect(await data.listTypes()).toContainEqual(type);
    expect((await data.defaultPolicy()).entries).not.toHaveProperty(type.id);
    const [change] = await typeHistory(type.id);
    expect(change).toMatchObject({
      kind: "added",
      version: 1,
      by: alice,
      after: { name: "Compassionate leave", family: "leave", archived: false },
    });
  });

  it("refuses a name another Type has, ignoring case, naming it", async () => {
    await added("Jury service", "absence");

    expect(
      await data.addType({ name: "JURY SERVICE", family: "leave" }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Jury service", archived: false },
    });
  });

  it("refuses an Archived Type's name, saying it's Archived", async () => {
    const type = await added("Garden leave");
    await data.setTypeArchived(type.id, true);

    expect(
      await data.addType({ name: "garden leave", family: "leave" }),
    ).toMatchObject({
      ok: false,
      holder: { name: "Garden leave", archived: true },
    });
  });

  it("lists Types by Family, Leave first, then by name ignoring case", async () => {
    await added("zebra leave");
    await added("Aardvark leave");
    await added("Bereavement", "absence");

    const names = (await data.listTypes()).map(({ name, family }) => [
      family,
      name,
    ]);
    const leave = names.filter(([family]) => family === "leave");
    expect(names.slice(0, leave.length)).toEqual(leave);
    expect(leave.map(([, name]) => name)).toEqual(
      leave
        .map(([, name]) => name)
        .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
    );
  });
});

describe("renaming a Type", () => {
  it("renames it, with an Edited Change of its name alone", async () => {
    const type = await added("Study day");

    const renamed = await data.renameType(type.id, "Study leave day");

    expect(renamed).toEqual({
      ok: true,
      value: { ...type, name: "Study leave day" },
    });
    const [change] = await typeHistory(type.id);
    expect(change).toMatchObject({
      kind: "edited",
      version: 2,
      before: { name: "Study day" },
      after: { name: "Study leave day" },
    });
  });

  it("writes nothing for the name it has", async () => {
    const type = await added("Moving day");

    expect(await data.renameType(type.id, "Moving day")).toEqual({
      ok: true,
      value: type,
    });
    expect(await typeHistory(type.id)).toHaveLength(1);
  });

  it("refuses another Type's name, and an unknown or malformed id", async () => {
    await added("Sabbatical");
    const type = await added("Career break");

    expect(await data.renameType(type.id, "sabbatical")).toMatchObject({
      ok: false,
      failure: "nameTaken",
    });
    expect(await data.renameType(unknown, "Anything")).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(await data.renameType("nope", "Anything")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("never changes a Type's Family, by the trigger", async () => {
    const type = await added("Volunteering");

    await expect(
      owner
        .updateTable("types")
        .set({ family: "absence" })
        .where("id", "=", type.id)
        .execute(),
    ).rejects.toThrow(/Family never changes/);
  });
});

describe("Archiving and restoring a Type", () => {
  it("Archives it, then restores it, each with its Change", async () => {
    const type = await added("Unpaid leave");

    expect(await data.setTypeArchived(type.id, true)).toEqual({
      ok: true,
      value: { ...type, archived: true },
    });
    expect(await data.setTypeArchived(type.id, false)).toEqual({
      ok: true,
      value: type,
    });
    const changes = await typeHistory(type.id);
    expect(changes.map(({ kind, version }) => [kind, version])).toEqual([
      ["restored", 3],
      ["archived", 2],
      ["added", 1],
    ]);
  });

  it("writes nothing for a Type already as asked", async () => {
    const type = await added("Training");

    await data.setTypeArchived(type.id, false);

    expect(await typeHistory(type.id)).toHaveLength(1);
  });

  it("keeps an Archived Type's settings in the Default, for when it's restored", async () => {
    const type = await added("Paternity leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);

    await data.setTypeArchived(type.id, true);

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(annual);
  });

  it("refuses an unknown Type", async () => {
    expect(await data.setTypeArchived(unknown, true)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("never deletes a Type", async () => {
    const type = await added("Doomed leave");

    await expect(
      db.deleteFrom("types").where("id", "=", type.id).execute(),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("setting a Type in the Default", () => {
  it("sets all of its settings, as one Edited Change on the Policy, a version on", async () => {
    const type = await added("Annual leave plus");
    const before = await data.defaultPolicy();

    const result = await data.setPolicyType(before.id, type.id, annual);

    expect(result.ok).toBe(true);
    const after = await data.defaultPolicy();
    expect(after.version).toBe(before.version + 1);
    expect(after.entries[type.id]).toEqual(annual);
    const [change] = await policyHistory(before.id);
    expect(change).toMatchObject({
      kind: "edited",
      version: after.version,
      by: alice,
      before: { [type.id]: null },
      after: {
        [type.id]: {
          approval: true,
          backdating: "none",
          backdatingDays: null,
          counts: true,
          allowance: 25,
        },
      },
    });
  });

  it("replaces every setting at once, keeping backdating days and a half day Allowance", async () => {
    const type = await added("Flexi leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);

    const flexi: TypeSettings = {
      approval: false,
      backdating: 7,
      counting: { per: "leaveYear", allowance: 2.5, carryOver: noCarryOver },
    };
    await data.setPolicyType(id, type.id, flexi);

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(flexi);
    const [change] = await policyHistory(id);
    const noRule = {
      carryOverCap: null,
      carryOverExpiryMonths: null,
      carryOverDeficit: false,
    };
    expect(change.before).toEqual({
      [type.id]: {
        approval: true,
        backdating: "none",
        backdatingDays: null,
        counts: true,
        allowance: 25,
        ...noRule,
      },
    });
    expect(change.after).toEqual({
      [type.id]: {
        approval: false,
        backdating: "days",
        backdatingDays: 7,
        counts: true,
        allowance: 2.5,
        ...noRule,
      },
    });
  });

  it("sets a Type that doesn't count, and an Allowance of none", async () => {
    const sick = await added("Sick day", "absence");
    const lieu = await added("Lieu day");
    const { id } = await data.defaultPolicy();

    const notCounted = {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    } as const;
    await data.setPolicyType(id, sick.id, notCounted);
    const none: TypeSettings = {
      ...annual,
      counting: { per: "leaveYear", allowance: 0, carryOver: noCarryOver },
    };
    await data.setPolicyType(id, lieu.id, none);

    const { entries } = await data.defaultPolicy();
    expect(entries[sick.id]).toEqual(notCounted);
    expect(entries[lieu.id]).toEqual(none);
  });

  it("writes nothing for the settings it has", async () => {
    const type = await added("Same leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);
    const { version } = await data.defaultPolicy();

    await data.setPolicyType(id, type.id, { ...annual });

    expect((await data.defaultPolicy()).version).toBe(version);
  });

  it("refuses an unknown Policy or Type, and an Archived Type", async () => {
    const type = await added("Old leave");
    await data.setTypeArchived(type.id, true);
    const { id } = await data.defaultPolicy();

    expect(await data.setPolicyType(unknown, type.id, annual)).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(await data.setPolicyType(id, unknown, annual)).toEqual({
      ok: false,
      failure: "typeNotFound",
    });
    expect(await data.setPolicyType(id, type.id, annual)).toEqual({
      ok: false,
      failure: "typeArchived",
    });
  });

  it("keeps a set whole, by the check", async () => {
    const type = await added("Half set leave");
    const { id } = await data.defaultPolicy();

    await expect(
      owner
        .insertInto("policyTypes")
        .values({ policyId: id, typeId: type.id, approval: true })
        .execute(),
    ).rejects.toThrow(/policy_types_whole_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({
          policyId: id,
          typeId: type.id,
          approval: true,
          backdating: "days",
          counts: false,
        })
        .execute(),
    ).rejects.toThrow(/policy_types_whole_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({
          policyId: id,
          typeId: type.id,
          approval: true,
          backdating: "none",
          counts: true,
          allowance: 2.25,
        })
        .execute(),
    ).rejects.toThrow(/policy_types_allowance_check/);
  });
});

describe("a Type's carry-over rule", () => {
  it("is set with the rest of its settings, and said in the Policy's Change", async () => {
    const type = await added("Carried leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);
    const carried: TypeSettings = {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          cap: 5.5,
          expiryMonths: 3,
          deficitCarries: true,
          protectedBy: [],
        },
      },
    };

    await data.setPolicyType(id, type.id, carried);

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(carried);
    const [change] = await policyHistory(id);
    expect(change.before).toEqual({
      [type.id]: {
        approval: true,
        backdating: "none",
        backdatingDays: null,
        counts: true,
        allowance: 25,
        carryOverCap: null,
        carryOverExpiryMonths: null,
        carryOverDeficit: false,
      },
    });
    expect(change.after).toMatchObject({
      [type.id]: {
        carryOverCap: 5.5,
        carryOverExpiryMonths: 3,
        carryOverDeficit: true,
      },
    });
  });

  it("is a Change of its own when it alone changes", async () => {
    const type = await added("Capped leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);
    const { version } = await data.defaultPolicy();

    await data.setPolicyType(id, type.id, {
      ...annual,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          cap: 5,
          expiryMonths: null,
          deficitCarries: false,
          protectedBy: [],
        },
      },
    });

    expect((await data.defaultPolicy()).version).toBe(version + 1);
  });

  it("reads as carrying nothing, a deficit written off, on a row written without it", async () => {
    const type = await added("Older leave");
    const { id } = await data.defaultPolicy();

    // As the server a deploy behind writes it, without the rule's columns.
    await owner
      .insertInto("policyTypes")
      .values({
        policyId: id,
        typeId: type.id,
        approval: true,
        backdating: "none",
        counts: true,
        allowance: "25",
      })
      .execute();

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(annual);
  });

  it("is had only by a Type that counts, an expiry only with a cap, by the checks", async () => {
    const type = await added("Checked leave");
    const { id } = await data.defaultPolicy();
    const row = {
      policyId: id,
      typeId: type.id,
      approval: true,
      backdating: "none",
      counts: true,
      allowance: "25",
    } as const;
    const notCounting = { ...row, counts: false, allowance: null };

    await expect(
      owner
        .insertInto("policyTypes")
        .values({ ...notCounting, carryOverCap: "5" })
        .execute(),
    ).rejects.toThrow(/policy_types_carry_over_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({ ...notCounting, carryOverDeficit: true })
        .execute(),
    ).rejects.toThrow(/policy_types_carry_over_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({ ...row, carryOverExpiryMonths: 3 })
        .execute(),
    ).rejects.toThrow(/policy_types_carry_over_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({ ...row, carryOverCap: "0" })
        .execute(),
    ).rejects.toThrow(/policy_types_carry_over_cap_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({ ...row, carryOverCap: "2.25" })
        .execute(),
    ).rejects.toThrow(/policy_types_carry_over_cap_check/);
    await expect(
      owner
        .insertInto("policyTypes")
        .values({ ...row, carryOverCap: "5", carryOverExpiryMonths: 12 })
        .execute(),
    ).rejects.toThrow(/policy_types_carry_over_expiry_months_check/);
  });
});

describe("a Type's Protected days", () => {
  /** Annual leave whose unused days `protectedBy` protect. */
  const protecting = (
    protectedBy: { typeId: string; expiryMonths: number | null }[],
  ): TypeSettings => ({
    ...annual,
    counting: {
      per: "leaveYear",
      allowance: 25,
      carryOver: { ...noCarryOver, protectedBy },
    },
  });

  it("are set with the rest of its settings, where nothing else carries, and said in the Policy's Change", async () => {
    const type = await added("Protected leave");
    const maternity = await added("Protected maternity leave");
    const sickness = await added("Protected sickness", "absence");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);
    const settings = protecting([
      { typeId: maternity.id, expiryMonths: 12 },
      { typeId: sickness.id, expiryMonths: null },
    ]);

    const result = await data.setPolicyType(id, type.id, settings);

    expect(result.ok).toBe(true);
    expect((await data.defaultPolicy()).entries[type.id]).toEqual(settings);
    const [change] = await policyHistory(id);
    expect(change.before?.[type.id]).not.toHaveProperty("protectedBy");
    expect(change.after[type.id]).toMatchObject({
      protectedBy: [
        { typeId: maternity.id, expiryMonths: 12 },
        { typeId: sickness.id, expiryMonths: null },
      ],
    });
  });

  it("are replaced whole, and the same ones write nothing", async () => {
    const type = await added("Replaced protected leave");
    const maternity = await added("Replaced maternity leave");
    const sickness = await added("Replaced sickness", "absence");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(
      id,
      type.id,
      protecting([
        { typeId: maternity.id, expiryMonths: 12 },
        { typeId: sickness.id, expiryMonths: 18 },
      ]),
    );
    const settings = protecting([{ typeId: sickness.id, expiryMonths: 60 }]);

    await data.setPolicyType(id, type.id, settings);
    const { version } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, settings);

    const policy = await data.defaultPolicy();
    expect(policy.entries[type.id]).toEqual(settings);
    expect(policy.version).toBe(version);
  });

  it("go when the Type stops counting, or is handed back", async () => {
    const type = await added("Dropped protected leave");
    const maternity = await added("Dropped maternity leave");
    const { id } = await data.defaultPolicy();
    const settings = protecting([{ typeId: maternity.id, expiryMonths: 12 }]);
    await data.setPolicyType(id, type.id, settings);

    await data.setPolicyType(id, type.id, {
      ...annual,
      counting: doesNotCount,
    });
    await data.setPolicyType(id, type.id, annual);
    expect((await data.defaultPolicy()).entries[type.id]).toEqual(annual);

    await data.setPolicyType(id, type.id, settings);
    await data.clearPolicyType(id, type.id);
    await data.setPolicyType(id, type.id, annual);
    expect((await data.defaultPolicy()).entries[type.id]).toEqual(annual);
  });

  it("refuse a protecting Type there's none of", async () => {
    const type = await added("Unknown protected leave");
    const { id, version } = await data.defaultPolicy();

    expect(
      await data.setPolicyType(
        id,
        type.id,
        protecting([{ typeId: unknown, expiryMonths: 12 }]),
      ),
    ).toEqual({ ok: false, failure: "typeNotFound" });
    expect((await data.defaultPolicy()).version).toBe(version);
  });

  it("keep to 1 to 60 months, never the Type itself, by the checks", async () => {
    const type = await added("Checked protected leave");
    const maternity = await added("Checked maternity leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);
    const row = { policyId: id, typeId: type.id };

    await expect(
      owner
        .insertInto("policyTypeProtectors")
        .values({ ...row, protectorTypeId: maternity.id, expiryMonths: 61 })
        .execute(),
    ).rejects.toThrow(/policy_type_protectors_expiry_months_check/);
    await expect(
      owner
        .insertInto("policyTypeProtectors")
        .values({ ...row, protectorTypeId: maternity.id, expiryMonths: 0 })
        .execute(),
    ).rejects.toThrow(/policy_type_protectors_expiry_months_check/);
    await expect(
      owner
        .insertInto("policyTypeProtectors")
        .values({ ...row, protectorTypeId: type.id, expiryMonths: 12 })
        .execute(),
    ).rejects.toThrow(/policy_type_protectors_check/);
  });

  it("let the server a deploy behind hand back a Type that has them, and edit it", async () => {
    const type = await added("Older protected leave");
    const maternity = await added("Older maternity leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(
      id,
      type.id,
      protecting([{ typeId: maternity.id, expiryMonths: 12 }]),
    );

    // As the server a deploy behind writes, knowing nothing of them, as
    // the App's role.
    await db
      .updateTable("policyTypes")
      .set({ allowance: "20" })
      .where("policyId", "=", id)
      .where("typeId", "=", type.id)
      .execute();
    await db
      .deleteFrom("policyTypes")
      .where("policyId", "=", id)
      .where("typeId", "=", type.id)
      .execute();

    expect((await data.defaultPolicy()).entries).not.toHaveProperty(type.id);
    expect(
      await owner
        .selectFrom("policyTypeProtectors")
        .selectAll()
        .where("typeId", "=", type.id)
        .execute(),
    ).toEqual([]);
  });
});

describe("a Type counted per Arrival", () => {
  /** Maternity leave as the UK sets it: 52 weeks, from 11 weeks before to a year after, one Block. */
  const maternity: TypeSettings = {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "arrival",
      unit: "weeks",
      allowance: 52,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
      mostBlocks: 1,
    },
  };

  it("is set with its unit, Allowances, Window and Blocks, and said in the Policy's Change", async () => {
    const type = await added("Arrival maternity leave");
    const { id } = await data.defaultPolicy();
    const parental: TypeSettings = {
      ...maternity,
      counting: {
        per: "arrival",
        unit: "days",
        allowance: 60.5,
        allowanceForSeveral: 90,
        window: { opensWeeksBefore: 0, closes: { count: 18, unit: "months" } },
        mostBlocks: null,
      },
    };

    await data.setPolicyType(id, type.id, parental);

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(parental);
    const [change] = await policyHistory(id);
    expect(change.after).toEqual({
      [type.id]: {
        approval: true,
        backdating: "unlimited",
        backdatingDays: null,
        counts: false,
        allowance: null,
        carryOverCap: null,
        carryOverExpiryMonths: null,
        carryOverDeficit: false,
        arrivalUnit: "days",
        arrivalAllowance: 60.5,
        arrivalAllowanceForSeveral: 90,
        windowOpensWeeks: 0,
        windowCloses: 18,
        windowClosesUnit: "months",
        mostBlocks: null,
      },
    });
  });

  it("always needs approval and is backdated without limit, whatever's asked", async () => {
    const type = await added("Arrival paternity leave");
    const { id } = await data.defaultPolicy();

    await data.setPolicyType(id, type.id, {
      ...maternity,
      approval: false,
      backdating: "none",
    });

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(maternity);
  });

  it("has no limit but the Window, or an Allowance of none", async () => {
    const childcare = await added("Arrival childcare leave");
    const given = await added("Arrival given leave");
    const { id } = await data.defaultPolicy();
    const unlimited: TypeSettings = {
      ...maternity,
      counting: {
        ...maternity.counting,
        allowance: null,
      } as TypeSettings["counting"],
    };
    const none: TypeSettings = {
      ...maternity,
      counting: {
        ...maternity.counting,
        allowance: 0,
      } as TypeSettings["counting"],
    };

    await data.setPolicyType(id, childcare.id, unlimited);
    await data.setPolicyType(id, given.id, none);

    const { entries } = await data.defaultPolicy();
    expect(entries[childcare.id]).toEqual(unlimited);
    expect(entries[given.id]).toEqual(none);
  });

  it("turns back into a Type counted per Leave year, losing its per-Arrival settings", async () => {
    const type = await added("Arrival turned leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, maternity);

    await data.setPolicyType(id, type.id, annual);

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(annual);
  });

  it("reads to the server a deploy behind as needing approval, backdated without limit and not counting", async () => {
    const type = await added("Arrival older leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, maternity);

    const row = await owner
      .selectFrom("policyTypes")
      .select(["withdrawn", "approval", "backdating", "counts", "allowance"])
      .where("policyId", "=", id)
      .where("typeId", "=", type.id)
      .executeTakeFirstOrThrow();

    expect(row).toEqual({
      withdrawn: false,
      approval: true,
      backdating: "unlimited",
      counts: false,
      allowance: null,
    });
  });

  it("takes the server a deploy behind's writes, which replace it wholly", async () => {
    const counted = await added("Arrival recounted leave");
    const dropped = await added("Arrival dropped leave");
    const country = await data.addPolicy("BW", null);
    if (!country.ok) throw new Error("Botswana was refused");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, counted.id, maternity);
    await data.setPolicyType(id, dropped.id, annual);
    await data.setPolicyType(country.value.id, dropped.id, maternity);

    // As the server a deploy behind writes them, without the per-Arrival
    // columns: an upsert of a whole set, and a withdrawal.
    const older = {
      withdrawn: false,
      approval: true,
      backdating: "none",
      backdatingDays: null,
      counts: true,
      allowance: "25",
    } as const;
    await owner
      .insertInto("policyTypes")
      .values({ policyId: id, typeId: counted.id, ...older })
      .onConflict((oc) => oc.columns(["policyId", "typeId"]).doUpdateSet(older))
      .execute();
    const withdrawn = {
      withdrawn: true,
      approval: null,
      backdating: null,
      backdatingDays: null,
      counts: null,
      allowance: null,
    };
    await owner
      .insertInto("policyTypes")
      .values({ policyId: country.value.id, typeId: dropped.id, ...withdrawn })
      .onConflict((oc) =>
        oc.columns(["policyId", "typeId"]).doUpdateSet(withdrawn),
      )
      .execute();

    // Its unit, days from its per-Arrival setting, is kept as its own.
    expect((await data.defaultPolicy()).entries[counted.id]).toEqual({
      ...annual,
      counting: { ...annual.counting, unit: "days" },
    });
    const policy = await data.policyAt("BW", null);
    expect(policy?.entries[dropped.id]).toBe("withdrawn");
  });

  it("is had whole, and only by a row that needs approval, backdated without limit and not counting, by the check", async () => {
    const type = await added("Arrival checked leave");
    const { id } = await data.defaultPolicy();
    const row = {
      policyId: id,
      typeId: type.id,
      approval: true,
      backdating: "unlimited",
      counts: false,
      arrivalUnit: "weeks",
      arrivalAllowance: "52",
      windowOpensWeeks: 11,
      windowCloses: 1,
      windowClosesUnit: "years",
    } as const;
    const refused = (
      values: Record<string, unknown>,
      check = /policy_types_arrival_check/,
    ) =>
      expect(
        owner
          .insertInto("policyTypes")
          .values({ ...row, ...values })
          .execute(),
      ).rejects.toThrow(check);

    await refused({ approval: false });
    await refused({ backdating: "none" });
    await refused({ counts: true, allowance: "20" });
    await refused({ windowCloses: null });
    await refused({ windowOpensWeeks: null });
    await refused({ arrivalAllowance: "1.5" });
    await refused({ arrivalAllowance: null, arrivalAllowanceSeveral: "60" });
    await refused({ windowCloses: 19 });
    await refused({ windowClosesUnit: "months", windowCloses: 217 });
    await refused({ windowClosesUnit: "weeks", windowCloses: 940 });
    await refused({ mostBlocks: 0 }, /policy_types_most_blocks_check/);
    await refused({ arrivalUnit: null });
  });
});

describe("the Default no longer offering a Type", () => {
  it("deletes its row, as one Edited Change on the Policy", async () => {
    const type = await added("Gone leave");
    const { id } = await data.defaultPolicy();
    await data.setPolicyType(id, type.id, annual);

    const result = await data.clearPolicyType(id, type.id);

    expect(result.ok).toBe(true);
    const policy = await data.defaultPolicy();
    expect(policy.entries).not.toHaveProperty(type.id);
    const [change] = await policyHistory(id);
    expect(change).toMatchObject({
      kind: "edited",
      version: policy.version,
      after: { [type.id]: null },
    });
  });

  it("writes nothing for a Type it doesn't offer", async () => {
    const type = await added("Never leave");
    const { id, version } = await data.defaultPolicy();

    await data.clearPolicyType(id, type.id);

    expect((await data.defaultPolicy()).version).toBe(version);
  });
});

describe("setting the Default's Leave year", () => {
  it("sets it, as one Edited Change on the Policy, a version on", async () => {
    const { id, version } = await data.defaultPolicy();

    await data.setLeaveYear(id, { day: 6, month: 4 });

    const policy = await data.defaultPolicy();
    expect(policy.leaveYear).toEqual({ day: 6, month: 4 });
    expect(policy.version).toBe(version + 1);
    const [change] = await policyHistory(id);
    expect(change).toMatchObject({
      kind: "edited",
      before: { leaveYearMonth: 1, leaveYearDay: 1 },
      after: { leaveYearMonth: 4, leaveYearDay: 6 },
    });
    await data.setLeaveYear(id, { day: 1, month: 1 });
  });

  it("never unsets it", async () => {
    const { id } = await data.defaultPolicy();

    expect(await data.setLeaveYear(id, null)).toEqual({
      ok: false,
      failure: "leaveYearRequired",
    });
    expect((await data.defaultPolicy()).leaveYear).toEqual({
      day: 1,
      month: 1,
    });
  });

  it("writes nothing for the Leave year it has", async () => {
    const { id, version } = await data.defaultPolicy();

    await data.setLeaveYear(id, { day: 1, month: 1 });

    expect((await data.defaultPolicy()).version).toBe(version);
  });
});
