// @vitest-environment node
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { createEntitiesData } from "../app/data/legal-entities.server.ts";
import { seed } from "./seed.ts";
import { seededPayGroups } from "./seeded-pay-groups.ts";
import type { GenerationListing } from "../app/data/schedule-generations.server.ts";
import type { DB } from "./types.ts";

// Reads the Schedules the test database's seed made today, through the
// App's own reads, as an Administrator would see them.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const today = new Date().toISOString().slice(0, 10);
const nextYear = new Date().getUTCFullYear() + 1;

/** Recipher Ltd's Monthly salaried. */
const recipherMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
/** Acme Construction Ireland Ltd's Weekly. */
const irelandWeekly = "01KJ4M8Z2B3W5Q6R7T8V9PG007";
/** Brightside Homes, Inc.'s Semi-monthly. */
const brightsideSemiMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG008";
/** Granite & Co Pty Ltd's Fortnightly. */
const graniteFortnightly = "01KJ4M8Z2B3W5Q6R7T8V9PG012";
/** The UK Payroll Team, which operates Granite & Co Pty Ltd. */
const ukPayrollTeam = "01KJ4M8Z2B3W5Q6R7T8V9TM001";
/** Harbour Property Group Portugal, Lda.'s Four-weekly. */
const portugalFourWeekly = "01KJ4M8Z2B3W5Q6R7T8V9PG014";
/** Harbour Property Group Portugal, Lda.'s Monthly. */
const portugalMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG015";

const withSchedules = [
  recipherMonthly,
  irelandWeekly,
  brightsideSemiMonthly,
  graniteFortnightly,
  portugalFourWeekly,
  portugalMonthly,
];

/** Each period's states, newest first: `draft`, then `live 2`, `superseded 1`. */
async function statesOf(payGroupId: string) {
  return (await data.listSchedules(payGroupId)).map(
    ({ first, last, draft, versions }) => ({
      first,
      last,
      states: [
        ...(draft ? [draft.outOfDate ? "out of date" : "draft"] : []),
        ...versions.map(({ state, number }) => `${state} ${number}`),
      ],
    }),
  );
}

/** How many of each kind of Schedule record the seed's Pay groups have. */
async function counts() {
  const [schedules, generations, changes] = await Promise.all([
    owner
      .selectFrom("schedules")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .executeTakeFirstOrThrow(),
    owner
      .selectFrom("generations")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .executeTakeFirstOrThrow(),
    owner
      .selectFrom("history")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("recordKind", "=", "schedule")
      .executeTakeFirstOrThrow(),
  ]);
  return {
    schedules: Number(schedules.n),
    generations: Number(generations.n),
    changes: Number(changes.n),
  };
}

/** The Cycles' Generations of `generations`: the seed makes no Off-cycle's. */
const cycleGenerations = (generations: readonly GenerationListing[]) =>
  generations.flatMap((generation) =>
    generation.kind === "cycle" ? [generation] : [],
  );

describe("Entities' seeded Schedules", () => {
  it("make Recipher Ltd's Monthly Live from today's period to next December, its first three at version 2 over a Superseded version 1", async () => {
    const periods = await statesOf(recipherMonthly);

    expect(periods[0]!.first <= today && today <= periods[0]!.last).toBe(true);
    expect(periods.at(-1)!.first).toBe(`${nextYear}-12-01`);
    expect(periods.map(({ states }) => states)).toEqual(
      periods.map((_, index) =>
        index < 3 ? ["live 2", "superseded 1"] : ["live 1"],
      ),
    );
  });

  it("give Recipher Ltd's Monthly version 2 for a changed Pay date rule, so its dates differ from version 1's", async () => {
    const [first] = await data.listSchedules(recipherMonthly);
    const [live, superseded] = first!.versions;

    expect(live!.inputs.rule).not.toEqual(superseded!.inputs.rule);
    expect(live!.dates.map(({ landed }) => landed)).not.toEqual(
      superseded!.dates.map(({ landed }) => landed),
    );
  });

  it("show Recipher Ltd's Monthly's two Generations, each's Drafts approved since", async () => {
    const [second, first] = cycleGenerations(
      await data.listGenerations(recipherMonthly),
    );

    expect(first!.periods.length).toBe(
      (await data.listSchedules(recipherMonthly)).length,
    );
    for (const period of first!.periods) {
      expect(period).toMatchObject({
        kind: "drafted",
        replaces: null,
        now: { state: "approved", number: 1 },
      });
    }
    expect(second!.periods).toHaveLength(3);
    for (const period of second!.periods) {
      expect(period).toMatchObject({
        kind: "drafted",
        replaces: 1,
        now: { state: "approved", number: 2 },
      });
    }
  });

  it("give one Weekly only Drafts, for every week starting next year", async () => {
    const periods = await statesOf(irelandWeekly);

    expect(periods.length).toBeGreaterThanOrEqual(52);
    expect(periods[0]!.first.startsWith(`${nextYear}-01-0`)).toBe(true);
    expect(periods.at(-1)!.first >= `${nextYear}-12-25`).toBe(true);
    for (const period of periods) {
      expect(period.first.startsWith(`${nextYear}-`)).toBe(true);
      expect(period.states).toEqual(["draft"]);
    }
  });

  it("make the Semi-monthly's first periods Live and the rest Drafts, one of them replacing a Live Schedule", async () => {
    const periods = await statesOf(brightsideSemiMonthly);
    const kinds = periods.map(({ states }) => states.join(", "));

    expect(periods[0]!.first <= today && today <= periods[0]!.last).toBe(true);
    expect(kinds.filter((kind) => kind === "live 1").length).toBeGreaterThan(0);
    expect(kinds.filter((kind) => kind === "draft, live 1")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "draft").length).toBeGreaterThan(0);
    expect(
      kinds.every((kind) => kind === "live 1" || kind.startsWith("draft")),
    ).toBe(true);
    // The Live periods come first, the replaced one last of them.
    const firstDraft = kinds.findIndex((kind) => kind.startsWith("draft"));
    expect(kinds[firstDraft]).toBe("draft, live 1");
    expect(kinds.slice(0, firstDraft).every((kind) => kind === "live 1")).toBe(
      true,
    );
  });

  it("make one Fortnightly Live from today's period to the end of next year", async () => {
    const periods = await statesOf(graniteFortnightly);

    expect(periods[0]!.first <= today && today <= periods[0]!.last).toBe(true);
    expect(periods.at(-1)!.first >= `${nextYear}-12-18`).toBe(true);
    for (const period of periods) expect(period.states).toEqual(["live 1"]);
  });

  it("give the Fortnightly Milestones its Legal Entity's Operations team keeps, built with that team", async () => {
    const periods = await data.listSchedules(graniteFortnightly);

    expect(periods.length).toBeGreaterThan(0);
    for (const { versions } of periods) {
      const [live] = versions;
      expect(live!.dates.map(({ milestone }) => milestone)).toEqual([
        "Payroll approval",
        "Pay date",
        "Payslips issued",
      ]);
      expect(live!.inputs.parties.operationsTeam).toEqual({
        id: ukPayrollTeam,
        country: "GB",
        region: null,
      });
    }
  });

  it("make one Four-weekly Live for every period it could make", async () => {
    // In Portugal too, so it can make none touching next year: in
    // December, that's every one.
    const [generation, ...others] = cycleGenerations(
      await data.listGenerations(portugalFourWeekly),
    );

    expect(others).toEqual([]);
    for (const period of generation!.periods) {
      if (period.kind === "skipped") continue;
      expect(period).toMatchObject({
        kind: "drafted",
        now: { state: "approved", number: 1 },
      });
    }
    for (const { states } of await statesOf(portugalFourWeekly)) {
      expect(states).toEqual(["live 1"]);
    }
  });

  it("give Harbour Property Group Portugal's Monthly one Generation, over this year and next, skipping the periods next year's missing PT Country-year touches", async () => {
    const generations = cycleGenerations(
      await data.listGenerations(portugalMonthly),
    );

    expect(generations).toHaveLength(1);
    const [{ periods }] = generations as [(typeof generations)[0]];
    const skipped = periods.filter(({ kind }) => kind === "skipped");
    expect(periods.at(-1)!.first.startsWith(`${nextYear}-12-`)).toBe(true);
    expect(skipped.length).toBeGreaterThan(0);
    for (const period of skipped) {
      expect(period).toEqual({
        first: period.first,
        kind: "skipped",
        reasons: [
          { kind: "missing-country-year", country: "PT", year: nextYear },
        ],
      });
    }
    for (const period of periods.filter(({ first }) =>
      first.startsWith(`${nextYear}-`),
    )) {
      expect(period.kind).toBe("skipped");
    }
    // Any period it could make, it left a Draft.
    const drafted = periods.filter(({ kind }) => kind !== "skipped");
    expect(drafted.length).toBeGreaterThan(0);
    for (const period of drafted) {
      expect(period).toMatchObject({
        kind: "drafted",
        now: { state: "draft" },
      });
    }
  });

  it("leave the other 9 Pay groups with none", async () => {
    const others = seededPayGroups
      .map(({ id }) => id)
      .filter((id) => !withSchedules.includes(id));

    expect(others).toHaveLength(9);
    for (const id of others) {
      expect(await data.listGenerations(id)).toEqual([]);
      expect(await data.listSchedules(id)).toEqual([]);
    }
  });

  it("build each Schedule but the Fortnightly's, which follows its own set, against its default Milestone set's seeded version 2, a date for each of its Milestones", async () => {
    for (const id of withSchedules.filter((id) => id !== graniteFortnightly)) {
      for (const { draft, versions } of await data.listSchedules(id)) {
        for (const schedule of [...(draft ? [draft] : []), ...versions]) {
          const set = await owner
            .selectFrom("milestoneSetVersions")
            .select("number")
            .where("id", "=", schedule.inputs.milestoneSetVersionId)
            .executeTakeFirstOrThrow();
          expect(set.number).toBe(2);
          expect(schedule.dates.length).toBeGreaterThan(5);
        }
      }
    }
    const [first] = await data.listSchedules(recipherMonthly);
    expect(first!.versions[0]!.dates.map(({ milestone }) => milestone)).toEqual(
      [
        "Variable pay cutoff",
        "Payroll input deadline",
        "Payroll run",
        "Approval",
        "Funding",
        "Pay date",
        "Payslips issued",
        "Pension submission",
        "Tax filing",
        "Journal posted",
        "Reconciliation",
      ],
    );
  });

  it("move some Milestones other than the Pay date off non-working days in every Pay group with Schedules", async () => {
    for (const id of withSchedules) {
      const moved = (await data.listSchedules(id)).flatMap(
        ({ draft, versions }) =>
          [...(draft ? [draft] : []), ...versions].flatMap(({ dates }) =>
            dates.filter(
              ({ milestone, gapAlone, landed }) =>
                milestone !== "Pay date" && gapAlone !== landed,
            ),
          ),
      );
      // In December, the Four-weekly in Portugal has none.
      if (id === portugalFourWeekly && moved.length === 0) continue;
      expect(moved.length).toBeGreaterThan(0);
    }
  });

  it("credit every Generation and approval to System", async () => {
    for (const id of withSchedules) {
      for (const generation of await data.listGenerations(id)) {
        expect(generation.madeBy).toEqual(SYSTEM);
      }
      for (const { versions } of await data.listSchedules(id)) {
        for (const version of versions) {
          expect(version.approvedBy).toEqual(SYSTEM);
        }
      }
    }
  });

  it("add no Schedules, Generations or Changes when run again", async () => {
    const before = await counts();

    await runSeed(owner, seed);

    expect(await counts()).toEqual(before);
  });
});
