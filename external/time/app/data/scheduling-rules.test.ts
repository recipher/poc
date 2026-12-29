// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import type { SchedulingRule } from "../lib/scheduling.ts";
import { createPoliciesData } from "./policies.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Type's Scheduling rules, set with the rest of its settings in a
// Policy and read through the Effective Policy, Default/Country/Account.
// Each case uses its own Countries and Types, so none clashes with
// another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());

const acme = seededAccount("Acme Construction");

/** France's most in one Block: 4 weeks. */
const fourWeeksAtMost: SchedulingRule = {
  kind: "mostInOneBlock",
  length: { amount: 4, unit: "weeks" },
};

/** Denmark's shortest Block: 1 week. */
const aWeekAtLeast: SchedulingRule = {
  kind: "shortestBlock",
  length: { amount: 1, unit: "weeks" },
};

/** Belgium's 2 weeks and 1 week in one go, each known by its id. */
const twoWeeksInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "01JREQUIREMENT0000000000AA",
  length: { amount: 2, unit: "weeks" },
};
const aWeekInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "01JREQUIREMENT0000000000AB",
  length: { amount: 1, unit: "weeks" },
};

/** Annual leave, with `schedulingRules` where given. */
const annual = (schedulingRules?: SchedulingRule[]): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: noCarryOver,
    ...(schedulingRules && { schedulingRules }),
  },
});

async function added(name: string) {
  const result = await data.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

async function addedPolicy(country: Country, accountId: string | null = null) {
  const result = await data.addPolicy({ country, region: null, accountId });
  if (!result.ok) throw new Error(`${country} ${accountId} was refused`);
  return result.value;
}

async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await data.setPolicyType(policyId, typeId, settings, setUpDay);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

describe("a Type's Scheduling rules", () => {
  it("are set with the rest of its settings, in order, and said in the Policy's Change", async () => {
    const type = await added("Scheduled leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual());

    await set(id, type.id, annual([fourWeeksAtMost, aWeekAtLeast]));

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(
      annual([fourWeeksAtMost, aWeekAtLeast]),
    );
    const [change] = (await readHistory(db, { record: "policy", id })).changes;
    expect(change.before?.[type.id]).not.toHaveProperty("schedulingRules");
    expect(change.after[type.id]).toMatchObject({
      schedulingRules: [fourWeeksAtMost, aWeekAtLeast],
    });
  });

  it("are replaced whole, and the same ones write nothing", async () => {
    const type = await added("Replaced scheduled leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual([fourWeeksAtMost, aWeekAtLeast]));

    await set(id, type.id, annual([aWeekAtLeast]));
    const { version } = await data.defaultPolicy();
    await set(id, type.id, annual([aWeekAtLeast]));

    const policy = await data.defaultPolicy();
    expect(policy.entries[type.id]).toEqual(annual([aWeekAtLeast]));
    expect(policy.version).toBe(version);
  });

  it("keep any number of Requirements, each by its id, and a Country copying them keeps their ids", async () => {
    const type = await added("Required leave");
    const defaults = await data.defaultPolicy();
    const country = await addedPolicy("BE");
    const rules = [twoWeeksInOneGo, aWeekInOneGo, fourWeeksAtMost];

    await set(defaults.id, type.id, annual(rules));
    await set(country.id, type.id, annual(rules));

    expect((await data.defaultPolicy()).entries[type.id]).toEqual(
      annual(rules),
    );
    const { types } = effectivePolicy({
      policies: await data.policiesInUse(),
      types: [type],
      worker: { country: "BE", region: null, accountId: null },
      accountArchived: false,
    });
    expect(types[0]!.settings).toEqual(annual(rules));
    expect(
      await data.setPolicyType(
        defaults.id,
        type.id,
        annual([twoWeeksInOneGo, { ...aWeekInOneGo, id: twoWeeksInOneGo.id }]),
        setUpDay,
      ),
    ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
  });

  it("come from the lowest Policy that sets the Type, whose empty list overrides the layer above", async () => {
    const type = await added("Layered scheduled leave");
    const defaults = await data.defaultPolicy();
    const country = await addedPolicy("FR");
    const account = await addedPolicy("FR", acme);
    const rulesOf = async (accountId: string | null) => {
      const { types } = effectivePolicy({
        policies: await data.policiesInUse(),
        types: [type],
        worker: { country: "FR", region: null, accountId },
        accountArchived: false,
      });
      const { counting } = types[0]!.settings;
      return counting.per === "leaveYear"
        ? (counting.schedulingRules ?? [])
        : undefined;
    };

    await set(defaults.id, type.id, annual([aWeekAtLeast]));
    expect(await rulesOf(acme)).toEqual([aWeekAtLeast]);
    await set(country.id, type.id, annual([fourWeeksAtMost]));
    expect(await rulesOf(null)).toEqual([fourWeeksAtMost]);
    expect(await rulesOf(acme)).toEqual([fourWeeksAtMost]);
    await set(account.id, type.id, annual([]));
    expect(await rulesOf(acme)).toEqual([]);
    expect(await rulesOf(null)).toEqual([fourWeeksAtMost]);
    await data.clearPolicyType(account.id, type.id, setUpDay);
    expect(await rulesOf(acme)).toEqual([fourWeeksAtMost]);
  });

  it("go when the Type stops counting per Leave year, or is handed back or withdrawn", async () => {
    const type = await added("Dropped scheduled leave");
    const country = await addedPolicy("BE");
    await set(country.id, type.id, annual([fourWeeksAtMost]));

    await set(country.id, type.id, { ...annual(), counting: doesNotCount });
    await set(country.id, type.id, annual());
    expect(
      (await data.policyAt({ country: "BE", region: null, accountId: null }))!
        .entries[type.id],
    ).toEqual(annual());

    const stored = () =>
      owner
        .selectFrom("policyTypeSchedulingRules")
        .selectAll()
        .where("typeId", "=", type.id)
        .execute();
    await set(country.id, type.id, annual([fourWeeksAtMost]));
    await data.clearPolicyType(country.id, type.id, setUpDay);
    expect(await stored()).toEqual([]);

    await set(country.id, type.id, annual([fourWeeksAtMost]));
    const withdrawn = await data.withdrawPolicyType(
      country.id,
      type.id,
      setUpDay,
    );
    expect(withdrawn.ok).toBe(true);
    expect(await stored()).toEqual([]);
    expect(
      (await data.policyAt({ country: "BE", region: null, accountId: null }))!
        .entries[type.id],
    ).toBe("withdrawn");
  });

  it("refuse a second Limit of the same kind and a malformed length, and save contradictions", async () => {
    const type = await added("Refused scheduled leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual());
    const { version } = await data.defaultPolicy();

    expect(
      await data.setPolicyType(
        id,
        type.id,
        annual([fourWeeksAtMost, fourWeeksAtMost]),
        setUpDay,
      ),
    ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
    expect(
      await data.setPolicyType(
        id,
        type.id,
        annual([
          { kind: "shortestBlock", length: { amount: 1.5, unit: "weeks" } },
        ]),
        setUpDay,
      ),
    ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
    expect((await data.defaultPolicy()).version).toBe(version);

    const contradicting = annual([
      fourWeeksAtMost,
      { kind: "shortestBlock", length: { amount: 5, unit: "weeks" } },
    ]);
    await set(id, type.id, contradicting);
    expect((await data.defaultPolicy()).entries[type.id]).toEqual(
      contradicting,
    );
  });

  it("keep to one Limit of a kind and whole weeks or half days, by the checks", async () => {
    const type = await added("Checked scheduled leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual());
    const row = { policyId: id, typeId: type.id };

    await expect(
      owner
        .insertInto("policyTypeSchedulingRules")
        .values({
          ...row,
          position: 0,
          kind: "shortestBlock",
          length: "1.5",
          lengthUnit: "weeks",
        })
        .execute(),
    ).rejects.toThrow(/policy_type_scheduling_rules_length_check/);
    await expect(
      owner
        .insertInto("policyTypeSchedulingRules")
        .values({
          ...row,
          position: 0,
          kind: "shortestBlock",
          length: "0",
          lengthUnit: "days",
        })
        .execute(),
    ).rejects.toThrow(/policy_type_scheduling_rules_length_check/);
    await owner
      .insertInto("policyTypeSchedulingRules")
      .values({
        ...row,
        position: 0,
        kind: "shortestBlock",
        length: "2.5",
        lengthUnit: "days",
      })
      .execute();
    await expect(
      owner
        .insertInto("policyTypeSchedulingRules")
        .values({
          ...row,
          position: 1,
          kind: "shortestBlock",
          length: "1",
          lengthUnit: "weeks",
        })
        .execute(),
    ).rejects.toThrow(/policy_type_scheduling_rules_limit_key/);
  });

  it("take every kind by the checks, Requirements and notice alike, a Requirement's id once", async () => {
    const type = await added("Every kind of scheduled leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual());
    const row = { policyId: id, typeId: type.id };

    await owner
      .insertInto("policyTypeSchedulingRules")
      .values([
        {
          ...row,
          position: 0,
          id: "first-requirement",
          kind: "requirement",
          length: "2",
          lengthUnit: "weeks",
        },
        {
          ...row,
          position: 1,
          id: "second-requirement",
          kind: "requirement",
          length: "7.5",
          lengthUnit: "days",
        },
        {
          ...row,
          position: 2,
          kind: "notice",
          length: "3",
          lengthUnit: "months",
        },
        {
          ...row,
          position: 3,
          kind: "mostInOneBlock",
          length: "4",
          lengthUnit: "weeks",
        },
      ])
      .execute();
    expect(
      (
        await owner
          .selectFrom("policyTypeSchedulingRules")
          .select(["kind", "id"])
          .where("policyId", "=", id)
          .where("typeId", "=", type.id)
          .orderBy("position")
          .execute()
      ).map(({ kind }) => kind),
    ).toEqual(["requirement", "requirement", "notice", "mostInOneBlock"]);
    await expect(
      owner
        .insertInto("policyTypeSchedulingRules")
        .values({
          ...row,
          position: 4,
          id: "first-requirement",
          kind: "requirement",
          length: "1",
          lengthUnit: "weeks",
        })
        .execute(),
    ).rejects.toThrow(/policy_type_scheduling_rules_id_key/);
    await expect(
      owner
        .insertInto("policyTypeSchedulingRules")
        .values({
          ...row,
          position: 4,
          kind: "requirement",
          length: "1",
          lengthUnit: "months",
        })
        .execute(),
    ).rejects.toThrow(/policy_type_scheduling_rules_length_check/);
  });

  describe("a Requirement's Season", () => {
    /** Denmark's 3 weeks in one go between 1 May and 30 September. */
    const danishSummer: SchedulingRule = {
      kind: "requirement",
      id: "01JREQUIREMENT0000000000DK",
      length: { amount: 3, unit: "weeks" },
      season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
    };
    /** One across 31 December. */
    const winter: SchedulingRule = {
      kind: "requirement",
      id: "01JREQUIREMENT0000000000WI",
      length: { amount: 1, unit: "weeks" },
      season: { from: { day: 1, month: 11 }, to: { day: 31, month: 3 } },
    };

    it("is saved and read with its Requirement, and in the Policy's Change", async () => {
      const type = await added("Seasonal leave");
      const { id } = await data.defaultPolicy();
      await set(id, type.id, annual());

      await set(id, type.id, annual([danishSummer, winter, aWeekInOneGo]));

      expect((await data.defaultPolicy()).entries[type.id]).toEqual(
        annual([danishSummer, winter, aWeekInOneGo]),
      );
      const [change] = (await readHistory(db, { record: "policy", id }))
        .changes;
      expect(change.after[type.id]).toMatchObject({
        schedulingRules: [danishSummer, winter, aWeekInOneGo],
      });
    });

    it("is refused for a whole year or on 29 February, by the actions and the checks", async () => {
      const type = await added("Refused seasonal leave");
      const { id } = await data.defaultPolicy();
      await set(id, type.id, annual());
      const between = (
        from: [number, number],
        to: [number, number],
      ): SchedulingRule => ({
        ...danishSummer,
        season: {
          from: { day: from[0], month: from[1] },
          to: { day: to[0], month: to[1] },
        },
      });

      for (const season of [
        between([1, 9], [31, 8]),
        between([29, 2], [30, 9]),
        between([31, 4], [30, 9]),
      ]) {
        expect(
          await data.setPolicyType(id, type.id, annual([season]), setUpDay),
        ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
      }

      const row = {
        policyId: id,
        typeId: type.id,
        kind: "requirement" as const,
        length: "3",
        lengthUnit: "weeks" as const,
      };
      const season = (
        fromDay: number | null,
        fromMonth: number | null,
        toDay: number | null,
        toMonth: number | null,
      ) => ({
        seasonFromDay: fromDay,
        seasonFromMonth: fromMonth,
        seasonToDay: toDay,
        seasonToMonth: toMonth,
      });
      await owner
        .insertInto("policyTypeSchedulingRules")
        .values({ ...row, position: 0, ...season(1, 11, 31, 3) })
        .execute();
      for (const [position, refused] of [
        season(29, 2, 30, 9),
        season(1, 5, 31, 4),
        season(1, 9, 31, 8),
        season(1, 5, null, null),
        season(1, 13, 30, 9),
      ].entries()) {
        await expect(
          owner
            .insertInto("policyTypeSchedulingRules")
            .values({ ...row, position: position + 1, ...refused })
            .execute(),
        ).rejects.toThrow(/policy_type_scheduling_rules_season_check/);
      }
      await expect(
        owner
          .insertInto("policyTypeSchedulingRules")
          .values({
            ...row,
            position: 9,
            kind: "mostInOneBlock",
            ...season(1, 5, 30, 9),
          })
          .execute(),
      ).rejects.toThrow(/policy_type_scheduling_rules_season_check/);
    });
  });

  it("let the server a deploy behind edit a Type that has them, and hand it back", async () => {
    const type = await added("Older scheduled leave");
    const { id } = await data.defaultPolicy();
    await set(id, type.id, annual([fourWeeksAtMost]));

    // As the server a deploy behind writes, knowing nothing of them, as
    // the App's role.
    await db
      .updateTable("policyTypes")
      .set({ allowance: "20" })
      .where("policyId", "=", id)
      .where("typeId", "=", type.id)
      .execute();
    expect((await data.defaultPolicy()).entries[type.id]).toMatchObject({
      counting: { allowance: 20, schedulingRules: [fourWeeksAtMost] },
    });
    await db
      .deleteFrom("policyTypes")
      .where("policyId", "=", id)
      .where("typeId", "=", type.id)
      .execute();

    expect((await data.defaultPolicy()).entries).not.toHaveProperty(type.id);
  });

  describe("notice", () => {
    /** Denmark's notice otherwise: 1 month. */
    const aMonthsNotice: SchedulingRule = {
      kind: "notice",
      length: { amount: 1, unit: "months" },
    };

    it("is set and read in whole days, weeks or months, beside the other Limits", async () => {
      const type = await added("Noticed leave");
      const { id } = await data.defaultPolicy();
      await set(id, type.id, annual());

      await set(id, type.id, annual([aMonthsNotice, fourWeeksAtMost]));

      expect((await data.defaultPolicy()).entries[type.id]).toEqual(
        annual([aMonthsNotice, fourWeeksAtMost]),
      );
    });

    it("refuses a second untied one, and notice in half days", async () => {
      const type = await added("Refused noticed leave");
      const { id } = await data.defaultPolicy();
      await set(id, type.id, annual());

      expect(
        await data.setPolicyType(
          id,
          type.id,
          annual([
            aMonthsNotice,
            { kind: "notice", length: { amount: 3, unit: "weeks" } },
          ]),
          setUpDay,
        ),
      ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
      expect(
        await data.setPolicyType(
          id,
          type.id,
          annual([{ kind: "notice", length: { amount: 2.5, unit: "days" } }]),
          setUpDay,
        ),
      ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
    });

    it("keeps to one untied notice, in whole units, months notice's alone, by the checks", async () => {
      const type = await added("Checked noticed leave");
      const { id } = await data.defaultPolicy();
      await set(id, type.id, annual());
      const row = { policyId: id, typeId: type.id };
      const insert = (
        position: number,
        kind: SchedulingRule["kind"],
        length: string,
        lengthUnit: SchedulingRule["length"]["unit"],
      ) =>
        owner
          .insertInto("policyTypeSchedulingRules")
          .values({ ...row, position, kind, length, lengthUnit })
          .execute();

      await expect(insert(0, "notice", "2.5", "days")).rejects.toThrow(
        /policy_type_scheduling_rules_length_check/,
      );
      await expect(insert(0, "notice", "13", "months")).rejects.toThrow(
        /policy_type_scheduling_rules_length_check/,
      );
      await expect(insert(0, "shortestBlock", "1", "months")).rejects.toThrow(
        /policy_type_scheduling_rules_length_check/,
      );
      await insert(0, "notice", "3", "months");
      await expect(insert(1, "notice", "10", "days")).rejects.toThrow(
        /policy_type_scheduling_rules_notice_key/,
      );
    });

    describe("tied to a Requirement", () => {
      /** Denmark's 3 weeks in one go, and its 3 months' notice for them. */
      const summer: SchedulingRule = {
        kind: "requirement",
        id: "01JREQUIREMENT0000000000DK",
        length: { amount: 3, unit: "weeks" },
        season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
      };
      const summerNotice: SchedulingRule = {
        kind: "notice",
        length: { amount: 3, unit: "months" },
        tiedTo: summer.id,
      };

      it("is set and read beside the untied one, and said in the Policy's Change", async () => {
        const type = await added("Tied noticed leave");
        const { id } = await data.defaultPolicy();
        await set(id, type.id, annual());

        const denmark = [summer, aWeekAtLeast, summerNotice, aMonthsNotice];
        await set(id, type.id, annual(denmark));

        expect((await data.defaultPolicy()).entries[type.id]).toEqual(
          annual(denmark),
        );
        const [change] = (await readHistory(db, { record: "policy", id }))
          .changes;
        expect(change.after[type.id]).toMatchObject({
          schedulingRules: denmark,
        });
      });

      it("is refused as a second tie to the same Requirement", async () => {
        const type = await added("Twice tied noticed leave");
        const { id } = await data.defaultPolicy();
        await set(id, type.id, annual());

        expect(
          await data.setPolicyType(
            id,
            type.id,
            annual([
              summer,
              summerNotice,
              { ...aMonthsNotice, tiedTo: summer.id },
            ]),
            setUpDay,
          ),
        ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
      });

      it("is removed with its Requirement", async () => {
        const type = await added("Untied noticed leave");
        const { id } = await data.defaultPolicy();
        await set(id, type.id, annual([summer, summerNotice, aMonthsNotice]));

        // Saved without the Requirement, the notice tied to it goes too.
        await set(id, type.id, annual([summerNotice, aMonthsNotice]));
        expect((await data.defaultPolicy()).entries[type.id]).toEqual(
          annual([aMonthsNotice]),
        );

        // And by the checks, a Requirement's row deleted takes it along.
        await set(id, type.id, annual([summer, summerNotice]));
        await owner
          .deleteFrom("policyTypeSchedulingRules")
          .where("policyId", "=", id)
          .where("typeId", "=", type.id)
          .where("kind", "=", "requirement")
          .execute();
        expect((await data.defaultPolicy()).entries[type.id]).toEqual(annual());
      });

      it("keeps to one notice tied to each Requirement, and ties to a Requirement of the Type, by the checks", async () => {
        const type = await added("Checked tied noticed leave");
        const { id } = await data.defaultPolicy();
        await set(id, type.id, annual([summer, aWeekInOneGo]));
        const insert = (
          position: number,
          tiedTo: string,
          kind: SchedulingRule["kind"] = "notice",
        ) =>
          owner
            .insertInto("policyTypeSchedulingRules")
            .values({
              policyId: id,
              typeId: type.id,
              position,
              kind,
              length: "1",
              lengthUnit: kind === "notice" ? "months" : "weeks",
              tiedTo,
            })
            .execute();

        await insert(2, summer.id);
        await insert(3, aWeekInOneGo.id);
        await expect(insert(4, summer.id)).rejects.toThrow(
          /policy_type_scheduling_rules_notice_key/,
        );
        await expect(insert(4, "nothing")).rejects.toThrow(
          /policy_type_scheduling_rules_tied_to_fkey/,
        );
        await expect(insert(4, summer.id, "shortestBlock")).rejects.toThrow(
          /policy_type_scheduling_rules_tied_to_check/,
        );
      });
    });
  });
});
