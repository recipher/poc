// @vitest-environment node
import { describe, expect, it } from "vitest";

import { thisYearAndNext } from "../app/lib/entitlements.ts";
import { leaveYearFigures } from "../app/data/leave-year-figures.server.ts";
import { seedRecords } from "./seed-records.ts";
import { seededWorker } from "./seed-writing.ts";
import { seedYearlyAdditions } from "./seed-yearly-additions.ts";
import { seededOn } from "./seeded-on.ts";

// The Yearly additions' seed, run twice, as every deploy runs it again.

const today = "2026-06-15";
const { owner, warned } = await seededOn(
  today,
  seedRecords,
  seedYearlyAdditions,
  seedYearlyAdditions,
);

const additionsOf = async (name: string) => {
  const { id } = seededWorker(name);
  const facts = (
    await leaveYearFigures(owner, [id], {
      today,
      years: thisYearAndNext(today),
    })
  ).get(id)!;
  return facts.years.map(
    ({ balances }) =>
      balances
        .find(({ type }) => type.name === "Annual leave")!
        .entitlement.yearlyAdditions?.map(({ days, reason }) => ({
          days,
          reason,
        })) ?? [],
  );
};

describe("Time's Yearly additions seed", () => {
  it("gives some Workers one, once, with no end or a last Leave year", async () => {
    expect(warned()).toEqual([]);
    const service = [{ days: 2, reason: "Service with an earlier employer" }];
    expect(await additionsOf("Martín Pereira")).toEqual([service, service]);
    const law = [{ days: 1.5, reason: "Extra days by law" }];
    expect(await additionsOf("Óscar Mejía")).toEqual([law, law]);

    expect(
      await owner
        .selectFrom("yearlyAdditions")
        .select(["firstYearStart", "lastYearStart", "noEnd"])
        .orderBy("days")
        .execute(),
    ).toEqual([
      { firstYearStart: "2026-01-01", lastYearStart: null, noEnd: true },
      { firstYearStart: "2026-01-01", lastYearStart: null, noEnd: true },
      {
        firstYearStart: "2026-01-01",
        lastYearStart: "2027-01-01",
        noEnd: false,
      },
    ]);
  });
});
