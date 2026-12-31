// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import {
  bulkGenerationEndedDetail,
  bulkGenerationEndedDetailType,
  type BulkGenerationEndedDetail,
  type EntitiesEvent,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  regularCycleOf,
  supplementaryCycleKeyOf,
} from "../lib/schedules/schedule-keys";
import type {
  BulkGenerationScope,
  Months,
} from "../lib/schedules/bulk-generations.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules.ts";
import {
  runBulkGeneration,
  type LaunchedBulkGeneration,
} from "./bulk-generation-run.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

let launches: LaunchedBulkGeneration[] = [];

/** Every Event published, by any User's write or a run given it. */
const bus = memoryPublisher<EntitiesEvent>();

/** Entities' data as a User of its own, so that each test may start one. */
function asUser(
  launch = async (launched: LaunchedBulkGeneration) => {
    launches.push(launched);
  },
) {
  const id = newId();
  const user = {
    id: `auth0|${id}`,
    name: `User ${id}`,
    email: `${id}@example.com`,
  };
  const data = createEntitiesData(db, user, bus, undefined, {
    launchBulkGeneration: launch,
  });
  return { user, data };
}

const { data } = asUser();

beforeEach(() => {
  launches = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Data = typeof data;

const start = (data: Data, payGroupId: string) =>
  startFor(data, { kind: "pay-group", payGroupId });

async function startFor(
  data: Data,
  scope: BulkGenerationScope,
  months?: Months,
) {
  const started = await data.startBulkGeneration(scope, "all", months);
  if (!started.ok) throw new Error(started.failure);
  return started.value.id;
}

/** The Cycles it covers, by key, as they're listed. */
const covered = async (id: string) =>
  (await data.listBulkGenerationCycles(id, "all")).map(({ cycle }) => cycle);

async function addPayGroup(
  legalEntityId: string,
  input: Partial<PayGroupInput> & { name: string },
) {
  const added = await data.addPayGroup(legalEntityId, {
    ...monthlyPayGroup,
    ...input,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

const archive = (
  table: "legalEntities" | "payGroups" | "supplementaryCycles",
  id: string,
) =>
  owner
    .updateTable(table)
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

/** Starts one for the Pay group, as `data`'s User, and runs it to its end. */
async function startAndRun(data: Data, payGroupId: string) {
  const id = await start(data, payGroupId);
  await runBulkGeneration(db, launches.at(-1)!);
  return id;
}

const found = async (id: string) => (await data.findBulkGeneration(id))!;

/** Moves its latest launch back, as time passing would. */
async function launchedAgo(id: string, minutes: number) {
  await owner
    .updateTable("bulkGenerations")
    .set({ launchedAt: new Date(realNow() - minutes * 60_000) })
    .where("id", "=", id)
    .execute();
}

/** The time by the clock the tests don't fake, as the database's is. */
const realNow = () => performance.timeOrigin + performance.now();

/**
 * Has its latest launch run out of time, though by default not yet be cut
 * off, as soon as the Pay group's Regular cycle is generated.
 */
async function outOfTimeAfterRegular(
  payGroupId: string,
  id: string,
  ago = "14 minutes 5 seconds",
) {
  const name = sql.id(`out_of_time_${id.toLowerCase()}`);
  await sql`
    create function ${name}() returns trigger language plpgsql security definer as $$
    begin
      update bulk_generations set launched_at = now() - interval ${sql.lit(ago)}
        where id = new.bulk_generation_id;
      return null;
    end $$`.execute(owner);
  await sql`
    create trigger ${name} after insert on generations for each row
    when (new.pay_group_id = ${sql.lit(payGroupId)}
      and new.supplementary_cycle_id is null
      and new.bulk_generation_id = ${sql.lit(id)})
    execute function ${name}()`.execute(owner);
}

/** The `Bulk generation ended` Events of `id` published. */
const endingsOf = (id: string): BulkGenerationEndedDetail[] =>
  bus.published.flatMap((event) =>
    event.detailType === bulkGenerationEndedDetailType &&
    event.detail.bulkGenerationId === id
      ? [bulkGenerationEndedDetail.parse(event.detail)]
      : [],
  );

const outcomesOf = async (id: string) =>
  (await data.listBulkGenerationCycles(id, "all")).map(
    ({ cycle, outcome }) => ({
      cycle,
      outcome,
    }),
  );

async function firstsOfDrafts(payGroupId: string) {
  return (await data.listDrafts(payGroupId)).map(({ first }) => first);
}

const everyMonth = [
  "2026-12-01",
  ...Array.from(
    { length: 12 },
    (_, month) => `2027-${String(month + 1).padStart(2, "0")}-01`,
  ),
];

describe("starting a Bulk generation", () => {
  it("saves who, when, what for and its months, running, with each of the Pay group's open Cycles over every schedulable Pay period, and launches it", async () => {
    const { user, data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "PL");
    const { cycleId } = await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    const archived = await addSupplementaryCycle(owner, data, added, {
      name: "Old bonus",
    });
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", archived.cycleId)
      .execute();

    const id = await start(data, added.payGroupId);

    expect(await data.findBulkGeneration(id)).toEqual({
      id,
      startedBy: user,
      mine: true,
      startedAt: expect.any(Date),
      scope: {
        kind: "pay-group",
        payGroup: { id: added.payGroupId, name: "Monthly" },
        legalEntity: {
          id: added.legalEntityId,
          legalName: expect.stringMatching(/^Payroll /),
        },
      },
      fromMonth: "2026-12-01",
      toMonth: "2027-12-01",
      state: "running",
      endedAt: null,
      cycles: { total: 2, done: 0 },
    });
    expect(await data.listBulkGenerationCycles(id, "all")).toEqual([
      expect.objectContaining({
        cycle: regularCycleOf(added.payGroupId),
        from: "2026-12-01",
        to: "2027-12-01",
        outcome: null,
      }),
      expect.objectContaining({
        cycle: supplementaryCycleKeyOf(added.payGroupId, cycleId),
        cycleName: "Quarterly bonus",
        from: "2026-10-01",
        to: "2027-10-01",
        outcome: null,
      }),
    ]);
    expect(launches).toEqual([{ id, launch: 1 }]);
  });
});

/**
 * A Legal Entity with two open Pay groups, "Monthly", with a Supplementary
 * cycle, and "Weekly", and everything a Bulk generation leaves out: an
 * Archived Pay group, an Archived Supplementary cycle and an Off-cycle.
 */
async function addLegalEntityOfTwo() {
  const added = await addSchedulablePayGroup(owner, data, "PL");
  const { legalEntityId, payGroupId } = added;
  const bonus = await addSupplementaryCycle(owner, data, added);
  const oldBonus = await addSupplementaryCycle(owner, data, added);
  await archive("supplementaryCycles", oldBonus.cycleId);
  const offCycle = await data.addOffCycle(payGroupId, {
    name: "Retention",
    payDate: "2027-03-17",
    milestoneSetId: await addMilestoneSet(owner, {
      name: `Off-cycle set ${newId()}`,
      frequency: null,
      milestones: [funding, payDateMilestone],
    }),
  });
  if (!offCycle.ok) throw new Error(offCycle.failure);
  const weekly = await addPayGroup(legalEntityId, {
    name: "Weekly",
    frequency: "weekly",
    periodStart: "2026-11-30",
    rule: { kind: "days-after-end", days: 3 },
  });
  const closed = await addPayGroup(legalEntityId, { name: "Closed" });
  await archive("payGroups", closed);
  return {
    ...added,
    cycles: [regularCycleOf(payGroupId), bonus.cycle, regularCycleOf(weekly)],
  };
}

describe("starting a Bulk generation of many Pay groups", () => {
  it("covers every open Cycle of a Legal Entity's open Pay groups, and no other Legal Entity's or Off-cycle", async () => {
    const { data } = asUser();
    const { legalEntityId, cycles } = await addLegalEntityOfTwo();
    await addSchedulablePayGroup(owner, data, "PL");

    const id = await startFor(data, { kind: "legal-entity", legalEntityId });

    expect(await covered(id)).toEqual(cycles);
    expect(await data.findBulkGeneration(id)).toMatchObject({
      scope: { kind: "legal-entity", legalEntity: { id: legalEntityId } },
      cycles: { total: 3, done: 0 },
    });
  });

  it("covers every open Legal Entity's, for all of them, leaving out an Archived one's", async () => {
    const { data } = asUser();
    const first = await addLegalEntityOfTwo();
    const second = await addSchedulablePayGroup(owner, data, "FI");
    const archived = await addSchedulablePayGroup(owner, data, "FI");
    await archive("legalEntities", archived.legalEntityId);

    const id = await startFor(data, { kind: "all-legal-entities" });

    const cycles = await covered(id);
    expect(cycles).toEqual(
      expect.arrayContaining([
        ...first.cycles,
        regularCycleOf(second.payGroupId),
      ]),
    );
    expect(cycles).not.toContainEqual(regularCycleOf(archived.payGroupId));
    expect((await found(id)).scope).toEqual({ kind: "all-legal-entities" });
  });
});

describe("a Bulk generation's months", () => {
  // The weekly Pay period today is in began on Mon 30 Nov, the annual on 1 April.
  beforeEach(() => vi.setSystemTime(new Date("2026-12-03T12:00:00Z")));

  /** A Legal Entity with a monthly, an annual and a weekly Cycle. */
  async function addEachFrequency() {
    const added = await addSchedulablePayGroup(owner, data, "PL");
    const { cycle: annual } = await addSupplementaryCycle(owner, data, added, {
      frequency: "annually",
      periodStart: "2026-04-01",
    });
    const weekly = await addPayGroup(added.legalEntityId, {
      name: "Weekly",
      frequency: "weekly",
      periodStart: "2026-11-30",
      rule: { kind: "days-after-end", days: 3 },
    });
    return {
      scope: { kind: "legal-entity", legalEntityId: added.legalEntityId },
      monthly: regularCycleOf(added.payGroupId),
      annual,
      weekly: regularCycleOf(weekly),
    } as const;
  }

  it("cover each Cycle's Pay periods that start in them, the current one as of the first month offered, leaving out a Cycle with none", async () => {
    const { scope, monthly, annual, weekly } = await addEachFrequency();
    const covers = async (from: string, to: string) => {
      const id = await startFor(asUser().data, scope, { from, to });
      expect(await found(id)).toMatchObject({ fromMonth: from, toMonth: to });
      return (await data.listBulkGenerationCycles(id, "all")).map(
        ({ cycle, from, to }) => ({ cycle, from, to }),
      );
    };

    expect(await covers("2026-12-01", "2026-12-01")).toEqual([
      { cycle: monthly, from: "2026-12-01", to: "2026-12-01" },
      { cycle: annual, from: "2026-04-01", to: "2026-04-01" },
      { cycle: weekly, from: "2026-11-30", to: "2026-12-28" },
    ]);
    expect(await covers("2027-01-01", "2027-03-01")).toEqual([
      { cycle: monthly, from: "2027-01-01", to: "2027-03-01" },
      { cycle: weekly, from: "2027-01-04", to: "2027-03-29" },
    ]);
    expect(await covers("2027-04-01", "2027-12-01")).toEqual([
      { cycle: monthly, from: "2027-04-01", to: "2027-12-01" },
      { cycle: annual, from: "2027-04-01", to: "2027-04-01" },
      { cycle: weekly, from: "2027-04-05", to: "2027-12-27" },
    ]);
  });

  it("are every schedulable one unless chosen, and never others", async () => {
    const { scope } = await addEachFrequency();
    const everything = { fromMonth: "2026-12-01", toMonth: "2027-12-01" };

    expect(await found(await startFor(asUser().data, scope))).toMatchObject(
      everything,
    );
    const wider = { from: "2026-10-01", to: "2028-02-01" };
    expect(
      await found(await startFor(asUser().data, scope, wider)),
    ).toMatchObject(everything);
  });

  it("give the size a scope has before it's started", async () => {
    const { scope } = await addEachFrequency();
    const sizeOver = (from: string, to: string) =>
      data.sizeOfBulkGeneration(scope, { from, to }, "all");

    expect(await sizeOver("2026-12-01", "2027-12-01")).toEqual({
      cycles: 3,
      payGroups: 2,
    });
    expect(await sizeOver("2027-01-01", "2027-03-01")).toEqual({
      cycles: 2,
      payGroups: 2,
    });
    expect(await sizeOver("2027-03-01", "2027-01-01")).toEqual({
      cycles: 0,
      payGroups: 0,
    });
  });
});

describe("starting a Bulk generation, refused", () => {
  it("refuses an Archived Pay group, an Archived Legal Entity's and an unknown one", async () => {
    const { user, data } = asUser();
    const archived = await addSchedulablePayGroup(owner, data, "PL");
    await owner
      .updateTable("payGroups")
      .set({ archived: true })
      .where("id", "=", archived.payGroupId)
      .execute();
    const inArchived = await addSchedulablePayGroup(owner, data, "PL");
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", inArchived.legalEntityId)
      .execute();

    for (const [payGroupId, failure] of [
      [archived.payGroupId, "payGroupArchived"],
      [inArchived.payGroupId, "legalEntityArchived"],
      [newId(), "notFound"],
      ["not-a-pay-group", "notFound"],
    ] as const) {
      expect(
        await data.startBulkGeneration(
          { kind: "pay-group", payGroupId },
          "all",
        ),
      ).toEqual({ ok: false, failure });
    }
    expect(launches).toEqual([]);
    expect(
      await owner
        .selectFrom("bulkGenerations")
        .select("id")
        .where("startedBy", "@>", JSON.stringify({ id: user.id }) as never)
        .execute(),
    ).toEqual([]);
  });

  it("refuses an Archived Legal Entity and an unknown one", async () => {
    const { data } = asUser();
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "PL");
    await archive("legalEntities", legalEntityId);

    for (const [id, failure] of [
      [legalEntityId, "legalEntityArchived"],
      [newId(), "notFound"],
      ["not-a-legal-entity", "notFound"],
    ] as const) {
      expect(
        await data.startBulkGeneration(
          {
            kind: "legal-entity",
            legalEntityId: id,
          },
          "all",
        ),
      ).toEqual({ ok: false, failure });
    }
    expect(launches).toEqual([]);
  });

  it("refuses a scope with no Cycle to cover in its months", async () => {
    const { data } = asUser();
    const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
      owner,
      data,
      "PL",
    );
    await owner
      .updateTable("payGroups")
      .set({ frequency: "annually", periodStart: "2026-04-01" })
      .where("id", "=", payGroupId)
      .execute();
    const january = { from: "2027-01-01", to: "2027-01-01" };

    for (const scope of [
      { kind: "legal-entity", legalEntityId },
      { kind: "pay-group", payGroupId },
    ] as const) {
      expect(await data.startBulkGeneration(scope, "all", january)).toEqual({
        ok: false,
        failure: "nothingCovered",
      });
    }
    expect(launches).toEqual([]);
  });

  it("refuses a User with one running another, naming it, until it ends, but not another User", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    const scope = { kind: "pay-group", payGroupId } as const;
    const running = await start(data, payGroupId);

    expect(await data.startBulkGeneration(scope, "all")).toEqual({
      ok: false,
      failure: "alreadyRunning",
      runningId: running,
    });
    expect(await asUser().data.startBulkGeneration(scope, "all")).toEqual({
      ok: true,
      value: { id: expect.any(String) },
    });

    await runBulkGeneration(db, { id: running, launch: 1 });
    expect((await data.startBulkGeneration(scope, "all")).ok).toBe(true);
  });

  it("starts only one of two at once", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    const scope = { kind: "pay-group", payGroupId } as const;

    const started = await Promise.all([
      data.startBulkGeneration(scope, "all"),
      data.startBulkGeneration(scope, "all"),
    ]);

    expect(started.filter(({ ok }) => ok)).toHaveLength(1);
    expect(started).toContainEqual(
      expect.objectContaining({ failure: "alreadyRunning" }),
    );
  });
});

describe("a Bulk generation that was cut off", () => {
  it("counts as stopped once 15 minutes have passed since its launch, and doesn't hold its User back", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    const id = await start(data, payGroupId);

    await launchedAgo(id, 14);
    expect((await found(id)).state).toBe("running");
    expect(
      await data.startBulkGeneration({ kind: "pay-group", payGroupId }, "all"),
    ).toMatchObject({ failure: "alreadyRunning" });

    await launchedAgo(id, 16);
    const read = await found(id);
    expect(read.state).toBe("stopped");
    expect(read.endedAt).toEqual(expect.any(Date));

    const next = await start(data, payGroupId);
    expect(next).not.toBe(id);
    // As it read before it was marked so.
    expect(await found(id)).toEqual(read);
  });

  it("changes nothing more, should its run still be going", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    const id = await start(data, payGroupId);
    await launchedAgo(id, 16);

    await runBulkGeneration(db, { id, launch: 1 });

    expect(await found(id)).toMatchObject({
      state: "stopped",
      cycles: { total: 1, done: 0 },
    });
    expect(await firstsOfDrafts(payGroupId)).toEqual([]);
  });
});

describe("launching a Bulk generation", () => {
  it("marks it stopped when it can't be launched", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const { data } = asUser(async () => {
      throw new Error("No Lambda");
    });
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");

    const id = await start(data, payGroupId);

    expect(await found(id)).toMatchObject({
      state: "stopped",
      endedAt: expect.any(Date),
      cycles: { total: 1, done: 0 },
    });
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("running a Bulk generation", () => {
  it("generates each Cycle by whoever started it, pointing its Generation to it, and finishes", async () => {
    const { user, data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "FI");
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    await holdCountryYears(owner, "FI", { 2026: {}, 2027: {}, 2028: {} });

    const id = await startAndRun(data, added.payGroupId);

    expect(await found(id)).toMatchObject({
      state: "finished",
      endedAt: expect.any(Date),
      cycles: { total: 2, done: 2 },
    });
    expect(await firstsOfDrafts(added.payGroupId)).toEqual(
      expect.arrayContaining(everyMonth),
    );
    const cycles = await data.listBulkGenerationCycles(id, "all");
    expect(cycles.map(({ outcome }) => outcome)).toEqual([
      "generated",
      "generated",
    ]);
    expect(cycles[0]!.generation!.outcomes).toEqual(
      everyMonth.map((first) => ({ first, kind: "drafted" })),
    );
    expect(cycles[1]!.cycle).toEqual(cycle);
    const generations = await data.listGenerations(added.payGroupId);
    expect(generations.map(({ id }) => id).sort()).toEqual(
      cycles.map(({ generation }) => generation!.id).sort(),
    );
    expect(
      await owner
        .selectFrom("generations")
        .select(["bulkGenerationId", "madeBy"])
        .where("payGroupId", "=", added.payGroupId)
        .execute(),
    ).toEqual([
      { bulkGenerationId: id, madeBy: user },
      { bulkGenerationId: id, madeBy: user },
    ]);
    const { changes } = await readHistory(db, {
      record: "schedule",
      id: `${added.payGroupId}/2027-03-01`,
    });
    expect(changes).toEqual([
      expect.objectContaining({ kind: "generated", by: user }),
    ]);
  });

  it("keeps a Draft that still matches", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SI");
    await holdCountryYears(owner, "SI", { 2026: {}, 2027: {}, 2028: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    const id = await startAndRun(data, payGroupId);

    const [cycle] = await data.listBulkGenerationCycles(id, "all");
    expect(cycle!.generation!.outcomes.slice(0, 2)).toEqual([
      { first: "2026-12-01", kind: "kept" },
      { first: "2027-01-01", kind: "drafted" },
    ]);
  });

  it("records a refused Cycle, and generates the rest", async () => {
    const { data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "HR");
    await holdCountryYears(owner, "HR", { 2026: {}, 2027: {}, 2028: {} });
    const refused = await addSupplementaryCycle(owner, data, added);
    const last = await addSupplementaryCycle(owner, data, added);
    const id = await start(data, added.payGroupId);
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", refused.cycleId)
      .execute();

    await runBulkGeneration(db, { id, launch: 1 });

    expect(
      (await data.listBulkGenerationCycles(id, "all")).map(
        ({ cycle, outcome, refusal }) => ({ cycle, outcome, refusal }),
      ),
    ).toEqual([
      {
        cycle: regularCycleOf(added.payGroupId),
        outcome: "generated",
        refusal: null,
      },
      {
        cycle: refused.cycle,
        outcome: "refused",
        refusal: "supplementaryCycleArchived",
      },
      { cycle: last.cycle, outcome: "generated", refusal: null },
    ]);
    expect((await found(id)).state).toBe("finished");
  });

  it("records a Pay group Archived midway", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "HR");
    const id = await start(data, payGroupId);
    await owner
      .updateTable("payGroups")
      .set({ archived: true })
      .where("id", "=", payGroupId)
      .execute();

    await runBulkGeneration(db, { id, launch: 1 });

    expect(await data.listBulkGenerationCycles(id, "all")).toEqual([
      expect.objectContaining({
        outcome: "refused",
        refusal: "payGroupArchived",
        generation: null,
      }),
    ]);
    expect((await found(id)).state).toBe("finished");
  });

  it("records and logs an unexpected error in one Cycle, leaving nothing of it, and generates the rest", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const { data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "HU");
    await holdCountryYears(owner, "HU", { 2026: {}, 2027: {}, 2028: {} });
    const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added);
    const id = await start(data, added.payGroupId);
    // The Regular cycle's April Draft can't be written.
    await sql`
      create function fail_april() returns trigger language plpgsql as $$
      begin raise exception 'April failed'; end $$`.execute(owner);
    await sql`
      create trigger fail_april before insert on schedules for each row
      when (new.pay_group_id = ${sql.lit(added.payGroupId)}
        and new.supplementary_cycle_id is null
        and new.period_first_day = '2027-04-01')
      execute function fail_april()`.execute(owner);

    await runBulkGeneration(db, { id, launch: 1 });

    expect(
      (await data.listBulkGenerationCycles(id, "all")).map(
        ({ cycle, outcome, refusal }) => ({ cycle, outcome, refusal }),
      ),
    ).toEqual([
      {
        cycle: regularCycleOf(added.payGroupId),
        outcome: "refused",
        refusal: "unexpected",
      },
      { cycle, outcome: "generated", refusal: null },
    ]);
    expect(await data.listGenerations(added.payGroupId)).toEqual([
      expect.objectContaining({ supplementaryCycleId: cycleId }),
    ]);
    expect(logged).toHaveBeenCalledOnce();
    expect((await found(id)).state).toBe("finished");
  });

  it("leaves out Pay periods that have passed since it started, and skips a Cycle with none left", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    await holdCountryYears(owner, "EE", { 2026: {}, 2027: {}, 2028: {} });
    const late = await start(data, payGroupId);
    vi.setSystemTime(new Date("2027-11-01T00:00:01Z"));
    await runBulkGeneration(db, { id: late, launch: 1 });

    const [cycle] = await data.listBulkGenerationCycles(late, "all");
    expect(cycle).toMatchObject({
      outcome: "generated",
      generation: {
        outcomes: [
          { first: "2027-11-01", kind: "drafted" },
          { first: "2027-12-01", kind: "drafted" },
        ],
      },
    });

    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
    const tooLate = await start(data, payGroupId);
    vi.setSystemTime(new Date("2028-01-01T00:00:01Z"));
    await runBulkGeneration(db, { id: tooLate, launch: 1 });

    expect(await data.listBulkGenerationCycles(tooLate, "all")).toEqual([
      expect.objectContaining({
        outcome: "skipped",
        refusal: null,
        generation: null,
      }),
    ]);
    expect((await found(tooLate)).state).toBe("finished");
  });

  it("refuses a Cycle whose Pay periods no longer start where they did", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    const id = await start(data, payGroupId);
    await owner
      .updateTable("payGroups")
      .set({ frequency: "weekly", periodStart: "2026-12-07" })
      .where("id", "=", payGroupId)
      .execute();

    await runBulkGeneration(db, { id, launch: 1 });

    expect(await data.listBulkGenerationCycles(id, "all")).toEqual([
      expect.objectContaining({ outcome: "refused", refusal: "outOfRange" }),
    ]);
  });

  it("refuses a Cycle whose Pay frequency has changed so that a Pay period in its months would be left out", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    const id = await start(data, payGroupId);
    // The 1st still starts a Pay period, but the 16th starts one too.
    await owner
      .updateTable("payGroups")
      .set({ frequency: "semi-monthly" })
      .where("id", "=", payGroupId)
      .execute();

    await runBulkGeneration(db, { id, launch: 1 });

    expect(await data.listBulkGenerationCycles(id, "all")).toEqual([
      expect.objectContaining({ outcome: "refused", refusal: "outOfRange" }),
    ]);
  });

  it("has Postgres end a Cycle's transaction that's left idle, so a Lambda that dies holds no lock", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    const id = await start(data, payGroupId);
    const name = sql.id(`idle_limit_${id.toLowerCase()}`);
    // `0` is no limit. Waiting for a real one to pass would take the 10 s.
    await sql`
      create function ${name}() returns trigger language plpgsql as $$
      begin
        if current_setting('idle_in_transaction_session_timeout') = '0' then
          raise exception 'No idle limit';
        end if;
        return new;
      end $$`.execute(owner);
    await sql`
      create trigger ${name} before insert on generations for each row
      when (new.bulk_generation_id = ${sql.lit(id)})
      execute function ${name}()`.execute(owner);

    await runBulkGeneration(db, { id, launch: 1 });

    expect(await outcomesOf(id)).toEqual([
      { cycle: regularCycleOf(payGroupId), outcome: "generated" },
    ]);
  });

  it("does nothing for an earlier launch than its latest", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    const id = await start(data, payGroupId);
    await owner
      .updateTable("bulkGenerations")
      .set({ launch: 2 })
      .where("id", "=", id)
      .execute();

    await runBulkGeneration(db, { id, launch: 1 });
    expect(await found(id)).toMatchObject({
      state: "running",
      cycles: { total: 1, done: 0 },
    });

    await runBulkGeneration(db, { id, launch: 2 });
    expect((await found(id)).state).toBe("finished");
  });

  it("generates each Cycle once when one launch runs twice at once", async () => {
    const { data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "LV");
    await addSupplementaryCycle(owner, data, added);
    const id = await start(data, added.payGroupId);

    await Promise.all([
      runBulkGeneration(db, { id, launch: 1 }),
      runBulkGeneration(db, { id, launch: 1 }),
    ]);

    expect(await data.listGenerations(added.payGroupId)).toHaveLength(2);
    expect((await found(id)).state).toBe("finished");
  });

  it("takes turns with another User's on one Pay group", async () => {
    const first = asUser();
    const second = asUser();
    const { payGroupId } = await addSchedulablePayGroup(
      owner,
      first.data,
      "IE",
    );
    await holdCountryYears(owner, "IE", { 2026: {}, 2027: {}, 2028: {} });
    const ids = [
      await start(first.data, payGroupId),
      await start(second.data, payGroupId),
    ];

    await Promise.all(
      ids.map((id) => runBulkGeneration(db, { id, launch: 1 })),
    );

    const kinds = await Promise.all(
      ids.map(async (id) => {
        const [cycle] = await data.listBulkGenerationCycles(id, "all");
        return new Set(cycle!.generation!.outcomes.map(({ kind }) => kind));
      }),
    );
    expect(kinds).toEqual(
      expect.arrayContaining([new Set(["drafted"]), new Set(["kept"])]),
    );
    expect(await firstsOfDrafts(payGroupId)).toEqual(everyMonth);
  });

  it("takes turns with another User's wider one on the Pay group both cover, one Draft for each Pay period", async () => {
    const wide = asUser();
    const narrow = asUser();
    const added = await addSchedulablePayGroup(owner, data, "IE");
    const other = await addPayGroup(added.legalEntityId, {
      name: "Directors",
      milestoneSetId: added.milestoneSetId,
    });
    await holdCountryYears(owner, "IE", { 2026: {}, 2027: {}, 2028: {} });
    const wideId = await startFor(wide.data, {
      kind: "legal-entity",
      legalEntityId: added.legalEntityId,
    });
    const narrowId = await startFor(
      narrow.data,
      { kind: "pay-group", payGroupId: added.payGroupId },
      { from: "2027-01-01", to: "2027-03-01" },
    );

    await Promise.all([
      runBulkGeneration(db, { id: wideId, launch: 1 }),
      runBulkGeneration(db, { id: narrowId, launch: 1 }),
    ]);

    for (const id of [wideId, narrowId]) {
      expect((await found(id)).state).toBe("finished");
      for (const { outcome } of await data.listBulkGenerationCycles(
        id,
        "all",
      )) {
        expect(outcome).toBe("generated");
      }
    }
    expect(await firstsOfDrafts(added.payGroupId)).toEqual(everyMonth);
    expect(await firstsOfDrafts(other)).toEqual(everyMonth);
    const firstQuarter = await Promise.all(
      [wideId, narrowId].map(async (id) => {
        const cycle = (await data.listBulkGenerationCycles(id, "all")).find(
          ({ cycle }) => cycle.payGroupId === added.payGroupId,
        );
        return cycle!
          .generation!.outcomes.filter(
            ({ first }) => first >= "2027-01-01" && first <= "2027-03-01",
          )
          .map(({ kind }) => kind);
      }),
    );
    expect(firstQuarter.sort()).toEqual([
      ["drafted", "drafted", "drafted"],
      ["kept", "kept", "kept"],
    ]);
  });
});

describe("a Bulk generation that runs out of time", () => {
  it("stops itself 14 minutes after its launch, beginning no other Cycle and keeping what it made", async () => {
    const { data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "LT");
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    await holdCountryYears(owner, "LT", { 2026: {}, 2027: {}, 2028: {} });
    const id = await start(data, added.payGroupId);
    // The time runs out while its first Cycle is generated.
    await outOfTimeAfterRegular(added.payGroupId, id);

    await runBulkGeneration(db, { id, launch: 1 });

    const stopped = await found(id);
    expect(stopped).toMatchObject({
      state: "stopped",
      endedAt: expect.any(Date),
      cycles: { total: 2, done: 1 },
    });
    // By itself, not by being cut off 15 minutes after its launch.
    expect(stopped.endedAt!.getTime()).toBeLessThan(realNow() + 30_000);
    expect(await outcomesOf(id)).toEqual([
      { cycle: regularCycleOf(added.payGroupId), outcome: "generated" },
      { cycle, outcome: null },
    ]);
    expect(await firstsOfDrafts(added.payGroupId)).toEqual(everyMonth);
  });

  it("finishes instead with no Cycle left", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "LT");
    const id = await start(data, payGroupId);
    await outOfTimeAfterRegular(payGroupId, id);

    await runBulkGeneration(db, { id, launch: 1 });

    expect(await found(id)).toMatchObject({
      state: "finished",
      cycles: { total: 1, done: 1 },
    });
  });
});

describe("a Bulk generation cut off straight after its last Cycle", () => {
  it("has finished, and announces it once", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "LT");
    const id = await start(data, payGroupId);
    await outOfTimeAfterRegular(payGroupId, id, "16 minutes");

    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });
    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });

    expect(await found(id)).toMatchObject({
      state: "finished",
      cycles: { total: 1, done: 1 },
    });
    expect(endingsOf(id)).toMatchObject([
      { outcome: "finished", cycles: { total: 1, done: 1 } },
    ]);
  });

  it("has finished too when that Cycle failed with an error", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "LT");
    const id = await start(data, payGroupId);
    const name = sql.id(`fail_then_cut_off_${id.toLowerCase()}`);
    await sql`
      create function ${name}() returns trigger language plpgsql as $$
      begin raise exception 'Failed'; end $$`.execute(owner);
    await sql`
      create trigger ${name} before insert on generations for each row
      when (new.bulk_generation_id = ${sql.lit(id)})
      execute function ${name}()`.execute(owner);
    const cutOff = sql.id(`cut_off_${id.toLowerCase()}`);
    await sql`
      create function ${cutOff}() returns trigger language plpgsql security definer as $$
      begin
        update bulk_generations set launched_at = now() - interval '16 minutes'
          where id = new.bulk_generation_id;
        return null;
      end $$`.execute(owner);
    await sql`
      create trigger ${cutOff} after update on bulk_generation_cycles for each row
      when (new.bulk_generation_id = ${sql.lit(id)})
      execute function ${cutOff}()`.execute(owner);

    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });

    expect((await found(id)).state).toBe("finished");
    expect(endingsOf(id)).toMatchObject([
      { outcome: "finished", cycles: { total: 1, done: 1, problems: 1 } },
    ]);
  });
});

describe("generating the rest", () => {
  /** One stopped by itself or cut off, with its first Cycle generated. */
  async function stoppedPartway(how: "stopped itself" | "was cut off") {
    const { user, data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "SK");
    const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added);
    await holdCountryYears(owner, "SK", { 2026: {}, 2027: {}, 2028: {} });
    const id = await start(data, added.payGroupId);
    await outOfTimeAfterRegular(added.payGroupId, id);
    await runBulkGeneration(db, { id, launch: 1 });
    if (how === "was cut off") {
      // As a run that was cut off leaves it: running, launched long ago.
      await owner
        .updateTable("bulkGenerations")
        .set({ state: "running", endedAt: null })
        .where("id", "=", id)
        .execute();
      await launchedAgo(id, 16);
    }
    expect((await found(id)).state).toBe("stopped");
    launches = [];
    return { user, data, id, cycle, cycleId, ...added };
  }

  it.each(["stopped itself", "was cut off"] as const)(
    "carries on one that %s with only the Cycles that have no outcome, for 15 minutes more",
    async (how) => {
      const { data, id, cycle, payGroupId } = await stoppedPartway(how);
      const [done] = await data.listBulkGenerationCycles(id, "all");

      expect(await data.generateRest(id, "all")).toEqual({
        ok: true,
        value: { id },
      });

      expect(launches).toEqual([{ id, launch: 2 }]);
      expect(await found(id)).toMatchObject({
        state: "running",
        endedAt: null,
        cycles: { total: 2, done: 1 },
      });
      // What its first launch had left to do is no longer its to do.
      await runBulkGeneration(db, { id, launch: 1 });
      expect((await found(id)).cycles.done).toBe(1);

      await runBulkGeneration(db, { id, launch: 2 });

      expect((await found(id)).state).toBe("finished");
      expect(await outcomesOf(id)).toEqual([
        { cycle: regularCycleOf(payGroupId), outcome: "generated" },
        { cycle, outcome: "generated" },
      ]);
      expect((await data.listBulkGenerationCycles(id, "all"))[0]).toEqual(done);
      expect(await data.listGenerations(payGroupId)).toHaveLength(2);
    },
  );

  it.each(["legal-entity", "all-legal-entities"] as const)(
    "carries on one for many Pay groups (%s), over the months it was started with",
    async (kind) => {
      const { data } = asUser();
      const { legalEntityId, payGroupId, milestoneSetId } =
        await addSchedulablePayGroup(owner, data, "SK");
      const other = await addPayGroup(legalEntityId, {
        name: "Directors",
        milestoneSetId,
      });
      await holdCountryYears(owner, "SK", { 2026: {}, 2027: {}, 2028: {} });
      const id = await startFor(
        data,
        kind === "legal-entity" ? { kind, legalEntityId } : { kind },
        { from: "2027-01-01", to: "2027-03-01" },
      );
      await outOfTimeAfterRegular(payGroupId, id);
      await runBulkGeneration(db, { id, launch: 1 });
      expect((await found(id)).state).toBe("stopped");
      const before = await data.listBulkGenerationCycles(id, "all");
      expect(before).toContainEqual(
        expect.objectContaining({
          cycle: regularCycleOf(other),
          outcome: null,
        }),
      );

      expect(await data.generateRest(id, "all")).toEqual({
        ok: true,
        value: { id },
      });
      await runBulkGeneration(db, { id, launch: 2 });

      const { state, cycles } = await found(id);
      expect(state).toBe("finished");
      expect(cycles.done).toBe(cycles.total);
      const after = await data.listBulkGenerationCycles(id, "all");
      expect(after).toHaveLength(before.length);
      before.forEach((cycle, position) => {
        if (cycle.outcome !== null) expect(after[position]).toEqual(cycle);
      });
      const firstQuarter = ["2027-01-01", "2027-02-01", "2027-03-01"];
      for (const each of [payGroupId, other]) {
        expect(await firstsOfDrafts(each)).toEqual(firstQuarter);
        expect(await data.listGenerations(each)).toHaveLength(1);
      }
    },
  );

  it("doesn't try a refused Cycle again", async () => {
    const { data, id, cycle, cycleId, payGroupId } =
      await stoppedPartway("was cut off");
    // The Regular cycle, as though it had been refused.
    await owner
      .updateTable("bulkGenerationCycles")
      .set({
        outcome: "refused",
        refusal: "noMilestoneSet",
        generationId: null,
      })
      .where("bulkGenerationId", "=", id)
      .where("supplementaryCycleId", "is", null)
      .execute();

    await data.generateRest(id, "all");
    await runBulkGeneration(db, { id, launch: 2 });

    expect(await outcomesOf(id)).toEqual([
      { cycle: regularCycleOf(payGroupId), outcome: "refused" },
      { cycle, outcome: "generated" },
    ]);
    const generations = await data.listGenerations(payGroupId);
    expect(generations).toHaveLength(2);
    expect(generations).toContainEqual(
      expect.objectContaining({ supplementaryCycleId: cycleId }),
    );
  });

  it("leaves out Pay periods that have passed since it started, and skips a Cycle with none left", async () => {
    const { data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "SK");
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    const { payGroupId } = added;
    await holdCountryYears(owner, "SK", { 2026: {}, 2027: {}, 2028: {} });
    // The Regular cycle's last Pay period is October's, the Supplementary
    // cycle's the quarter from October.
    const id = await startFor(
      data,
      { kind: "pay-group", payGroupId },
      { from: "2026-12-01", to: "2027-10-01" },
    );
    await launchedAgo(id, 16);
    vi.setSystemTime(new Date("2027-11-01T00:00:01Z"));

    await data.generateRest(id, "all");
    await runBulkGeneration(db, { id, launch: 2 });

    expect(await outcomesOf(id)).toEqual([
      { cycle: regularCycleOf(payGroupId), outcome: "skipped" },
      { cycle, outcome: "generated" },
    ]);
    const [, generated] = await data.listBulkGenerationCycles(id, "all");
    expect(generated!.generation!.outcomes).toEqual([
      { first: "2027-10-01", kind: "drafted" },
    ]);
  });

  it("refuses anyone but the User who started it, and an unknown one", async () => {
    const { id } = await stoppedPartway("stopped itself");
    const other = asUser();

    expect(await other.data.generateRest(id, "all")).toEqual({
      ok: false,
      failure: "notMine",
    });
    expect((await other.data.findBulkGeneration(id))!.mine).toBe(false);
    for (const unknown of [newId(), "x"]) {
      expect(await other.data.generateRest(unknown, "all")).toEqual({
        ok: false,
        failure: "notFound",
      });
    }
    expect(launches).toEqual([]);
    expect((await found(id)).state).toBe("stopped");
  });

  it("refuses a User with another running, naming it, until it's cut off", async () => {
    const { data, id, payGroupId } = await stoppedPartway("stopped itself");
    const running = await start(data, payGroupId);

    expect(await data.generateRest(id, "all")).toEqual({
      ok: false,
      failure: "alreadyRunning",
      runningId: running,
    });
    expect((await found(id)).state).toBe("stopped");

    await launchedAgo(running, 16);
    expect((await data.generateRest(id, "all")).ok).toBe(true);
    expect((await found(running)).state).toBe("stopped");
  });

  it("relaunches it once when asked twice at once", async () => {
    const { data, id } = await stoppedPartway("was cut off");

    const asked = await Promise.all([
      data.generateRest(id, "all"),
      data.generateRest(id, "all"),
    ]);

    expect(asked.filter(({ ok }) => ok)).toHaveLength(1);
    expect(asked).toContainEqual({
      ok: false,
      failure: "alreadyRunning",
      runningId: id,
    });
    expect(launches).toEqual([{ id, launch: 2 }]);
  });

  it("refuses one with no Cycle left", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SK");
    const id = await startAndRun(data, payGroupId);

    expect(await data.generateRest(id, "all")).toEqual({
      ok: false,
      failure: "nothingLeft",
    });
    expect((await found(id)).state).toBe("finished");
  });

  it("marks it stopped again when it can't be launched", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const { user, id } = await stoppedPartway("stopped itself");
    const unlaunchable = createEntitiesData(
      db,
      user,
      memoryPublisher(),
      undefined,
      {
        launchBulkGeneration: async () => {
          throw new Error("No Lambda");
        },
      },
    );

    await unlaunchable.generateRest(id, "all");

    expect(await found(id)).toMatchObject({
      state: "stopped",
      cycles: { total: 2, done: 1 },
    });
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("announcing that a Bulk generation ended", () => {
  /** Its Events still in the outbox. */
  const waiting = async (id: string) =>
    (await db.selectFrom("outbox").select("detail").execute()).filter(
      ({ detail }) => JSON.stringify(detail).includes(id),
    );

  it("says who started it, that it finished, and how many Cycles it covered, did and had problems with", async () => {
    const { user, data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "MT");
    await holdCountryYears(owner, "MT", { 2026: {}, 2027: {}, 2028: {} });
    const { cycleId } = await addSupplementaryCycle(owner, data, added);
    const id = await start(data, added.payGroupId);
    await archive("supplementaryCycles", cycleId);

    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });

    expect((await found(id)).state).toBe("finished");
    expect(endingsOf(id)).toEqual([
      {
        id: expect.any(String),
        by: user,
        bulkGenerationId: id,
        outcome: "finished",
        cycles: { total: 2, done: 2, problems: 1 },
      },
    ]);
    expect(await waiting(id)).toEqual([]);
  });

  it("counts a Cycle whose Generation skipped a Pay period as a problem, as its page does", async () => {
    const { data } = asUser();
    // No Country-year is held, so every Pay period is skipped.
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "CY");
    const id = await start(data, payGroupId);

    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });

    expect(await outcomesOf(id)).toEqual([
      { cycle: regularCycleOf(payGroupId), outcome: "generated" },
    ]);
    expect(endingsOf(id)).toMatchObject([
      { outcome: "finished", cycles: { total: 1, done: 1, problems: 1 } },
    ]);
  });

  it("announces one that stopped itself, then again, with a new id, when it finishes", async () => {
    const { data } = asUser();
    const added = await addSchedulablePayGroup(owner, data, "SI");
    await addSupplementaryCycle(owner, data, added);
    await holdCountryYears(owner, "SI", { 2026: {}, 2027: {}, 2028: {} });
    const id = await start(data, added.payGroupId);
    await outOfTimeAfterRegular(added.payGroupId, id);

    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });
    await data.generateRest(id, "all");
    await runBulkGeneration(db, { id, launch: 2 }, { publisher: bus });
    // A late or repeated run ends nothing, so says nothing.
    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });
    await runBulkGeneration(db, { id, launch: 2 }, { publisher: bus });

    const endings = endingsOf(id);
    expect(endings).toMatchObject([
      { outcome: "stopped", cycles: { total: 2, done: 1, problems: 0 } },
      { outcome: "finished", cycles: { total: 2, done: 2, problems: 0 } },
    ]);
    expect(new Set([id, ...endings.map((ending) => ending.id)]).size).toBe(3);
  });

  it("says nothing of one that was cut off, nor of one that couldn't be launched", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SI");

    const cutOff = await start(data, payGroupId);
    await launchedAgo(cutOff, 16);
    await runBulkGeneration(db, { id: cutOff, launch: 1 }, { publisher: bus });
    // Starting another is when it's marked stopped.
    const unlaunched = await startFor(
      asUser(async () => {
        throw new Error("No Lambda");
      }).data,
      { kind: "pay-group", payGroupId },
    );
    await start(data, payGroupId);

    for (const id of [cutOff, unlaunched]) {
      expect((await found(id)).state).toBe("stopped");
      expect(endingsOf(id)).toEqual([]);
      expect(await waiting(id)).toEqual([]);
    }
  });

  it("leaves its Event in the outbox for the sweep when it can't be published, and still ends", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SI");
    const id = await start(data, payGroupId);

    await runBulkGeneration(
      db,
      { id, launch: 1 },
      { publisher: memoryPublisher({ throws: new Error("Throttled") }) },
    );

    expect((await found(id)).state).toBe("finished");
    expect(await waiting(id)).toHaveLength(1);
    expect(logged).toHaveBeenCalledOnce();
    // The next to drain it publishes it.
    await runBulkGeneration(db, { id, launch: 1 }, { publisher: bus });
    expect(endingsOf(id)).toHaveLength(1);
    expect(await waiting(id)).toEqual([]);
  });
});

describe("listing recent Bulk generations", () => {
  it("lists every User's, latest first, each as it stands", async () => {
    const alice = asUser();
    const bob = asUser();
    const { payGroupId } = await addSchedulablePayGroup(
      owner,
      alice.data,
      "SK",
    );
    await holdCountryYears(owner, "SK", { 2026: {}, 2027: {}, 2028: {} });
    const finished = await startAndRun(alice.data, payGroupId);
    const cutOff = await start(bob.data, payGroupId);
    await launchedAgo(cutOff, 16);
    const running = await start(alice.data, payGroupId);

    const listed = (await asUser().data.listRecentBulkGenerations()).slice(
      0,
      3,
    );

    expect(
      listed.map(({ id, state, startedBy }) => ({ id, state, startedBy })),
    ).toEqual([
      { id: running, state: "running", startedBy: alice.user },
      { id: cutOff, state: "stopped", startedBy: bob.user },
      { id: finished, state: "finished", startedBy: alice.user },
    ]);
    expect(listed[2]).toEqual(await found(finished));
  });

  it("lists the latest 20", async () => {
    const { data } = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SK");
    const started: string[] = [];
    for (let i = 0; i < 21; i++) {
      started.push(await start(asUser().data, payGroupId));
    }

    expect(
      (await data.listRecentBulkGenerations()).map(({ id }) => id),
    ).toEqual(started.slice(1).reverse());
  });
});
