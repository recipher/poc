// @vitest-environment node
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import {
  type Counting,
  doesNotCount,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies.ts";
import { leaveYearFixtures } from "../test/leave-year-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import type { PolicySetup } from "./policies-data.ts";
import { createPoliciesData } from "./policies.server.ts";
import { workersUnder } from "./affected-workers.server.ts";

// Region Policies, and an Account's for one Region (ADR 0121), written and
// read through Time's data. Each case uses its own Countries.

const fixtures = await leaveYearFixtures();
const { db, alice, announced, hired, asks, carryOversOf } = fixtures;
const recounts = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, recounts);

const today = "2026-06-15";
const acme = seededAccount("Acme Construction");
const cobalt = seededAccount("Cobalt Facilities");

/** The Policy at a layer, added if there's none. */
async function policyIn(
  country: Country,
  region: string | null = null,
  accountId: string | null = null,
) {
  const added = await policies.addPolicy({ country, region, accountId });
  if (!added.ok) throw new Error(added.failure);
  return added.value;
}

let types = 0;
async function aType() {
  const added = await policies.addType({
    name: `Region leave ${++types}`,
    family: "leave",
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

const settings = (counting: Counting): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting,
});
const perYear = (
  allowance: number,
  more: Partial<PerLeaveYear> = {},
): TypeSettings =>
  settings({
    per: "leaveYear",
    allowance,
    carryOver: noCarryOver,
    ...more,
  });

async function sets(
  policy: { id: string },
  typeId: string,
  to: TypeSettings,
  on = today,
) {
  const set = await policies.setPolicyType(policy.id, typeId, to, on);
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
}

const ok = { ok: true };
const history = async ({ id }: { id: string }) =>
  (await readHistory(db, { record: "policy", id })).changes;

const emptySetup: PolicySetup = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
  inheritedUnits: {},
};

describe("adding a Policy for a Region", () => {
  it("starts it empty, with its Added Change naming the Region, and adds its Country's when there's none", async () => {
    const policy = await policyIn("CA", "CA-QC");

    expect(policy).toMatchObject({
      country: "CA",
      region: "CA-QC",
      accountId: null,
      entries: {},
      version: 1,
    });
    expect(
      await policies.policyAt({
        country: "CA",
        region: "CA-QC",
        accountId: null,
      }),
    ).toEqual(policy);
    const country = await policies.policyAt({
      country: "CA",
      region: null,
      accountId: null,
    });
    expect(country).toMatchObject({ region: null, entries: {} });
    expect(country!.id).not.toBe(policy.id);
    expect(await history(policy)).toMatchObject([
      { kind: "added", by: alice, after: { country: "CA", region: "CA-QC" } },
    ]);
    // A Country's says nothing of a Region, as before there were any.
    expect((await history(country!))[0]!.after).not.toHaveProperty("region");
  });

  it("adds an Account's for it, needing neither the Region's nor the Account's for the Country", async () => {
    const policy = await policyIn("CL", "CL-RM", acme);

    expect(policy).toMatchObject({ region: "CL-RM", accountId: acme });
    expect(
      await policies.policyAt({
        country: "CL",
        region: "CL-RM",
        accountId: acme,
      }),
    ).toEqual(policy);
    expect(
      await policies.policyAt({ country: "CL", region: null, accountId: null }),
    ).toBeDefined();
    expect(
      await policies.policyAt({
        country: "CL",
        region: "CL-RM",
        accountId: null,
      }),
    ).toBeUndefined();
    expect(
      await policies.policyAt({ country: "CL", region: null, accountId: acme }),
    ).toBeUndefined();
  });

  it("changes nothing for an Account's Workers outside the Region it's for", async () => {
    const type = await aType();
    await sets(await policyIn("NO"), type, perYear(3));
    const at = (region: string | null, accountId = acme) =>
      hired("2026-01-01", { country: "NO", region, accountId });
    const [inside, outside, none, anothers] = [
      await at("NO-03"),
      await at("NO-46"),
      await at(null),
      await at("NO-03", cobalt),
    ];
    await sets(await policyIn("NO", "NO-03", acme), type, perYear(5));

    const allowance = async (worker: typeof inside) => {
      const found = await fixtures.timeOffOf(worker).workerPolicy(worker.id);
      return found!.policy.types.find((one) => one.type.id === type)?.settings
        .counting;
    };
    expect(await allowance(inside)).toMatchObject({ allowance: 5 });
    for (const worker of [outside, none, anothers]) {
      expect(await allowance(worker)).toMatchObject({ allowance: 3 });
    }
  });

  it("gives the one there already, and revives one removed under its id", async () => {
    const first = await policyIn("CA", "CA-ON");
    expect(await policyIn("CA", "CA-ON")).toEqual(first);

    expect(await policies.removePolicy(first.id)).toMatchObject(ok);
    expect(
      await policies.policyAt({
        country: "CA",
        region: "CA-ON",
        accountId: null,
      }),
    ).toBeUndefined();

    expect((await policyIn("CA", "CA-ON")).id).toBe(first.id);
  });

  it("refuses a Region of another Country, or none there is, and an Account Time doesn't know", async () => {
    for (const region of ["US-CA", "PE-XX", "nowhere"]) {
      expect(
        await policies.addPolicy({ country: "PE", region, accountId: null }),
      ).toEqual({
        ok: false,
        failure: "regionNotFound",
      });
    }
    expect(
      await policies.addPolicyWith(
        { country: "PE", region: "US-CA", accountId: null },
        emptySetup,
        today,
      ),
    ).toEqual({ ok: false, failure: "regionNotFound" });
    expect(
      await policies.addPolicy({
        country: "PE",
        region: "PE-LIM",
        accountId: "01KZ00000000000000000000ZZ",
      }),
    ).toEqual({ ok: false, failure: "accountNotFound" });
    expect(
      await policies.policyAt({ country: "PE", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("sets one up in one go, once, its amounts in its Country's unit", async () => {
    const type = await aType();
    await sets(await policyIn("AR"), type, perYear(960, { unit: "hours" }));
    const setUp = (unit: "days" | "hours") =>
      policies.addPolicyWith(
        { country: "AR", region: "AR-B", accountId: null },
        {
          ...emptySetup,
          entries: { [type]: perYear(1200) },
          inheritedUnits: { [type]: unit },
        },
        today,
      );

    expect(await setUp("days")).toMatchObject({
      failure: "refused",
      refusal: { failure: "unitChanged", unit: "hours" },
    });
    expect(
      await policies.policyAt({
        country: "AR",
        region: "AR-B",
        accountId: null,
      }),
    ).toBeUndefined();
    expect(await setUp("hours")).toMatchObject({
      ok: true,
      value: { region: "AR-B", entries: { [type]: perYear(1200) } },
    });
    expect(await setUp("hours")).toEqual({ ok: false, failure: "inUse" });
  });
});

describe("removing a Policy", () => {
  it("is refused of a Country's while one for a Region, or an Account's for one, is in use under it", async () => {
    const country = await policyIn("BO");
    const region = await policyIn("BO", "BO-L");
    const account = await policyIn("BO", "BO-S", acme);
    const notEmpty = { ok: false, failure: "notEmpty" };

    expect(await policies.removePolicy(country.id)).toEqual(notEmpty);
    expect(await policies.removePolicy(region.id)).toMatchObject(ok);
    expect(await policies.removePolicy(country.id)).toEqual(notEmpty);
    expect(await policies.removePolicy(account.id)).toMatchObject(ok);
    expect(await policies.removePolicy(country.id)).toMatchObject(ok);
  });

  it("is refused of a Region's that sets a Type", async () => {
    const region = await policyIn("BO", "BO-C");
    await sets(region, await aType(), perYear(5));

    expect(await policies.removePolicy(region.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });
  });
});

describe("the list of Policies, and the Workers under each", () => {
  it("has a Country's, its Accounts', each with its own for a Region after, then each Region's, and counts each one's Workers", async () => {
    await policyIn("PH", "PH-07");
    await policyIn("PH", "PH-00", cobalt);
    await policyIn("PH", "PH-00", acme);
    await policyIn("PH", "PH-00");
    await policyIn("PH", null, acme);
    const at = (region: string | null, accountId: string | null) =>
      hired("2026-01-01", { country: "PH", region, accountId });
    const [none, nobodys, acmes] = [
      await at(null, acme),
      await at("PH-00", null),
      await at("PH-00", acme),
    ];
    await at("PH-07", acme);

    const listed = (await policies.listPolicies()).filter(
      ({ country }) => country === "PH",
    );

    expect(
      listed.map(({ region, accountName, workers }) => [
        region,
        accountName,
        workers,
      ]),
    ).toEqual([
      // One is the seed's.
      [null, null, 5],
      [null, "Acme Construction", 3],
      ["PH-00", "Acme Construction", 1],
      ["PH-00", "Cobalt Facilities", 0],
      ["PH-07", null, 1],
      ["PH-00", null, 2],
    ]);
    const under = async (region: string | null, accountId: string | null) =>
      (
        await policies.workersUnder({ country: "PH", region, accountId })
      ).workers.map(({ id }) => id);
    expect(await under("PH-00", null)).toEqual([nobodys.id, acmes.id]);
    expect(await under("PH-00", acme)).toEqual([acmes.id]);
    expect(await under(null, acme)).toContain(none.id);
  });

  it("has the Types each sets or withdraws, by name, Archived ones aside", async () => {
    const [first, second, archived] = [
      await aType(),
      await aType(),
      await aType(),
    ];
    const region = await policyIn("VN", "VN-HN");
    await policies.setPolicyType(region.id, archived, perYear(5), setUpDay);
    await policies.setPolicyType(region.id, second, perYear(5), setUpDay);
    await policies.setPolicyType(region.id, first, perYear(5), setUpDay);
    await policies.withdrawPolicyType(region.id, first, today);
    await policies.setTypeArchived(archived, true, setUpDay);

    const listed = await policies.listPolicies();
    expect(
      listed.find(({ id }) => id === region.id)?.types.map(({ id }) => id),
    ).toEqual([first, second]);
    expect(
      listed.find(({ country, region }) => country === "VN" && !region)?.types,
    ).toEqual([]);
  });
});

describe("the Workers with no Region", () => {
  const without = async () =>
    (await policies.workersWithoutRegion({ size: 1000 })).workers.map(
      ({ id }) => id,
    );

  it("are those of a Country while it has a Region Policy, Archived ones aside", async () => {
    const at = (region: string | null, country: Country = "TH") =>
      hired("2026-01-01", { country, region });
    const [none, inRegion, elsewhere] = [
      await at(null),
      await at("TH-10"),
      await at(null, "LA"),
    ];
    const region = await policyIn("TH", "TH-20");
    expect(await without()).toContain(none.id);
    expect(await without()).not.toContain(inRegion.id);
    expect(await without()).not.toContain(elsewhere.id);

    await policies.removePolicy(region.id);
    expect(await without()).not.toContain(none.id);
  });

  it("are an Account's own alone where only it has a Policy for a Region", async () => {
    const at = (accountId: string | null) =>
      hired("2026-01-01", { country: "KH", region: null, accountId });
    const [acmes, cobalts, nobodys] = [
      await at(acme),
      await at(cobalt),
      await at(null),
    ];
    const own = await policyIn("KH", "KH-12", acme);
    expect(await without()).toContain(acmes.id);
    expect(await without()).not.toContain(cobalts.id);
    expect(await without()).not.toContain(nobodys.id);

    await policies.removePolicy(own.id);
    expect(await without()).not.toContain(acmes.id);
  });
});

describe("a Type in the layers", () => {
  it("may be withdrawn by a Region's Policy, never by an Account's", async () => {
    const type = await aType();
    await sets(await policyIn("CO"), type, perYear(15));
    const region = await policyIn("CO", "CO-ANT");
    const worker = await hired("2026-01-01", {
      country: "CO",
      region: "CO-ANT",
    });
    const offered = async () =>
      (await fixtures.timeOffOf(worker).workerPolicy(worker.id))!.policy.types //
        .some((one) => one.type.id === type);
    expect(await offered()).toBe(true);

    expect(
      await policies.withdrawPolicyType(region.id, type, setUpDay),
    ).toMatchObject(ok);

    expect(await offered()).toBe(false);
    for (const account of [
      await policyIn("CO", null, acme),
      await policyIn("CO", "CO-ANT", acme),
    ]) {
      expect(
        await policies.withdrawPolicyType(account.id, type, setUpDay),
      ).toEqual({
        ok: false,
        failure: "notCountryPolicy",
      });
    }
  });

  it("can't change unit above a Region's that leaves it, and can above an Account's a Region's alone", async () => {
    const type = await aType();
    const country = await policyIn("EC");
    await sets(country, type, perYear(15));
    await sets(await policyIn("EC", "EC-P"), type, perYear(20));

    expect(
      await policies.setPolicyType(
        country.id,
        type,
        perYear(960, { unit: "hours" }),
        setUpDay,
      ),
    ).toEqual({
      ok: false,
      failure: "unitInherited",
      policies: ["Pichincha"],
    });

    // An Account's takes it from the Country's, which its own page shows.
    await sets(await policyIn("EC", null, acme), type, perYear(18));
    await sets(
      await policyIn("EC", "EC-G"),
      type,
      perYear(960, { unit: "hours" }),
    );
    const worker = await hired("2026-01-01", {
      country: "EC",
      region: "EC-G",
      accountId: acme,
    });
    const found = await fixtures.timeOffOf(worker).workerPolicy(worker.id);
    expect(
      found!.policy.types.find((one) => one.type.id === type)!.settings
        .counting,
    ).toEqual(perYear(18).counting);
  });

  it("can't stop counting in a Region where an Account's Holidays float into it, nor they into one that doesn't", async () => {
    const type = await aType();
    await sets(await policyIn("UY"), type, perYear(20));
    const account = await policyIn("UY", null, acme);
    const region = await policyIn("UY", "UY-MO");
    const floating = { kind: "floating", typeId: type } as const;
    expect(
      await policies.setHolidays(account.id, floating, today),
    ).toMatchObject(ok);

    expect(
      await policies.withdrawPolicyType(region.id, type, setUpDay),
    ).toEqual({
      ok: false,
      failure: "holidaysFloatInto",
      policies: ["Acme Construction in Uruguay"],
    });

    await policies.setHolidays(account.id, null, today);
    await policies.withdrawPolicyType(region.id, type, setUpDay);
    expect(await policies.setHolidays(account.id, floating, today)).toEqual({
      ok: false,
      failure: "typeNotCounting",
    });
  });
});

describe("a Region's own settings", () => {
  it("have an Account's Timesheet for the Region at least the layers' above it", async () => {
    const optional = { state: "optional" } as const;
    const below = { ok: false, failure: "belowCountry" };
    const region = await policyIn("PY", "PY-1");
    const both = await policyIn("PY", "PY-1", acme);
    const elsewhere = await policyIn("PY", "PY-2", acme);
    await policies.setTimesheet(region.id, optional);

    const off = { state: "off" } as const;
    expect(await policies.setTimesheet(both.id, off)).toEqual(below);
    expect(await policies.setTimesheet(elsewhere.id, off)).toMatchObject(ok);
    const account = await policyIn("PY", null, acme);
    await policies.setTimesheet(account.id, optional);
    expect(await policies.setTimesheet(elsewhere.id, off)).toEqual(below);
  });

  it("Recount only its own Workers' Time off in hours when its Standard day changes", async () => {
    const type = await aType();
    await sets(await policyIn("KE"), type, perYear(9600, { unit: "hours" }));
    const region = await policyIn("KE", "KE-30");
    const [there, elsewhere, nowhere] = [
      await hired("2026-01-01", { country: "KE", region: "KE-30" }),
      await hired("2026-01-01", { country: "KE", region: "KE-01" }),
      await hired("2026-01-01", { country: "KE" }),
    ];
    for (const worker of [there, elsewhere, nowhere]) {
      await asks(worker, type, "2026-07-06", "2026-07-06");
    }
    const minutes = async ({ id }: { id: string }) =>
      (
        await db
          .selectFrom("timeOffDays")
          .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
          .select("timeOffDays.minutes")
          .where("workerId", "=", id)
          .executeTakeFirstOrThrow()
      ).minutes;

    expect(await policies.setStandardDay(region.id, 420, today)).toMatchObject(
      ok,
    );

    expect(await minutes(there)).toBe(420);
    expect(await minutes(elsewhere)).toBe(480);
    expect(await minutes(nowhere)).toBe(480);
    expect(
      recounts.published.flatMap(({ detail }) =>
        "timeOff" in detail ? [detail.timeOff.workerId] : [],
      ),
    ).toEqual([there.id]);
  });

  it("say what a change would do among its own Workers, not those an Account's or another Region's reach", async () => {
    const type = await aType();
    await sets(await policyIn("NG"), type, perYear(20));
    const layer = {
      country: "NG" as Country,
      region: "NG-LA",
      accountId: null,
    };
    for (const [region, accountId] of [
      ["NG-LA", null],
      ["NG-LA", acme],
      ["NG-LA", cobalt],
      ["NG-RI", null],
      [null, null],
    ] as const) {
      const worker = await hired("2025-01-01", {
        country: "NG",
        region,
        accountId,
      });
      await asks(worker, type, "2026-07-06", "2026-07-06");
    }
    await sets(await policyIn("NG", null, cobalt), type, perYear(22));

    const { set } = await policies.countingEffects(
      layer,
      { typeId: type, per: "occasion", unit: "days", runs: undefined },
      today,
    );
    expect(set.uncounted).toBe(2);

    const april = { from: "date", day: 1, month: 4 } as const;
    expect(await policies.leaveYearsMoving(layer, april, today)).toBe(3);
    await policies.setLeaveYear((await policyIn("NG", null, acme)).id, april);
    expect(await policies.leaveYearsMoving(layer, april, today)).toBe(2);
  });
});

describe("a Type that began counting per Leave year", () => {
  const none: TypeSettings = settings(doesNotCount);
  const longAgo = "2020-01-01";
  const closing = "2026-01-05";

  /** The years of `worker` closed for `typeId`, on 5 January 2026. */
  const closed = async (worker: { id: string }, typeId: string) => {
    await makeCarryOvers(db, closing);
    return (await carryOversOf(worker, typeId)).length;
  };

  it("in a Region's Policy closes no earlier year there, and does in the rest of its Country", async () => {
    const { owner } = fixtures;
    await owner
      .updateTable("carryOverGoLive")
      .set({ goLive: "2024-01-01" })
      .execute();
    const type = await aType();
    await sets(await policyIn("GH"), type, perYear(20), longAgo);
    const region = await policyIn("GH", "GH-AA");
    await sets(region, type, none, longAgo);
    const at = (region: string | null) =>
      hired("2025-01-01", { country: "GH", region });
    const [there, elsewhere] = [await at("GH-AA"), await at(null)];

    await policies.clearPolicyType(region.id, type, closing);

    expect(await closed(there, type)).toBe(0);
    expect(await closed(elsewhere, type)).toBe(1);
  });

  it("by an Account's Policy closes none for its Workers in a Region that didn't count it, and does for its others", async () => {
    const type = await aType();
    await sets(await policyIn("ZM"), type, perYear(20), longAgo);
    await sets(await policyIn("ZM", "ZM-09"), type, none, longAgo);
    const at = (region: string | null) =>
      hired("2025-01-01", { country: "ZM", region, accountId: acme });
    const [there, elsewhere] = [await at("ZM-09"), await at(null)];

    await sets(await policyIn("ZM", null, acme), type, perYear(25), closing);

    expect(await closed(there, type)).toBe(0);
    expect(await closed(elsewhere, type)).toBe(1);
  });

  it("for a Worker by a move of Region closes none before it", async () => {
    const type = await aType();
    await sets(await policyIn("UG"), type, none, longAgo);
    await sets(await policyIn("UG", "UG-C"), type, perYear(20), longAgo);
    const worker = await hired("2025-01-01", { country: "UG" });
    const there = await hired("2025-01-01", { country: "UG", region: "UG-C" });

    await announced({ ...worker, region: "UG-C", version: 2 }, closing);

    expect(await closed(worker, type)).toBe(0);
    expect(await closed(there, type)).toBe(1);
  });
});

describe("the Workers a Region's Policy is a layer of", () => {
  it("are those there, Archived too unless only those in use are asked for", async () => {
    const at = (archived: boolean) =>
      hired("2026-01-01", { country: "TZ", region: "TZ-02", archived });
    const [inUse, gone] = [await at(false), await at(true)];
    await hired("2026-01-01", { country: "TZ" });
    const layer = { country: "TZ", region: "TZ-02", accountId: null };

    const ids = async (only: boolean) =>
      (await workersUnder(db, layer, { inUse: only })).map(({ id }) => id);

    expect((await ids(false)).sort()).toEqual([inUse.id, gone.id].sort());
    expect(await ids(true)).toEqual([inUse.id]);
  });
});
