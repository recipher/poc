// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Pro-rating (ADR 0069, 0086): a Worker's Allowance is pro-rated by
// their Working patterns against their Policy's Full-time week, period by
// period across the Leave year, split at the Start date, the Leaving date
// and each pattern's date, and rounded up once. Worked out when read,
// nothing stored. Each case uses its own Worker or Country.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
const today = "2026-06-15";

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;

/** 25 days a Leave year, nothing carrying over. */
const inDays = {
  approval: false,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
} as const satisfies TypeSettings;

let annual: { id: string };

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("The Type was refused");
  annual = added.value;
  await set(id, annual.id, inDays);
});

/** Adds the Policy at a layer, failing the case if it's refused. */
async function addedPolicy(country: Country) {
  const result = await policies.addPolicy(country, null);
  if (!result.ok) throw new Error(`${country} was refused`);
  return result.value;
}

/** Adds a Type, offered by no Policy yet. */
async function addedType(name: string) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value;
}

/** Sets `settings` for the Type in the Policy, failing the case if refused. */
async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await policies.setPolicyType(policyId, typeId, settings);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

/** Gives the Worker a one-week pattern from `from`, Monday first. */
async function pattern(workerId: string, from: string, minutes: number[]) {
  const added = await patterns.addPattern(
    { workerId, from, weeks: minutes.length / 7, minutes },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** The Worker's Balance of `typeId` in the Leave year `year`, as My time off reads it. */
async function balanceOf(workerId: string, typeId: string, year: number) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId, year: String(year), path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === year && balance.type.id === typeId,
  );
}

/** Mon to Wed at 8h. */
const threeDays = [480, 480, 480, 0, 0, 0, 0];

describe("an Allowance pro-rated by Working pattern", () => {
  it("is pro-rated period by period when a pattern starts mid-year, rounded up once", async () => {
    const lena = worker("Lena Hoffmann");
    await pattern(lena.id, "2026-07-01", threeDays);

    // 25 × (181 days at 1 + 184 days at 3/5) ÷ 365 = 19.96, up to 20.
    const balance = await balanceOf(lena.id, annual.id, 2026);
    expect(balance?.entitlement).toMatchObject({ allowance: 25, days: 20 });
    expect(balance?.entitlement.proRated?.periods).toEqual([
      {
        from: "2026-01-01",
        to: "2026-06-30",
        days: 181,
        ratio: 1,
        patternId: null,
      },
      {
        from: "2026-07-01",
        to: "2026-12-31",
        days: 184,
        ratio: 0.6,
        patternId: expect.any(String),
      },
    ]);
  });

  it("pro-rates a days Type by days a week and an hours Type by hours a week", async () => {
    const policy = await addedPolicy("IE");
    const hourly = await addedType("Hourly leave");
    // 187h 30m a Leave year.
    await set(policy.id, hourly.id, {
      ...inDays,
      counting: { ...inDays.counting, unit: "hours", allowance: 11250 },
    });
    const aoife = worker("Aoife Byrne");
    // Mon to Thu at 7h 30m, all of 2026.
    await pattern(aoife.id, "2025-12-29", [450, 450, 450, 450, 0, 0, 0]);

    // 4 of the Full-time week's 5 days: 25 × 4/5.
    expect(
      (await balanceOf(aoife.id, annual.id, 2026))?.entitlement,
    ).toMatchObject({ days: 20, proRated: { ratio: 0.8 } });
    // 30h of its 40h: 11250 × 3/4 = 8437.5, up to the minute.
    expect(
      (await balanceOf(aoife.id, hourly.id, 2026))?.entitlement,
    ).toMatchObject({ days: 8438, proRated: { ratio: 0.75 } });
  });

  it("splits the year at the Start date", async () => {
    const joao = worker("João Ferreira");
    await pattern(joao.id, "2025-09-01", threeDays);

    // 25 × 122 of 365 days × 3/5 = 5.01, up to 5.5.
    expect(
      (await balanceOf(joao.id, annual.id, 2025))?.entitlement,
    ).toMatchObject({
      days: 5.5,
      proRated: {
        from: "2025-09-01",
        days: 122,
        of: 365,
        periods: [
          {
            from: "2025-09-01",
            to: "2025-12-31",
            days: 122,
            ratio: 0.6,
            patternId: expect.any(String),
          },
        ],
      },
    });
  });

  it("splits the year at the Leaving date", async () => {
    const kenji = worker("Kenji Watanabe");
    await pattern(kenji.id, "2026-11-02", threeDays);

    // 25 × 90 of 365 days × 3/5 = 3.70, up to 4.
    expect(
      (await balanceOf(kenji.id, annual.id, 2027))?.entitlement,
    ).toMatchObject({
      days: 4,
      proRated: {
        to: "2027-03-31",
        periods: [
          expect.objectContaining({ from: "2027-01-01", to: "2027-03-31" }),
        ],
      },
    });
  });

  it("never gives more than the Allowance to a Worker on more than full-time", async () => {
    const jonas = worker("Jonas Weber");
    // Mon to Sat at 8h.
    await pattern(jonas.id, "2026-01-05", [480, 480, 480, 480, 480, 480, 0]);

    expect(
      (await balanceOf(jonas.id, annual.id, 2027))?.entitlement,
    ).toMatchObject({ allowance: 25, days: 25, proRated: { ratio: 1 } });
  });

  it("gives the whole Allowance in a Type with Pro-rate off", async () => {
    const { id } = await policies.defaultPolicy();
    const study = await addedType("Study leave");
    await set(id, study.id, {
      ...inDays,
      counting: { ...inDays.counting, allowance: 10, proRate: false },
    });
    const emily = worker("Emily Carter");
    await pattern(emily.id, "2025-12-29", threeDays);

    expect((await balanceOf(emily.id, study.id, 2026))?.entitlement).toEqual({
      allowance: 10,
      days: 10,
    });
    expect(
      (await balanceOf(emily.id, annual.id, 2026))?.entitlement,
    ).toMatchObject({ days: 15 });
  });

  it("gives a Worker with no pattern the whole Allowance", async () => {
    expect(
      (await balanceOf(worker("Marcus Johnson").id, annual.id, 2026))
        ?.entitlement,
    ).toEqual({ allowance: 25, days: 25 });
  });
});

describe("a Policy's Full-time week", () => {
  it("is what a pattern is measured against, set on a Policy and inherited below it", async () => {
    const portugal = await addedPolicy("PT");
    const ines = worker("Inês Carvalho");
    await pattern(ines.id, "2025-12-29", threeDays);
    // The Working week × Standard day: 3 of 5 days.
    expect(
      (await balanceOf(ines.id, annual.id, 2026))?.entitlement.days,
    ).toEqual(15);

    const result = await policies.setFullTimeWeek(portugal.id, {
      days: 4,
      minutes: 32 * 60,
    });

    expect(result).toMatchObject({
      ok: true,
      value: { fullTimeWeek: { days: 4, minutes: 1920 } },
    });
    // 3 of 4 days: 25 × 3/4 = 18.75, up to 19.
    expect(
      (await balanceOf(ines.id, annual.id, 2026))?.entitlement.days,
    ).toEqual(19);
    const [change] = (
      await readHistory(db, { record: "policy", id: portugal.id })
    ).changes;
    expect(change).toMatchObject({
      kind: "edited",
      after: { fullTimeWeek: { days: 4, minutes: 1920 } },
    });

    await policies.setFullTimeWeek(portugal.id, null);
    expect(
      (await balanceOf(ines.id, annual.id, 2026))?.entitlement.days,
    ).toEqual(15);
  });

  it("is refused outside 1 to 7 days, or more hours than its days hold", async () => {
    const { id } = await policies.defaultPolicy();
    for (const fullTimeWeek of [
      { days: 0, minutes: 60 },
      { days: 8, minutes: 60 },
      { days: 2, minutes: 2 * 1440 + 1 },
      { days: 5, minutes: 0 },
      { days: 5, minutes: 37.5 },
    ]) {
      expect(await policies.setFullTimeWeek(id, fullTimeWeek)).toEqual({
        ok: false,
        failure: "fullTimeWeekOutOfRange",
      });
    }
    expect(
      await policies.setFullTimeWeek("01HZZZZZZZZZZZZZZZZZZZZZZZ", null),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("keeps a Policy that sets it from being removed", async () => {
    const policy = await addedPolicy("ZA");
    await policies.setFullTimeWeek(policy.id, { days: 5, minutes: 2250 });
    expect(await policies.removePolicy(policy.id)).toEqual({
      ok: false,
      failure: "notEmpty",
    });
  });
});

describe("the average working day", () => {
  it("isn't what a counted day the old server wrote without its minutes is worth: that's the Standard day, as the backfill fills it", async () => {
    const { id } = await policies.defaultPolicy();
    const hourly = await addedType("Hours by the day");
    await set(id, hourly.id, {
      ...inDays,
      counting: { ...inDays.counting, unit: "hours", allowance: 0 },
    });
    const hannah = worker("Hannah Price");
    // Mon at 9h, Tue to Thu at 6h: 27h over 4 days, 6h 45m on average.
    await pattern(hannah.id, "2025-12-29", [540, 360, 360, 360, 0, 0, 0]);
    const added = await timeOff.addTimeOff(
      {
        workerId: hannah.id,
        typeId: hourly.id,
        firstDay: "2026-08-04",
        lastDay: "2026-08-04",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
    expect((await balanceOf(hannah.id, hourly.id, 2026))?.booked).toBe(360);

    await sql`update time_off_days set minutes = null where time_off_id = ${added.value.id}`.execute(
      owner,
    );

    expect((await balanceOf(hannah.id, hourly.id, 2026))?.booked).toBe(480);
  });
});

describe("an Arrival's Allowance", () => {
  it("is never pro-rated by Working pattern", async () => {
    const { id } = await policies.defaultPolicy();
    const paternity = await addedType("Paternity days");
    await set(id, paternity.id, {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "days",
        allowance: 10,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 0, closes: { count: 60, unit: "weeks" } },
        mostBlocks: null,
      },
    });
    const ashley = worker("Ashley Nguyen");
    await pattern(ashley.id, "2025-12-29", threeDays);
    const asked = await timeOff.addTimeOff(
      {
        workerId: ashley.id,
        typeId: paternity.id,
        firstDay: "2026-08-03",
        lastDay: "2026-08-03",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-08-03" },
      },
      today,
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);

    const { view } = await workerYearOf(
      contextOf(createTimeData(db), { policies, timeOff, today }),
      new Request("http://time.test/my-time-off/2026"),
      { workerId: ashley.id, year: "2026", path: "/my-time-off" },
    );
    expect(
      view.arrivalCards.find(({ typeId }) => typeId === paternity.id),
    ).toMatchObject({ allowance: 10, awaiting: 1, left: 9 });
  });
});
