// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import {
  periodDatesText,
  rollingChangeText,
  rollingLeftText,
} from "../app/lib/rolling-periods.ts";
import { countedText } from "../app/lib/units.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";

// Leave in a Rolling period (ADR 0103), seeded on an empty database after
// every other part, as the migrator and the e2e run seed it, on the e2e
// run's fixed today: each state the README lists, as My time off shows it.

const today = "2026-06-15";
const cobalt = seededAccount("Cobalt Facilities");
const { owner, warned } = await seededOn(today, (db) =>
  Promise.resolve(localSeedOn(today)(db)),
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());

/** The card for `type` of the Worker named `name`, as My time off has it. */
async function cardOf(name: string, type: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(owner), { policies, timeOff, today }),
    new Request("http://time.test/my-time-off/2026"),
    {
      workerId: seededWorkers.find((worker) => worker.name === name)!.id,
      year: "2026",
      path: "/my-time-off",
    },
  );
  const card = view.rollingCards.find(({ typeName }) => typeName === type);
  if (!card) throw new Error(`${name} has no card for ${type}`);
  const { unit } = card;
  return {
    left: `${rollingLeftText(card.left, unit)} of ${countedText(card.entitlement, unit)}`,
    used: `${countedText(card.taken, unit)} taken, ${countedText(card.booked, unit)} booked`,
    adjusted: card.adjusted,
    ...(card.runs === "backward"
      ? {
          changes: card.changes.map(
            (change) =>
              `${change.on}: ${rollingLeftText(change.left, unit)}, ${rollingChangeText(change, unit)}`,
          ),
        }
      : {
          open: card.period && periodDatesText(card.period),
          later: card.later.map(
            (period) =>
              `${periodDatesText(period)}: ${rollingLeftText(period.left, unit)}`,
          ),
        }),
  };
}

/** How the Policy at `country` (and `accountId`) counts the Type named `name`. */
async function countingAt(
  country: Country,
  accountId: string | null,
  name: string,
) {
  const type = (await policies.listTypes()).find((type) => type.name === name)!;
  const entry = (await policies.policyAt({ country, region: null, accountId }))!
    .entries[type.id];
  return entry && entry !== "withdrawn" ? entry.counting : entry;
}

const twelveMonths = { count: 12, unit: "months" };

describe("Time's seeded leave in a Rolling period", () => {
  it("adds the United Kingdom's carer's leave, a week back from each day taken", async () => {
    expect(await countingAt("GB", null, "Carer’s leave")).toEqual({
      per: "rolling",
      unit: "days",
      allowance: 5,
      length: twelveMonths,
      runs: "backward",
      proRate: true,
    });
  });

  it("adds the Netherlands' care leave, two weeks and six, from the first day taken", async () => {
    const forward = {
      per: "rolling",
      unit: "days",
      length: twelveMonths,
      runs: "forward",
      proRate: true,
    };
    expect(await countingAt("NL", null, "Short-term care leave")).toEqual({
      ...forward,
      allowance: 10,
    });
    expect(await countingAt("NL", null, "Long-term care leave")).toEqual({
      ...forward,
      allowance: 30,
    });
  });

  it("adds FMLA to the United States', a Type of its own, and New York's prenatal leave to Cobalt Facilities' alone", async () => {
    expect(await countingAt("US", null, "FMLA leave")).toEqual({
      per: "rolling",
      unit: "days",
      allowance: 60,
      length: twelveMonths,
      runs: "backward",
      proRate: true,
    });
    expect(await countingAt("US", null, "Parental leave")).toMatchObject({
      per: "arrival",
    });
    expect(await countingAt("US", null, "Prenatal leave")).toBeUndefined();
    expect(await countingAt("US", cobalt, "Prenatal leave")).toEqual({
      per: "rolling",
      unit: "hours",
      allowance: 1200,
      length: twelveMonths,
      runs: "forward",
      proRate: false,
    });
  });

  describe("each state, on 15 June 2026", () => {
    it("days about to come back: Daniel Okafor", async () => {
      expect(await cardOf("Daniel Okafor", "Carer’s leave")).toEqual({
        left: "2 days left of 5 days",
        used: "3 days taken, 0 days booked",
        adjusted: [],
        changes: [
          "2026-06-23: 3 days left, 1 day back",
          "2026-06-24: 4 days left, 1 day back",
          "2026-06-25: 5 days left, 1 day back",
        ],
      });
    });

    it("booked leave over: Priyanka Nair", async () => {
      expect(await cardOf("Priyanka Nair", "Carer’s leave")).toMatchObject({
        left: "2 days over of 5 days",
        used: "4 days taken, 3 days booked",
      });
    });

    it("an Adjustment about to drop out: Oliver Bennett", async () => {
      expect(await cardOf("Oliver Bennett", "Carer’s leave")).toEqual({
        left: "4 days left of 7 days",
        used: "3 days taken, 0 days booked",
        adjusted: [
          "Added 2 days on 25 Jun 2025: “Caring for both parents last summer”.",
        ],
        changes: [
          "2026-06-25: 2 days left, 2 days added stop counting",
          "2027-02-16: 3 days left, 1 day back",
          "2027-02-17: 4 days left, 1 day back",
          "2027-02-18: 5 days left, 1 day back",
        ],
      });
    });

    it("a forward period open, a later one booked leave opens, and none open: Sanne Visser", async () => {
      expect(await cardOf("Sanne Visser", "Short-term care leave")).toEqual({
        left: "6 days left of 10 days",
        used: "4 days taken, 0 days booked",
        adjusted: [],
        open: "21 Jul 2025 – 20 Jul 2026",
        later: ["30 Jul 2026 – 29 Jul 2027: 7 days left"],
      });
      expect(await cardOf("Sanne Visser", "Long-term care leave")).toEqual({
        left: "30 days left of 30 days",
        used: "0 days taken, 0 days booked",
        adjusted: [],
        open: undefined,
        later: [],
      });
    });

    it("hours, part of them gone, in a period open: Ashley Nguyen", async () => {
      expect(await cardOf("Ashley Nguyen", "Prenatal leave")).toEqual({
        left: "8h left of 20h",
        used: "12h taken, 0h booked",
        adjusted: [],
        open: "16 Apr 2026 – 15 Apr 2027",
        later: [],
      });
    });

    it("scaled to a part-timer's four days a week: Marcus Johnson", async () => {
      expect(await cardOf("Marcus Johnson", "FMLA leave")).toMatchObject({
        left: "40 days left of 48 days",
        used: "8 days taken, 0 days booked",
      });
      // New York's 20 hours are the same whatever the Working pattern.
      expect(await cardOf("Marcus Johnson", "Prenatal leave")).toMatchObject({
        left: "20h left of 20h",
        open: undefined,
      });
    });
  });

  it("leaves nothing out, and nothing to send", async () => {
    expect(warned()).toEqual([]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });
});
