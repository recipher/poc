// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { migrations } from "../../db/migrations/index.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import {
  noCarryOver,
  settingsValues,
  type TypeSettings,
} from "../lib/policies.ts";
import type { SchedulingRule, TotalRequirement } from "../lib/scheduling.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { typeSettingsInput } from "./policy-input.server.ts";
import { remindRequirements } from "./requirement-reminders.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// A Requirement of a total (ADR 0099) in a Policy: set, read, layered and
// refused by the actions and the checks, then how a Worker's days carried
// into the Leave year count towards it, and that the job reminds nobody.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const fourWeeks: TotalRequirement = {
  kind: "total",
  id: "01JREQUIREMENT0000000000TT",
  length: { amount: 4, unit: "weeks" },
};
const summer: SchedulingRule = {
  kind: "requirement",
  id: "01JREQUIREMENT0000000000DK",
  length: { amount: 3, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
};

const annual = (schedulingRules: SchedulingRule[]): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: noCarryOver,
    ...(schedulingRules.length > 0 && { schedulingRules }),
  },
});

async function added(name: string) {
  const result = await policies.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

const defaultId = async () => (await policies.defaultPolicy()).id;

describe("a Requirement of a total in a Policy", () => {
  it("is set and read by its id, said in the Policy's Change, and removed", async () => {
    const type = await added("Totalled leave");
    const id = await defaultId();
    await policies.setPolicyType(id, type.id, annual([]));

    await policies.setPolicyType(id, type.id, annual([summer, fourWeeks]));

    expect((await policies.defaultPolicy()).entries[type.id]).toEqual(
      annual([summer, fourWeeks]),
    );
    const [change] = (await readHistory(db, { record: "policy", id })).changes;
    expect(change.after[type.id]).toMatchObject({
      schedulingRules: [summer, fourWeeks],
    });

    await policies.setPolicyType(id, type.id, annual([summer]));
    expect((await policies.defaultPolicy()).entries[type.id]).toEqual(
      annual([summer]),
    );
  });

  it("comes from the lowest Policy that sets the Type", async () => {
    const type = await added("Layered totalled leave");
    await policies.setPolicyType(
      await defaultId(),
      type.id,
      annual([fourWeeks]),
    );
    const country = await policies.addPolicy("SE", null);
    if (!country.ok) throw new Error("Sweden was refused");
    const rulesIn = async () => {
      const { types } = effectivePolicy({
        policies: await policies.policiesInUse(),
        types: [type],
        worker: { country: "SE", accountId: null },
        accountArchived: false,
      });
      return types[0]!.settings;
    };
    expect(await rulesIn()).toEqual(annual([fourWeeks]));

    const twoWeeks: SchedulingRule = {
      ...fourWeeks,
      length: { amount: 2, unit: "weeks" },
    };
    await policies.setPolicyType(country.value.id, type.id, annual([twoWeeks]));
    expect(await rulesIn()).toEqual(annual([twoWeeks]));
  });

  it("is refused as a second, with a Season, or with notice tied to it, by the action", async () => {
    const sent = (rules: readonly object[]) => {
      const parsed = typeSettingsInput.safeParse({
        ...settingsValues(annual([])),
        schedulingRules: JSON.stringify(rules),
      });
      return parsed.success
        ? "taken"
        : parsed.error.issues.map(({ path, message }) => [path[0], message]);
    };

    expect(sent([summer, fourWeeks])).toBe("taken");
    expect(sent([fourWeeks, { ...fourWeeks, id: "another" }])).toEqual([
      ["schedulingRules", expect.stringMatching(/^A Type has one Total, /)],
    ]);
    expect(
      sent([
        {
          ...fourWeeks,
          season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
        },
      ]),
    ).toEqual([["schedulingRules", expect.any(String)]]);
    const tied: SchedulingRule = {
      kind: "notice",
      length: { amount: 3, unit: "months" },
      tiedTo: fourWeeks.id,
    };
    expect(sent([fourWeeks, tied])).toEqual([
      [
        "schedulingRules",
        "Tie each Notice to one of the Type’s Requirements in one go, or to any Time off",
      ],
    ]);

    const type = await added("Refused totalled leave");
    expect(
      await policies.setPolicyType(
        await defaultId(),
        type.id,
        annual([fourWeeks, tied]),
      ),
    ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
  });

  it("is refused as a second, with a Season, or with notice tied to it, by the checks", async () => {
    const type = await added("Checked totalled leave");
    const id = await defaultId();
    await policies.setPolicyType(id, type.id, annual([summer, fourWeeks]));
    const insert = (values: {
      kind: SchedulingRule["kind"];
      tiedTo?: string;
      lengthUnit?: "weeks" | "months";
      seasonFromDay?: number;
      seasonFromMonth?: number;
      seasonToDay?: number;
      seasonToMonth?: number;
    }) =>
      owner
        .insertInto("policyTypeSchedulingRules")
        .values({
          policyId: id,
          typeId: type.id,
          position: 2,
          length: "1",
          lengthUnit: "weeks",
          ...values,
        })
        .execute();

    await expect(insert({ kind: "total" })).rejects.toThrow(
      /policy_type_scheduling_rules_total_key/,
    );
    await expect(
      insert({ kind: "notice", tiedTo: fourWeeks.id }),
    ).rejects.toThrow(/policy_type_scheduling_rules_tied_to_fkey/);
    await owner
      .deleteFrom("policyTypeSchedulingRules")
      .where("typeId", "=", type.id)
      .where("kind", "=", "total")
      .execute();
    await expect(
      insert({
        kind: "total",
        seasonFromDay: 1,
        seasonFromMonth: 5,
        seasonToDay: 30,
        seasonToMonth: 9,
      }),
    ).rejects.toThrow(/policy_type_scheduling_rules_season_check/);
    await expect(
      insert({ kind: "total", lengthUnit: "months" }),
    ).rejects.toThrow(/policy_type_scheduling_rules_length_check/);
    // Still tied to a Requirement of a Block.
    await insert({ kind: "notice", tiedTo: summer.id });
  });

  it("goes with its migration when that's undone, a tied notice staying", async () => {
    const type = await added("Undone totalled leave");
    const id = await defaultId();
    const tied: SchedulingRule = {
      kind: "notice",
      length: { amount: 3, unit: "months" },
      tiedTo: summer.id,
    };
    await policies.setPolicyType(
      id,
      type.id,
      annual([summer, fourWeeks, tied]),
    );
    const migration = migrations["2026123580_add_scheduling_rules_total"]!;

    await migration.down!(owner);
    await migration.up(owner);

    expect((await policies.defaultPolicy()).entries[type.id]).toEqual(
      annual([summer, tied]),
    );
  });
});

describe("a Worker's total", () => {
  // Sione, in Tonga, which Time holds no Holidays for: Monday to Friday,
  // his Leave year from 1 January. 5 days carry out of 2026, used by the
  // end of March 2027.
  const sione = seededWorkers.find(({ name }) => name === "Sione Taufa")!;
  let typeId = "";

  const recorded = async (firstDay: string, lastDay: string) => {
    const result = await timeOff.addTimeOff(
      {
        workerId: sione.id,
        typeId,
        firstDay,
        lastDay,
        startsAfternoon: false,
        endsMorning: false,
      },
      "2027-01-11",
      { recording: true },
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  };

  beforeAll(async () => {
    typeId = (await added("Annual leave")).id;
    const settings = annual([fourWeeks]);
    await policies.setPolicyType(await defaultId(), typeId, {
      ...settings,
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [],
        },
        schedulingRules: [fourWeeks],
      },
    });
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    await makeCarryOvers(db, "2027-01-05");
    // Two weeks in February: the 5 days carried, then 5 of the year's.
    await recorded("2027-02-01", "2027-02-12");
  });

  it("counts days carried into the Leave year with the year's own", async () => {
    const { view } = await workerYearOf(
      contextOf(createTimeData(db), { policies, timeOff, today: "2027-03-01" }),
      new Request("http://time.test/my-time-off/2027"),
      { workerId: sione.id, year: "2027", path: "/my-time-off" },
    );

    const balance = view.balances.find(
      ({ year, type }) => year === 2027 && type.id === typeId,
    )!;
    // 30 days with those carried, 10 of them taken.
    expect(balance.left).toBe(20);
    expect(
      view.requirements
        .filter((requirement) => requirement.typeId === typeId)
        .map(({ line }) => line),
    ).toEqual(["4 weeks in the Leave year: 2 weeks booked, 2 still to book"]);
  });

  it("sends no reminder", async () => {
    // Every day in the last two months before the year ends.
    for (const today of ["2027-11-08", "2027-11-22", "2027-12-06"]) {
      expect(await remindRequirements(db, today)).toBe(0);
    }
  });
});
