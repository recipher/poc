// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { allowanceInFullText, serviceLineOf } from "../app/lib/steps-text.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { seedSteps } from "./seed-steps.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";

// Steps (ADR 0105), seeded on an empty database after every other part, as
// the migrator and the e2e run seed it, on the e2e run's fixed today: each
// state the README lists, as the Worker's Balance card says it. South Korea's
// Leave years are by then each Worker's own (`seedLeaveYears`).

const today = "2026-06-15";
const evergreen = seededAccount("Evergreen Maintenance");
const { owner, warned } = await seededOn(today, (db) =>
  Promise.resolve(localSeedOn(today)(db)),
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());

/** What the Annual leave card of the Worker named `name` says of their service. */
async function serviceOf(name: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(owner), { policies, timeOff, today }),
    new Request("http://time.test/my-time-off/2026"),
    {
      workerId: seededWorkers.find((worker) => worker.name === name)!.id,
      year: "2026",
      path: "/my-time-off",
    },
  );
  const { entitlement } = view.balances.find(
    ({ type, bounds }) =>
      type.name === "Annual leave" &&
      bounds.start <= today &&
      bounds.end >= today,
  )!;
  const { service, allowance } = entitlement;
  if (!service) throw new Error(`${name}'s Annual leave has no Steps`);
  return {
    ...serviceLineOf(service, allowance, "days"),
    reachedOn: service.step?.reachedOn,
    serviceDate: service.serviceDate,
  };
}

/** What the Policy at `country` (and `accountId`) gives of Annual leave, in full. */
async function annualAt(country: Country, accountId: string | null) {
  const type = (await policies.listTypes()).find(
    ({ name }) => name === "Annual leave",
  )!;
  const entry = (await policies.policyAt({ country, region: null, accountId }))!
    .entries[type.id];
  return entry && entry !== "withdrawn"
    ? allowanceInFullText(entry)
    : undefined;
}

describe("Time's seeded Steps", () => {
  it("adds a contract's to Evergreen Maintenance in the Dominican Republic, over a Country Policy with none", async () => {
    expect(await annualAt("DO", null)).toBe("14 days a year");
    expect(await annualAt("DO", evergreen)).toBe(
      "25 days, then 26 at 1 year, 27 at 2 years, 28 at 3 years, 29 at 4 years, 30 at 5 years (each counts from the next Leave year)",
    );
  });

  it("adds South Korea's amounts", async () => {
    expect(await annualAt("KR", null)).toBe(
      "15 days, then 16 at 3 years, 17 at 5 years, 18 at 7 years, 19 at 9 years, 20 at 11 years, 21 at 13 years, 22 at 15 years, 23 at 17 years, 24 at 19 years, 25 at 21 years (each counts for the Leave year it’s reached in)",
    );
  });

  describe("each state, on 15 June 2026", () => {
    it("a first Step to come: Rafael Almonte", async () => {
      expect(await serviceOf("Rafael Almonte")).toEqual({
        now: "25 days before 1 year’s service",
        next: "26 days from 1 Jan 2027",
        reachedOn: undefined,
        serviceDate: undefined,
      });
    });

    it("the last Step to come: Carolina Peña", async () => {
      expect(await serviceOf("Carolina Peña")).toEqual({
        now: "29 days at 4 years’ service",
        next: "30 days from 1 Jan 2027",
        reachedOn: "2025-11-22",
        serviceDate: undefined,
      });
    });

    it("a Step just reached: Kim Min-jun", async () => {
      expect(await serviceOf("Kim Min-jun")).toEqual({
        now: "16 days at 3 years’ service",
        next: "17 days from 8 May 2028",
        reachedOn: "2026-05-08",
        serviceDate: undefined,
      });
    });

    it("none left, by a Service date: Park Seo-yeon", async () => {
      expect(await serviceOf("Park Seo-yeon")).toEqual({
        now: "25 days at 21 years’ service",
        next: undefined,
        reachedOn: "2025-11-01",
        serviceDate: "2004-11-01",
      });
    });
  });

  it("leaves nothing out, and nothing to send", async () => {
    expect(warned()).toEqual([]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("writes nothing more once a Policy has Steps", async () => {
    const written = async () => ({
      policies: await owner.selectFrom("policies").selectAll().execute(),
      steps: await owner.selectFrom("policyTypeSteps").selectAll().execute(),
      history: await owner.selectFrom("history").select("id").execute(),
    });
    const before = await written();

    await seedSteps(owner, today);

    expect(await written()).toEqual(before);
  });
});
