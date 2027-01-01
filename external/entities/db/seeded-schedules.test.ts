// @vitest-environment node
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEntitiesData } from "../app/data/legal-entities.server.ts";
import { seed } from "./seed.ts";
import { seededPayGroups } from "./seeded-pay-groups.ts";
import type { GenerationListing } from "../app/data/schedule-generations.server.ts";
import type { DB } from "./types.ts";
import { addDays } from "../app/lib/schedules/days.ts";
import {
  offCycleKeyOf,
  supplementaryCycleKeyOf,
} from "../app/lib/schedules/schedule-keys.ts";
import { databaseSeededAt } from "../app/test/seeded-at.ts";

// Reads the Schedules the test database's seed made, through the App's own
// reads, as an Administrator would see them the day it ran.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const today = databaseSeededAt.toISOString().slice(0, 10);
const nextYear = databaseSeededAt.getUTCFullYear() + 1;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: databaseSeededAt });
});
afterAll(() => {
  vi.useRealTimers();
});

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

/** How many rows `table` has. */
async function countOf(
  table: "schedules" | "generations" | "supplementaryCycles" | "offCycles",
) {
  const { n } = await owner
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<string>().as("n"))
    .executeTakeFirstOrThrow();
  return Number(n);
}

/**
 * How many of `table`'s rows are a Supplementary cycle's, an Off-cycle's,
 * or, for neither, the Regular cycle's.
 */
async function rowsOf(
  table: "schedules" | "generations",
  of: "supplementaryCycleId" | "offCycleId" | "regular",
) {
  let query = owner
    .selectFrom(table as "schedules")
    .select((eb) => eb.fn.countAll<string>().as("n"));
  query =
    of === "regular"
      ? query
          .where("supplementaryCycleId", "is", null)
          .where("offCycleId", "is", null)
      : query.where(of, "is not", null);
  return Number((await query.executeTakeFirstOrThrow()).n);
}

/**
 * How many of each kind of Schedule, Supplementary cycle and Off-cycle
 * record the seed's Pay groups have.
 */
async function counts() {
  const changes = await owner
    .selectFrom("history")
    .select(["recordKind", (eb) => eb.fn.countAll<string>().as("n")])
    .where("recordKind", "in", ["schedule", "supplementary-cycle", "off-cycle"])
    .groupBy("recordKind")
    .execute();
  return {
    schedules: await countOf("schedules"),
    generations: await countOf("generations"),
    supplementaryCycles: await countOf("supplementaryCycles"),
    offCycles: await countOf("offCycles"),
    changes: Object.fromEntries(
      changes.map(({ recordKind, n }) => [recordKind, Number(n)]),
    ),
  };
}

/** Each Cycle's and Off-cycle's rows: as a stage seeded under v1 has none. */
async function v2Rows() {
  return {
    supplementary: {
      schedules: await rowsOf("schedules", "supplementaryCycleId"),
      generations: await rowsOf("generations", "supplementaryCycleId"),
    },
    offCycle: {
      schedules: await rowsOf("schedules", "offCycleId"),
      generations: await rowsOf("generations", "offCycleId"),
    },
    supplementaryCycles: await countOf("supplementaryCycles"),
    offCycles: await countOf("offCycles"),
  };
}

/** The Regular cycles' rows, which only v1's seed writes. */
async function regularRows() {
  return {
    schedules: await rowsOf("schedules", "regular"),
    generations: await rowsOf("generations", "regular"),
  };
}

/**
 * Takes out, as the owner, every Supplementary cycle's and Off-cycle's
 * Schedules and Generations, those of `cycleId` alone if given, and, for
 * a stage as v1 seeded it, the cycles and Off-cycles themselves.
 */
async function takeOutV2(cycleId?: string) {
  for (const table of ["schedules", "generations"] as const) {
    let query = owner.deleteFrom(table as "schedules");
    query = cycleId
      ? query.where("supplementaryCycleId", "=", cycleId)
      : query.where((eb) =>
          eb.or([
            eb("supplementaryCycleId", "is not", null),
            eb("offCycleId", "is not", null),
          ]),
        );
    await query.execute();
  }
  if (cycleId) return;
  await owner.deleteFrom("supplementaryCycles").execute();
  await owner.deleteFrom("offCycles").execute();
}

/** The Regular cycle's Generations of `generations`. */
const cycleGenerations = (generations: readonly GenerationListing[]) =>
  generations.flatMap((generation) =>
    generation.kind === "cycle" && generation.supplementaryCycleId === null
      ? [generation]
      : [],
  );

/** The Pay group's Supplementary cycle named `name`. */
async function cycleNamed(payGroupId: string, name: string) {
  const cycle = (await data.listPayGroupCycles(payGroupId)).find(
    (cycle) => cycle.name === name,
  );
  if (!cycle) throw new Error(`No Supplementary cycle ${name}`);
  return cycle;
}

/** The Pay group's Off-cycle named `name`, with its Schedules' states, newest first. */
async function offCycleNamed(payGroupId: string, name: string) {
  const offCycle = (await data.listPayGroupOffCycles(payGroupId)).find(
    (offCycle) => offCycle.name === name,
  );
  if (!offCycle) throw new Error(`No Off-cycle ${name}`);
  const { draft, versions } = await data.listOffCycleSchedules(
    offCycleKeyOf(payGroupId, offCycle.id),
  );
  const generations = (await data.listGenerations(payGroupId)).filter(
    (generation) =>
      generation.kind === "off-cycle" && generation.offCycleId === offCycle.id,
  );
  return {
    offCycle,
    generations,
    states: [
      ...(draft ? [draft.outOfDate ? "out of date" : "draft"] : []),
      ...versions.map(({ state, number }) => `${state} ${number}`),
    ],
  };
}

/** Each of the Supplementary cycle's periods' states, as `statesOf` gives them. */
async function cycleStatesOf(payGroupId: string, cycleId: string) {
  return (
    await data.listCycleSchedules(supplementaryCycleKeyOf(payGroupId, cycleId))
  ).map(({ first, last, draft, versions }) => ({
    first,
    last,
    states: [
      ...(draft ? [draft.outOfDate ? "out of date" : "draft"] : []),
      ...versions.map(({ state, number }) => `${state} ${number}`),
    ],
  }));
}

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

  it("give Recipher Ltd's Monthly a Quarterly bonus from 1 January, paid on the last day, following its default, Live to the end of next year, its dates falling on the Monthly's", async () => {
    const cycle = await cycleNamed(recipherMonthly, "Quarterly bonus");

    expect(cycle).toMatchObject({
      frequency: "quarterly",
      periodStart: "2026-01-01",
      rule: { kind: "last-day" },
      archived: false,
      milestoneSet: { name: "Quarterly (internal)" },
    });
    const periods = await cycleStatesOf(recipherMonthly, cycle.id);
    expect(periods[0]!.first <= today && today <= periods[0]!.last).toBe(true);
    expect(periods.at(-1)!.first).toBe(`${nextYear}-10-01`);
    for (const period of periods) expect(period.states).toEqual(["live 1"]);

    // Its Pay dates, each a quarter's last working day, are its Monthly's too.
    const monthly = new Set(
      (await data.listSchedules(recipherMonthly)).flatMap(({ versions }) =>
        versions[0]!.dates.map(({ landed }) => landed),
      ),
    );
    const quarterly = (
      await data.listCycleSchedules(
        supplementaryCycleKeyOf(recipherMonthly, cycle.id),
      )
    ).flatMap(({ versions }) => versions[0]!.dates.map(({ landed }) => landed));
    expect(quarterly.some((day) => monthly.has(day))).toBe(true);
  });

  it("give Brightside's Semi-monthly a Half-yearly commission of Drafts alone, beside its own Drafts", async () => {
    const cycle = await cycleNamed(
      brightsideSemiMonthly,
      "Half-yearly commission",
    );

    expect(cycle).toMatchObject({ frequency: "half-yearly", archived: false });
    const periods = await cycleStatesOf(brightsideSemiMonthly, cycle.id);
    expect(periods[0]!.first <= today && today <= periods[0]!.last).toBe(true);
    expect(periods.at(-1)!.first).toBe(`${nextYear}-07-01`);
    for (const period of periods) expect(period.states).toEqual(["draft"]);
  });

  it("give Granite's Fortnightly an Annual bonus, Live", async () => {
    const cycle = await cycleNamed(graniteFortnightly, "Annual bonus");

    expect(cycle).toMatchObject({ frequency: "annually", archived: false });
    const periods = await cycleStatesOf(graniteFortnightly, cycle.id);
    expect(periods[0]!.first <= today && today <= periods[0]!.last).toBe(true);
    expect(periods.length).toBeGreaterThan(0);
    for (const period of periods) expect(period.states).toEqual(["live 1"]);
  });

  it("give Granite's Fortnightly a Monthly commission, its first three periods Live, then Archived, discarding its other Drafts", async () => {
    const cycle = await cycleNamed(graniteFortnightly, "Monthly commission");

    expect(cycle).toMatchObject({ frequency: "monthly", archived: true });
    expect(
      (await cycleStatesOf(graniteFortnightly, cycle.id)).map(
        ({ states }) => states,
      ),
    ).toEqual([["live 1"], ["live 1"], ["live 1"]]);
    const [generation, ...others] = (
      await data.listGenerations(graniteFortnightly)
    ).filter(
      (generation) =>
        generation.kind === "cycle" &&
        generation.supplementaryCycleId === cycle.id,
    );
    expect(others).toEqual([]);
    const periods = generation!.kind === "cycle" ? generation!.periods : [];
    expect(periods.length).toBeGreaterThan(3);
    expect(periods.map((period) => "now" in period && period.now)).toEqual(
      periods.map((_, index) =>
        index < 3 ? { state: "approved", number: 1 } : { state: "discarded" },
      ),
    );
  });

  it("give Recipher Ltd's Monthly a Retention payment 30 days from today, Live", async () => {
    const { offCycle, states } = await offCycleNamed(
      recipherMonthly,
      "Retention payment",
    );

    expect(offCycle).toMatchObject({
      payDate: addDays(today, 30),
      archived: false,
    });
    expect(states).toEqual(["live 1"]);
  });

  it("give Recipher Ltd's Monthly a Relocation allowance 60 days from today, a Draft", async () => {
    const { offCycle, states } = await offCycleNamed(
      recipherMonthly,
      "Relocation allowance",
    );

    expect(offCycle).toMatchObject({
      payDate: addDays(today, 60),
      archived: false,
    });
    expect(states).toEqual(["draft"]);
  });

  it("give Brightside's Semi-monthly a Spot bonus, Live, then Archived", async () => {
    const { offCycle, states } = await offCycleNamed(
      brightsideSemiMonthly,
      "Spot bonus",
    );

    expect(offCycle.archived).toBe(true);
    expect(states).toEqual(["live 1"]);
  });

  it("give Harbour Property Group Portugal's Monthly a Summer bonus in the middle of next year, saved with no Draft as PT's missing", async () => {
    const { offCycle, states, generations } = await offCycleNamed(
      portugalMonthly,
      "Summer bonus",
    );

    expect(offCycle).toMatchObject({
      payDate: `${nextYear}-07-15`,
      archived: false,
    });
    expect(states).toEqual([]);
    expect(generations).toHaveLength(1);
    expect(generations[0]).toMatchObject({
      outcome: {
        kind: "skipped",
        reasons: [
          { kind: "missing-country-year", country: "PT", year: nextYear },
        ],
      },
    });
  });

  it("seed no Out of date Draft", async () => {
    for (const { id } of seededPayGroups) {
      const drafts = [
        ...(await data.listSchedules(id)),
        ...(
          await Promise.all(
            (await data.listPayGroupCycles(id)).map((cycle) =>
              data.listCycleSchedules(supplementaryCycleKeyOf(id, cycle.id)),
            ),
          )
        ).flat(),
        ...(await Promise.all(
          (await data.listPayGroupOffCycles(id)).map((offCycle) =>
            data.listOffCycleSchedules(offCycleKeyOf(id, offCycle.id)),
          ),
        )),
      ].flatMap(({ draft }) => (draft ? [draft] : []));
      for (const draft of drafts) expect(draft.outOfDate).toBe(false);
    }
  });

  it("add no Schedules, Generations, Supplementary cycles, Off-cycles or Changes when run again", async () => {
    const before = await counts();

    await runSeed(owner, seed);

    expect(await counts()).toEqual(before);
  });

  it("generate a seeded Supplementary cycle that has had no Generation, once", async () => {
    const cycle = await cycleNamed(
      brightsideSemiMonthly,
      "Half-yearly commission",
    );
    const states = await cycleStatesOf(brightsideSemiMonthly, cycle.id);
    await takeOutV2(cycle.id);
    expect(await cycleStatesOf(brightsideSemiMonthly, cycle.id)).toEqual([]);

    await runSeed(owner, seed);

    expect(await cycleStatesOf(brightsideSemiMonthly, cycle.id)).toEqual(
      states,
    );
    const again = await counts();
    await runSeed(owner, seed);
    expect(await counts()).toEqual(again);
  });

  it("give a stage seeded under v1 the Supplementary cycles and Off-cycles once, leaving its Regular cycles as they are", async () => {
    const v2 = await v2Rows();
    const regular = await regularRows();
    await takeOutV2();
    expect(await v2Rows()).toEqual({
      supplementary: { schedules: 0, generations: 0 },
      offCycle: { schedules: 0, generations: 0 },
      supplementaryCycles: 0,
      offCycles: 0,
    });

    await runSeed(owner, seed);

    expect(await v2Rows()).toEqual(v2);
    expect(await regularRows()).toEqual(regular);
    const again = await counts();
    await runSeed(owner, seed);
    expect(await counts()).toEqual(again);
  });
});
