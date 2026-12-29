// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { makeCarryOvers } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { noneYetText } from "../app/lib/balance-text.ts";
import { leaveYearText } from "../app/lib/leave-year-setting.ts";
import { leaveYearsText } from "../app/lib/leave-year-names.ts";
import { waitingPeriodIn, waitingPeriodText } from "../app/lib/policies.ts";
import { allowanceInFullText, serviceLineOf } from "../app/lib/steps-text.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { seedLeaveYears } from "./seed-leave-years.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";

// Leave years by each Worker's Start date (ADR 0104, ADR 0106), seeded on an
// empty database after every other part, as the migrator and the e2e run
// seed it, on the e2e run's fixed today: each state the README lists, as the
// Worker's My time off says it.

const today = "2026-06-15";
const evergreen = seededAccount("Evergreen Maintenance");
const { owner, warned } = await seededOn(today, (db) =>
  Promise.resolve(localSeedOn(today)(db)),
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());

const idOf = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

/** What the Policy at `country` (and `accountId`) sets of its Leave year and Annual leave. */
async function schemeAt(country: Country, accountId: string | null) {
  const type = (await policies.listTypes()).find(
    ({ name }) => name === "Annual leave",
  )!;
  const policy = (await policies.policyAt({
    country,
    region: null,
    accountId,
  }))!;
  const entry = policy.entries[type.id];
  if (!entry || entry === "withdrawn" || entry.counting.per !== "leaveYear") {
    throw new Error("The Policy doesn't count Annual leave per Leave year");
  }
  const waiting = waitingPeriodIn(entry.counting.waitingPeriod);
  return {
    leaveYear: policy.leaveYear && leaveYearText(policy.leaveYear),
    annual: allowanceInFullText(entry),
    ...(waiting && { waiting: waitingPeriodText(waiting) }),
    tiers: entry.counting.carryOver.tiers,
  };
}

/** The Annual leave cards of the Worker named `name` in `/my-time-off/:year`. */
async function cardsOf(name: string, year: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(owner), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId: idOf(name), year, path: "/my-time-off" },
  );
  return view.balances
    .filter(
      ({ type, year: of }) =>
        type.name === "Annual leave" && of === Number(year),
    )
    .map(({ bounds, entitlement, left, noneYet }) => ({
      leaveYear: leaveYearsText([bounds]),
      days: entitlement.days,
      left,
      carryOvers: entitlement.carryOvers,
      ...(entitlement.service &&
        serviceLineOf(entitlement.service, entitlement.allowance, "days")),
      ...(noneYet && { noneYet: noneYetText(noneYet, "days") }),
    }));
}

/** The Carry-overs of the Worker named `name`, oldest first. */
const carryOversOf = (name: string) =>
  owner
    .selectFrom("carryOvers")
    .innerJoin("types", "types.id", "carryOvers.typeId")
    .select([
      "yearFirstDay",
      "yearLastDay",
      "cutFromFirstDay",
      "cutFromLastDay",
      "carryOvers.allowance",
    ])
    .where("types.name", "=", "Annual leave")
    .where("workerId", "=", idOf(name))
    .orderBy("yearFirstDay")
    .execute();

describe("Time's seeded Leave years by each Worker's Start date", () => {
  it("adds Japan's scheme to Evergreen Maintenance there, over a Country Policy on a fixed Leave year", async () => {
    expect(await schemeAt("JP", null)).toMatchObject({ leaveYear: "1 April" });
    expect(await schemeAt("JP", evergreen)).toEqual({
      leaveYear: "6 months after each Worker’s Start date",
      annual:
        "10 days, then 11 at 1 year 6 months, 12 at 2 years 6 months, 14 at 3 years 6 months, 16 at 4 years 6 months, 18 at 5 years 6 months, 20 at 6 years 6 months (each counts for the Leave year it’s reached in)",
      waiting: expect.stringContaining("6 months"),
      tiers: [{ cap: 20, expiryMonths: 12 }],
    });
  });

  it("adds Austria's", async () => {
    expect(await schemeAt("AT", null)).toEqual({
      leaveYear: "On each Worker’s Start date",
      annual:
        "25 days, then 30 at 25 years (each counts from the next Leave year)",
      tiers: [{ cap: 30, expiryMonths: 24 }],
    });
  });

  it("moves South Korea's from the Default Policy's 1 January, keeping its Steps", async () => {
    expect(await schemeAt("KR", null)).toMatchObject({
      leaveYear: "On each Worker’s Start date",
      annual: expect.stringContaining("16 at 3 years, 17 at 5 years"),
    });
  });

  describe("each state, on 15 June 2026", () => {
    it("a first part year that gives nothing yet, with nothing carried: Yui Nakamura", async () => {
      // From 1 June 2026, so by years from 1 December.
      expect(await cardsOf("Yui Nakamura", "2025")).toMatchObject([
        {
          leaveYear: "Leave year 1 Dec 2025 – 30 Nov 2026",
          days: 0,
          left: 0,
          carryOvers: undefined,
          noneYet: "10 days from 1 Dec 2026",
        },
      ]);
      expect(await carryOversOf("Yui Nakamura")).toEqual([]);
    });

    it("a Step to come, by a Service date: Lukas Gruber", async () => {
      expect(await cardsOf("Lukas Gruber", "2026")).toMatchObject([
        {
          leaveYear: "Leave year 2 Feb 2026 – 1 Feb 2027",
          days: 25,
          now: "25 days before 25 years’ service",
          next: "30 days from 2 Feb 2027",
        },
      ]);
    });

    it("a Leave year cut down by South Korea's move, and still open: Lee Ji-woo", async () => {
      // 243 of 365 days of 16: 10.65, rounded up.
      expect(await cardsOf("Lee Ji-woo", "2025")).toMatchObject([
        { leaveYear: "Leave year 1 Jan 2025 – 31 Dec 2025" },
        {
          leaveYear: "Leave year 1 Jan 2026 – 31 Aug 2026",
          days: 11,
          now: "16 days at 3 years’ service",
          next: "17 days from 1 Sep 2027",
        },
      ]);
      expect(await carryOversOf("Lee Ji-woo")).toHaveLength(1);
    });

    it("one cut down and over, all of it carried: Kim Min-jun and Park Seo-yeon", async () => {
      // 127 of 365 days of 15, 5.22, and 94 of 25, 6.44, rounded up.
      expect(await carryOversOf("Kim Min-jun")).toMatchObject([
        { yearFirstDay: "2025-01-01", cutFromFirstDay: null },
        {
          yearFirstDay: "2026-01-01",
          yearLastDay: "2026-05-07",
          cutFromFirstDay: "2025-05-08",
          cutFromLastDay: "2026-05-07",
        },
      ]);
      expect(await cardsOf("Kim Min-jun", "2026")).toMatchObject([
        {
          leaveYear: "Leave year 8 May 2026 – 7 May 2027",
          left: 21.5,
          now: "16 days at 3 years’ service",
          next: "17 days from 8 May 2028",
        },
      ]);
      expect(await cardsOf("Park Seo-yeon", "2026")).toMatchObject([
        {
          leaveYear: "Leave year 5 Apr 2026 – 4 Apr 2027",
          left: 31.5,
          now: "25 days at 21 years’ service",
        },
      ]);
    });
  });

  it("leaves the job nothing to make but what ended yesterday", async () => {
    expect(await makeCarryOvers(owner, "2026-06-14")).toBe(0);
  });

  it("leaves nothing out, and nothing to send", async () => {
    expect(warned()).toEqual([]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("writes nothing more once a Policy starts the Leave year by the Start date", async () => {
    const written = async () => ({
      policies: await owner.selectFrom("policies").selectAll().execute(),
      carryOvers: await owner.selectFrom("carryOvers").select("id").execute(),
      history: await owner.selectFrom("history").select("id").execute(),
    });
    const before = await written();

    await seedLeaveYears(owner, today);

    expect(await written()).toEqual(before);
  });
});
