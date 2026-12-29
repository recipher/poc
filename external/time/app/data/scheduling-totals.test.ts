// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { requirementNotYetBookedDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { migrations } from "../../db/migrations/index.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { settingsValues } from "../lib/type-settings/index.ts";
import type { SchedulingRule, TotalRequirement } from "../lib/scheduling.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createHomeData } from "./home.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { typeSettingsInput } from "./policy-input.server.ts";
import { remindRequirements } from "./requirement-reminders.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// A Requirement of a total (ADR 0099) in a Policy: set, read, layered and
// refused by the actions and the checks, then how a Worker's days carried
// into the Leave year count towards it, and when the job reminds them of it.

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
    await policies.setPolicyType(id, type.id, annual([]), setUpDay);

    await policies.setPolicyType(
      id,
      type.id,
      annual([summer, fourWeeks]),
      setUpDay,
    );

    expect((await policies.defaultPolicy()).entries[type.id]).toEqual(
      annual([summer, fourWeeks]),
    );
    const [change] = (await readHistory(db, { record: "policy", id })).changes;
    expect(change.after[type.id]).toMatchObject({
      schedulingRules: [summer, fourWeeks],
    });

    await policies.setPolicyType(id, type.id, annual([summer]), setUpDay);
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
      setUpDay,
    );
    const country = await policies.addPolicy({
      country: "SE",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Sweden was refused");
    const rulesIn = async () => {
      const { types } = effectivePolicy({
        policies: await policies.policiesInUse(),
        types: [type],
        worker: { country: "SE", region: null, accountId: null },
        accountArchived: false,
      });
      return types[0]!.settings;
    };
    expect(await rulesIn()).toEqual(annual([fourWeeks]));

    const twoWeeks: SchedulingRule = {
      ...fourWeeks,
      length: { amount: 2, unit: "weeks" },
    };
    await policies.setPolicyType(
      country.value.id,
      type.id,
      annual([twoWeeks]),
      setUpDay,
    );
    expect(await rulesIn()).toEqual(annual([twoWeeks]));
  });

  it("is refused as a second, with a Season, or with notice tied to it, by the action", async () => {
    const sent = (rules: readonly object[]) => {
      const parsed = typeSettingsInput.safeParse({
        ...settingsValues(annual([]), "days"),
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
        setUpDay,
      ),
    ).toEqual({ ok: false, failure: "schedulingRulesRefused" });
  });

  it("is refused as a second, with a Season, or with notice tied to it, by the checks", async () => {
    const type = await added("Checked totalled leave");
    const id = await defaultId();
    await policies.setPolicyType(
      id,
      type.id,
      annual([summer, fourWeeks]),
      setUpDay,
    );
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
      setUpDay,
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
  let otherTypeId = "";

  const recorded = async (
    firstDay: string,
    lastDay: string,
    ofType = typeId,
  ) => {
    const result = await timeOff.addTimeOff(
      {
        workerId: sione.id,
        typeId: ofType,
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
    await policies.setPolicyType(
      await defaultId(),
      typeId,
      {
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
      },
      setUpDay,
    );
    otherTypeId = (await added("Parental leave")).id;
    await policies.setPolicyType(
      await defaultId(),
      otherTypeId,
      {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none" },
      },
      setUpDay,
    );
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

  /** The reminders of Sione's total that a run on `today` sends. */
  const remindedOn = async (today: string) => {
    await db.deleteFrom("outbox").execute();
    await remindRequirements(db, today);
    const rows = await db
      .selectFrom("outbox")
      .select("detail")
      .where("detailType", "=", "Requirement not yet booked")
      .execute();
    return rows
      .map(({ detail }) => requirementNotYetBookedDetail.parse(detail))
      .filter(
        (detail) => detail.workerId === sione.id && detail.typeId === typeId,
      );
  };
  const employed = (dates: { startDate?: string; leavingDate?: string }) =>
    owner
      .updateTable("workerCopies")
      .set(dates)
      .where("id", "=", sione.id)
      .execute();

  afterEach(async () => {
    await owner
      .updateTable("workerCopies")
      .set({ startDate: sione.startDate, leavingDate: null })
      .where("id", "=", sione.id)
      .execute();
  });

  it("is reminded of once, with what's still to book, 28 days before the last day that fits", async () => {
    // 2 weeks are missing: from Monday 20 December to Friday 31, so it's
    // due from Monday 22 November.
    expect(await remindedOn("2027-11-21")).toEqual([]);

    expect(await remindedOn("2027-11-22")).toEqual([
      {
        id: expect.any(String),
        by: { id: "system", name: "System", email: "" },
        workerId: sione.id,
        workerName: "Sione Taufa",
        typeId,
        typeName: "Annual leave",
        leaveYear: { firstDay: "2027-01-01", lastDay: "2027-12-31" },
        rule: "4 weeks in the Leave year",
        stillToBook: "2 weeks",
        lastStart: "2027-12-20",
        paths: { worker: "/my-time-off", approvers: `/team/${sione.id}` },
      },
    ]);

    expect(await remindedOn("2027-11-23")).toEqual([]);
    expect(await remindedOn("2027-12-20")).toEqual([]);
  });

  it("is counted on Home from the day its reminder is due to the last day that fits", async () => {
    const counted = (today: string) =>
      createHomeData(db).unbookedRequirementsAmong([sione.id], today);

    expect(await counted("2027-11-21")).toBe(0);
    expect(await counted("2027-11-22")).toBe(1);
    expect(await counted("2027-12-20")).toBe(1);
    expect(await counted("2027-12-21")).toBe(0);
  });

  it("is reminded of by the next run after one missed, up to the last day that fits", async () => {
    // Nothing booked in 2028: from Monday 4 December to Friday 29, so due
    // from Monday 6 November, whose run is missed.
    expect(await remindedOn("2028-11-09")).toMatchObject([
      { stillToBook: "4 weeks", lastStart: "2028-12-04" },
    ]);
    // 2029's is Tuesday 4 December.
    expect(await remindedOn("2029-12-05")).toEqual([]);
  });

  it("isn't reminded of once it's booked", async () => {
    await recorded("2030-03-04", "2030-03-15");
    await recorded("2030-07-01", "2030-07-12");

    // With nothing booked, it would be from Wednesday 4 December.
    expect(await remindedOn("2030-12-02")).toEqual([]);
  });

  it("is reminded of while it still fits before other Time off, and not once it no longer does", async () => {
    // Parental leave from Monday 1 September 2031 into 2032 leaves the 4
    // weeks from Monday 4 August.
    await recorded("2031-09-01", "2032-12-10", otherTypeId);

    expect(await remindedOn("2031-07-06")).toEqual([]);
    expect(await remindedOn("2031-07-07")).toMatchObject([
      { stillToBook: "4 weeks", lastStart: "2031-08-04" },
    ]);
    // 2032 has only the 15 Working days after Friday 10 December.
    for (const today of ["2032-11-15", "2032-12-03", "2032-12-13"]) {
      expect(await remindedOn(today)).toEqual([]);
    }
  });

  it("isn't reminded of where it doesn't apply, or the Worker has left", async () => {
    // Starting on Friday 30 December 2033, 2 of 365 days: cut to nothing.
    await employed({ startDate: "2033-12-30" });
    expect(await remindedOn("2033-12-05")).toEqual([]);

    await employed({ startDate: sione.startDate, leavingDate: "2034-11-24" });
    expect(await remindedOn("2034-12-01")).toEqual([]);
  });
});
