// Bulk generations as the pages start and read them. What one does once
// launched is in `bulk-generation-run.server.ts`.
import { newId, type Author, type Result } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  schedulableMonths,
  type BulkCycleOutcome,
  type BulkGenerationScope,
  type BulkGenerationState,
  type BulkRefusal,
  type Months,
} from "../lib/schedules/bulk-generations.ts";
import type { PeriodOutcome } from "../lib/schedules/generations.ts";
import {
  todayInUtc,
  type PayPeriodStructure,
} from "../lib/schedules/pay-periods.ts";
import {
  regularCycleOf,
  supplementaryCycleIdOf,
  supplementaryCycleKeyOf,
  type CycleKey,
} from "../lib/schedules/schedule-keys.ts";
import { ulid } from "../lib/ulid.ts";
import {
  cutOff,
  cutOffAt,
  stopCutOff,
  stopUnlaunched,
  type LaunchedBulkGeneration,
} from "./bulk-generation-run.server.ts";
import { coveredCycles } from "./bulk-generation-scope.server.ts";
import type { ManagedTeams } from "./legal-entity-access.server.ts";
import { legalEntityManagedBy } from "./operations-teams.server.ts";
import type { PayGroupLockRefusal } from "./schedule-records.server.ts";
import { isUniqueClash } from "./writes.server.ts";

/** Has a Bulk generation run, without waiting for it. Throws if it can't. */
export type LaunchBulkGeneration = (
  launched: LaunchedBulkGeneration,
) => Promise<void>;

export interface BulkGenerationOptions {
  /** By default it's only recorded, for a test to run or leave. */
  launchBulkGeneration?: LaunchBulkGeneration;
}

/** The User has one running, `running`. */
interface AlreadyRunning {
  ok: false;
  failure: "alreadyRunning";
  running: string;
}

/** `nothingCovered`: no open Cycle of it has a Pay period in its months. */
type StartRefusal = PayGroupLockRefusal | "nothingCovered";

export type StartBulkGenerationResult =
  Result<{ id: string }, StartRefusal> | AlreadyRunning;

/**
 * Refused with `notMine` for one another User started, and `nothingLeft` once
 * each of its Cycles has an outcome.
 */
export type GenerateRestResult =
  | Result<{ id: string }, "notFound" | "notMine" | "nothingLeft">
  | AlreadyRunning;

interface NamedLegalEntity {
  id: string;
  legalName: string;
}

/** What a Bulk generation was started for, by name. */
export type NamedScope =
  | { kind: "all-legal-entities" }
  | { kind: "legal-entity"; legalEntity: NamedLegalEntity }
  | {
      kind: "pay-group";
      payGroup: { id: string; name: string };
      legalEntity: NamedLegalEntity;
    };

export interface BulkGeneration {
  id: string;
  startedBy: Author;
  /** Whether the User started it, so may generate the rest. */
  mine: boolean;
  startedAt: Date;
  scope: NamedScope;
  /** Its months, by their first days. */
  fromMonth: string;
  toMonth: string;
  /** `stopped` too for one that was cut off, whatever is saved. */
  state: BulkGenerationState;
  endedAt: Date | null;
  /** How many Cycles it covers, and how many have an outcome. */
  cycles: { total: number; done: number };
}

/** A Cycle a Bulk generation covers, and what became of it. */
export interface BulkGenerationCycle {
  cycle: CycleKey;
  /** `null` for the Regular cycle. */
  cycleName: string | null;
  /** What sets its Pay periods' days, as it is now. */
  structure: PayPeriodStructure;
  payGroupName: string;
  legalEntity: NamedLegalEntity;
  from: string;
  to: string;
  /** `null` until it's done. */
  outcome: BulkCycleOutcome | null;
  refusal: BulkRefusal | null;
  /** Its Generation, and what that did to each Pay period. */
  generation: { id: string; outcomes: PeriodOutcome[] } | null;
}

/** How many Cycles a Bulk generation covers, and of how many Pay groups. */
export interface BulkGenerationSize {
  cycles: number;
  payGroups: number;
}

export interface BulkGenerationsData {
  /**
   * Starts one over `months`, those outside the schedulable ones left out,
   * and by default all of them, and launches it. One that can't be launched
   * is marked stopped, and still starts. What it covers is settled as it
   * starts: what whoever manages `teams`' may generate, by default everything.
   */
  startBulkGeneration(
    scope: BulkGenerationScope,
    months?: Months,
    teams?: ManagedTeams,
  ): Promise<StartBulkGenerationResult>;
  /** What one started now, over `months`, would cover for them. */
  sizeOfBulkGeneration(
    scope: BulkGenerationScope,
    months: Months,
    teams?: ManagedTeams,
  ): Promise<BulkGenerationSize>;
  /**
   * Launches again the User's own one that stopped or was cut off, for the
   * Cycles that have no outcome yet. One that can't be launched is marked
   * stopped again. `alreadyRunning` may name this one. A Cycle left whose
   * Legal Entity isn't one of `teams`', by default everyone's, is skipped.
   */
  generateRest(id: string, teams?: ManagedTeams): Promise<GenerateRestResult>;
  findBulkGeneration(id: string): Promise<BulkGeneration | undefined>;
  /** The latest 20 anyone started, or only the User's own, latest first. */
  listRecentBulkGenerations(options?: {
    mine?: boolean;
  }): Promise<BulkGeneration[]>;
  /**
   * Its Cycles, by Legal Entity, Pay group, then as it takes them: those of
   * the Legal Entities `teams` operate now, by default all of them.
   */
  listBulkGenerationCycles(
    id: string,
    teams?: ManagedTeams,
  ): Promise<BulkGenerationCycle[]>;
}

export function createBulkGenerationsData(
  db: Kysely<DB>,
  author: Author,
  { launchBulkGeneration }: BulkGenerationOptions = {},
): BulkGenerationsData {
  /** Why `scope`, which covers no Cycle, can't be started. */
  async function refusalOf(scope: BulkGenerationScope): Promise<StartRefusal> {
    if (scope.kind === "all-legal-entities") return "nothingCovered";
    const archived =
      scope.kind === "legal-entity"
        ? await db
            .selectFrom("legalEntities")
            .select([
              "archived as legalEntityArchived",
              sql<boolean>`false`.as("payGroupArchived"),
            ])
            .where("id", "=", scope.legalEntityId)
            .executeTakeFirst()
        : await db
            .selectFrom("payGroups")
            .innerJoin(
              "legalEntities",
              "legalEntities.id",
              "payGroups.legalEntityId",
            )
            .select([
              "legalEntities.archived as legalEntityArchived",
              "payGroups.archived as payGroupArchived",
            ])
            .where("payGroups.id", "=", scope.payGroupId)
            .executeTakeFirst();
    if (!archived) return "notFound";
    if (archived.payGroupArchived) return "payGroupArchived";
    return archived.legalEntityArchived
      ? "legalEntityArchived"
      : "nothingCovered";
  }

  async function runningId(): Promise<string | undefined> {
    const running = await db
      .selectFrom("bulkGenerations")
      .select("id")
      .where(sql<string>`started_by ->> 'id'`, "=", author.id)
      .where("state", "=", "running")
      .executeTakeFirst();
    return running?.id;
  }

  /** Saves one and its Cycles: `undefined` when `scope` covers none. */
  async function save(
    scope: BulkGenerationScope,
    chosen: Months | undefined,
    teams: ManagedTeams,
  ): Promise<string | undefined> {
    return db.transaction().execute(async (trx) => {
      const months = schedulableMonths(todayInUtc());
      if (chosen && chosen.from > months.from) months.from = chosen.from;
      if (chosen && chosen.to < months.to) months.to = chosen.to;
      const cycles = await coveredCycles(trx, scope, months, teams);
      if (cycles.length === 0) return undefined;
      await stopCutOff(trx, author.id);
      const id = newId();
      await trx
        .insertInto("bulkGenerations")
        .values({
          id,
          startedBy: author,
          scope: scope.kind,
          legalEntityId:
            scope.kind === "legal-entity" ? scope.legalEntityId : null,
          payGroupId: scope.kind === "pay-group" ? scope.payGroupId : null,
          fromMonth: months.from,
          toMonth: months.to,
        })
        .execute();
      // In Pay group id order, as an Archive locks them, since each row's
      // foreign key waits on its Pay group's lock.
      await trx
        .insertInto("bulkGenerationCycles")
        .values(
          cycles.map(({ cycle, from, to }, position) => ({
            bulkGenerationId: id,
            position,
            payGroupId: cycle.payGroupId,
            supplementaryCycleId: supplementaryCycleIdOf(cycle),
            fromFirstDay: from,
            toFirstDay: to,
          })),
        )
        .execute();
      return id;
    });
  }

  /**
   * What `launching` answers, which sets one running, or that the User has
   * one running already.
   */
  async function unlessRunning<T>(
    launching: () => Promise<T>,
  ): Promise<T | AlreadyRunning> {
    try {
      return await launching();
    } catch (error) {
      if (!isUniqueClash(error, "bulk_generations_one_running_key")) {
        throw error;
      }
      const running = await runningId();
      // It ended since: nothing's in the way now.
      if (!running) return unlessRunning(launching);
      return { ok: false, failure: "alreadyRunning", running };
    }
  }

  async function launch(launched: LaunchedBulkGeneration) {
    try {
      await launchBulkGeneration?.(launched);
    } catch (error) {
      console.error(
        `Bulk generation ${launched.id} couldn't be launched`,
        error,
      );
      await stopUnlaunched(db, launched);
    }
    return { ok: true, value: { id: launched.id } } as const;
  }

  async function start(
    scope: BulkGenerationScope,
    months?: Months,
    teams: ManagedTeams = "all",
  ): Promise<StartBulkGenerationResult> {
    if (
      (scope.kind === "legal-entity" && !ulid.test(scope.legalEntityId)) ||
      (scope.kind === "pay-group" && !ulid.test(scope.payGroupId))
    ) {
      return { ok: false, failure: "notFound" };
    }
    const saved = await unlessRunning(() => save(scope, months, teams));
    if (!saved) return { ok: false, failure: await refusalOf(scope) };
    if (typeof saved !== "string") return saved;
    return launch({ id: saved, launch: 1 });
  }

  /** Sets it running under a new launch, and says which, or why not. */
  async function relaunch(id: string, teams: ManagedTeams) {
    return db.transaction().execute(async (trx) => {
      await stopCutOff(trx, author.id);
      const held = await trx
        .selectFrom("bulkGenerations")
        .select((eb) => [
          "startedBy",
          "state",
          "launch",
          eb
            .exists(
              eb
                .selectFrom("bulkGenerationCycles")
                .select("position")
                .where("bulkGenerationId", "=", id)
                .where("outcome", "is", null),
            )
            .as("anyLeft"),
        ])
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!held) return { ok: false, failure: "notFound" } as const;
      if (held.startedBy.id !== author.id) {
        return { ok: false, failure: "notMine" } as const;
      }
      if (held.state === "running") {
        return { ok: false, failure: "alreadyRunning", running: id } as const;
      }
      if (!held.anyLeft) return { ok: false, failure: "nothingLeft" } as const;
      if (teams !== "all") {
        await trx
          .updateTable("bulkGenerationCycles")
          .set({ outcome: "skipped" })
          .where("bulkGenerationId", "=", id)
          .where("outcome", "is", null)
          .where("payGroupId", "not in", (eb) =>
            eb
              .selectFrom("payGroups")
              .innerJoin(
                "legalEntities",
                "legalEntities.id",
                "payGroups.legalEntityId",
              )
              .select("payGroups.id")
              .where(legalEntityManagedBy(teams)),
          )
          .execute();
      }
      const launched = { id, launch: held.launch + 1 };
      await trx
        .updateTable("bulkGenerations")
        .set({
          state: "running",
          endedAt: null,
          launch: launched.launch,
          launchedAt: sql<Date>`now()`,
        })
        .where("id", "=", id)
        .execute();
      return { ok: true, value: launched } as const;
    });
  }

  return {
    startBulkGeneration: start,

    async generateRest(id, teams = "all") {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      const relaunched = await unlessRunning(() => relaunch(id, teams));
      return relaunched.ok ? launch(relaunched.value) : relaunched;
    },

    async sizeOfBulkGeneration(scope, months, teams = "all") {
      const cycles = await coveredCycles(db, scope, months, teams);
      return {
        cycles: cycles.length,
        payGroups: new Set(cycles.map(({ cycle }) => cycle.payGroupId)).size,
      };
    },

    async findBulkGeneration(id) {
      if (!ulid.test(id)) return undefined;
      const row = await selectBulkGenerations(db)
        .where("bulkGenerations.id", "=", id)
        .executeTakeFirst();
      return row && bulkGenerationOf(row, author);
    },

    async listRecentBulkGenerations({ mine = false } = {}) {
      const rows = await selectBulkGenerations(db)
        .$if(mine, (qb) =>
          qb.where(
            sql<string>`bulk_generations.started_by ->> 'id'`,
            "=",
            author.id,
          ),
        )
        .orderBy("bulkGenerations.startedAt", "desc")
        .orderBy("bulkGenerations.id", "desc")
        .limit(20)
        .execute();
      return rows.map((row) => bulkGenerationOf(row, author));
    },

    async listBulkGenerationCycles(id, teams = "all") {
      const rows = await db
        .selectFrom("bulkGenerationCycles as covered")
        .innerJoin("payGroups", "payGroups.id", "covered.payGroupId")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .leftJoin(
          "supplementaryCycles",
          "supplementaryCycles.id",
          "covered.supplementaryCycleId",
        )
        .leftJoin("generations", "generations.id", "covered.generationId")
        .select([
          "covered.payGroupId",
          "covered.supplementaryCycleId",
          "covered.fromFirstDay",
          "covered.toFirstDay",
          "covered.outcome",
          "covered.refusal",
          "covered.generationId",
          "generations.outcomes",
          "supplementaryCycles.name as cycleName",
          "supplementaryCycles.frequency as cycleFrequency",
          "supplementaryCycles.periodStart as cyclePeriodStart",
          "payGroups.frequency",
          "payGroups.periodStart",
          "payGroups.name as payGroupName",
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
        ])
        .where("covered.bulkGenerationId", "=", id)
        .where(legalEntityManagedBy(teams))
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .orderBy(sql`lower(pay_groups.name)`)
        .orderBy("payGroups.id")
        .orderBy("covered.position")
        .execute();
      return rows.map((row) => ({
        cycle:
          row.supplementaryCycleId === null
            ? regularCycleOf(row.payGroupId)
            : supplementaryCycleKeyOf(row.payGroupId, row.supplementaryCycleId),
        cycleName: row.cycleName,
        structure:
          row.cycleFrequency === null
            ? { frequency: row.frequency, periodStart: row.periodStart }
            : {
                frequency: row.cycleFrequency,
                periodStart: row.cyclePeriodStart,
              },
        payGroupName: row.payGroupName,
        legalEntity: { id: row.legalEntityId, legalName: row.legalName },
        from: row.fromFirstDay,
        to: row.toFirstDay,
        outcome: row.outcome,
        refusal: row.refusal,
        generation:
          row.generationId === null
            ? null
            : {
                id: row.generationId,
                outcomes: row.outcomes as PeriodOutcome[],
              },
      }));
    },
  };
}

/** Bulk generations, each as it stands, with the names of what it covers. */
const selectBulkGenerations = (db: Kysely<DB>) =>
  db
    .selectFrom("bulkGenerations")
    .leftJoin("payGroups", "payGroups.id", "bulkGenerations.payGroupId")
    .leftJoin("legalEntities", (join) =>
      join.on((eb) =>
        eb(
          "legalEntities.id",
          "=",
          eb.fn.coalesce(
            "bulkGenerations.legalEntityId",
            "payGroups.legalEntityId",
          ),
        ),
      ),
    )
    .select([
      "bulkGenerations.id",
      "bulkGenerations.startedBy",
      "bulkGenerations.startedAt",
      "bulkGenerations.scope",
      "bulkGenerations.fromMonth",
      "bulkGenerations.toMonth",
      sql<BulkGenerationState>`case when ${cutOff} then 'stopped' else bulk_generations.state end`.as(
        "state",
      ),
      sql<Date | null>`case when ${cutOff} then ${cutOffAt} else bulk_generations.ended_at end`.as(
        "endedAt",
      ),
      "payGroups.id as payGroupId",
      "payGroups.name as payGroupName",
      "legalEntities.id as legalEntityId",
      "legalEntities.legalName",
    ])
    .select((eb) => {
      const cycles = eb
        .selectFrom("bulkGenerationCycles")
        .whereRef("bulkGenerationId", "=", "bulkGenerations.id");
      return [
        cycles.select(sql<number>`count(*)::int`.as("total")).as("total"),
        cycles.select(sql<number>`count(outcome)::int`.as("done")).as("done"),
      ];
    });

function bulkGenerationOf(
  row: Awaited<
    ReturnType<ReturnType<typeof selectBulkGenerations>["execute"]>
  >[number],
  user: Author,
): BulkGeneration {
  const { id, startedBy, startedAt, fromMonth, toMonth, state, endedAt } = row;
  return {
    id,
    startedBy,
    mine: startedBy.id === user.id,
    startedAt,
    scope: namedScopeOf(row),
    fromMonth,
    toMonth,
    state,
    endedAt,
    cycles: { total: row.total!, done: row.done! },
  };
}

/** The scope of a row, whose checks and foreign keys hold the names it needs. */
function namedScopeOf(row: {
  scope: NamedScope["kind"];
  payGroupId: string | null;
  payGroupName: string | null;
  legalEntityId: string | null;
  legalName: string | null;
}): NamedScope {
  if (row.scope === "all-legal-entities") return { kind: row.scope };
  const legalEntity = { id: row.legalEntityId!, legalName: row.legalName! };
  return row.scope === "legal-entity"
    ? { kind: row.scope, legalEntity }
    : {
        kind: row.scope,
        payGroup: { id: row.payGroupId!, name: row.payGroupName! },
        legalEntity,
      };
}
