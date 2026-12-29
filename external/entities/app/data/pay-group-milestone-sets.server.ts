import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { legalEntityMilestoneSetKind } from "../lib/milestone-set-kinds.server.ts";
import type { MilestoneSet, MilestoneSetKind } from "../lib/milestone-sets.ts";
import type { MilestoneSetRefusal } from "../lib/pay-group-milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { ulid } from "../lib/ulid.ts";

import { offCyclesWithMilestoneSets } from "./off-cycle-records.server.ts";
import { refuseNewChoice } from "./writes.server.ts";

export type MilestoneSetChoice = Omit<
  MilestoneSet,
  "latestVersion" | "frequency"
> & { frequency: PayFrequency };

export interface MilestoneSetPayGroup {
  id: string;
  name: string;
  archived: boolean;
  legalEntity: {
    id: string;
    legalName: string;
    country: Country;
    archived: boolean;
  };
}

export interface MilestoneSetSupplementaryCycle {
  id: string;
  name: string;
  archived: boolean;
  payGroup: { id: string; name: string };
  legalEntity: { id: string; legalName: string };
}

export interface MilestoneSetUsedBy {
  following: MilestoneSetPayGroup[];
  naming: MilestoneSetPayGroup[];
  cycles: MilestoneSetSupplementaryCycle[];
  offCycles: MilestoneSetSupplementaryCycle[];
}

export interface PayGroupMilestoneSetData {
  findEffectiveMilestoneSet(
    legalEntityId: string | undefined,
    payGroupId: string | undefined,
  ): Promise<MilestoneSet | undefined>;
  listMilestoneSetChoices(options?: {
    kind?: MilestoneSetKind;
    keep?: readonly (string | null)[];
  }): Promise<MilestoneSetChoice[]>;
  listMilestoneSetUsedBy(
    id: string | undefined,
    options?: { archived?: boolean },
  ): Promise<MilestoneSetUsedBy>;
}

function withDefaults(db: Kysely<DB>) {
  return db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("milestoneSets as defaults", (join) =>
      join
        .onRef("defaults.frequency", "=", "payGroups.frequency")
        .on("defaults.isDefault", "=", true)
        .on("defaults.kind", "=", legalEntityMilestoneSetKind),
    );
}

const effective = sql<
  string | null
>`coalesce(pay_groups.milestone_set_id, defaults.id)`;

export function createPayGroupMilestoneSetData(
  db: Kysely<DB>,
): PayGroupMilestoneSetData {
  const milestoneSetWithLatest = (id: string) =>
    db
      .selectFrom("milestoneSets")
      .select((eb) => [
        "milestoneSets.id",
        "milestoneSets.name",
        "milestoneSets.frequency",
        "milestoneSets.kind",
        "milestoneSets.isDefault",
        "milestoneSets.archived",
        eb
          .selectFrom("milestoneSetVersions")
          .select((eb) => eb.fn.max("number").as("latestVersion"))
          .whereRef(
            "milestoneSetVersions.milestoneSetId",
            "=",
            "milestoneSets.id",
          )
          .as("latestVersion"),
      ])
      .where("milestoneSets.id", "=", id)
      .executeTakeFirst();

  return {
    async findEffectiveMilestoneSet(legalEntityId, payGroupId) {
      if (
        legalEntityId === undefined ||
        payGroupId === undefined ||
        !ulid.test(legalEntityId) ||
        !ulid.test(payGroupId)
      ) {
        return undefined;
      }
      const row = await withDefaults(db)
        .select(effective.as("milestoneSetId"))
        .where("payGroups.id", "=", payGroupId)
        .where("payGroups.legalEntityId", "=", legalEntityId)
        .executeTakeFirst();
      if (!row?.milestoneSetId) return undefined;
      const set = await milestoneSetWithLatest(row.milestoneSetId);
      return set && { ...set, latestVersion: set.latestVersion ?? 0 };
    },

    async listMilestoneSetChoices({ kind, keep = [] } = {}) {
      const kept = keep.filter((id): id is string => id !== null);
      return db
        .selectFrom("milestoneSets")
        .select(["id", "name", "frequency", "kind", "isDefault", "archived"])
        .where("frequency", "is not", null)
        .$narrowType<{ frequency: PayFrequency }>()
        .where((eb) =>
          eb.or([
            eb.and([
              eb("archived", "=", false),
              ...(kind === undefined ? [] : [eb("kind", "=", kind)]),
            ]),
            ...(kept.length === 0 ? [] : [eb("id", "in", kept)]),
          ]),
        )
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async listMilestoneSetUsedBy(id, { archived = false } = {}) {
      if (id === undefined || !ulid.test(id)) {
        return { following: [], naming: [], cycles: [], offCycles: [] };
      }
      const offCycles = await offCyclesWithMilestoneSets(db)
        .select([
          "payGroups.name as payGroupName",
          "payGroups.archived as payGroupArchived",
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
          "legalEntities.archived as legalEntityArchived",
        ])
        .where("effective.id", "=", id)
        .$if(!archived, (qb) =>
          qb
            .where("offCycles.archived", "=", false)
            .where("payGroups.archived", "=", false)
            .where("legalEntities.archived", "=", false),
        )
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .orderBy(sql`lower(pay_groups.name)`)
        .orderBy("payGroups.id")
        .orderBy("offCycles.archived")
        .orderBy(sql`lower(off_cycles.name)`)
        .orderBy("offCycles.id")
        .execute();
      const cycles = await db
        .selectFrom("supplementaryCycles")
        .innerJoin(
          "payGroups",
          "payGroups.id",
          "supplementaryCycles.payGroupId",
        )
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .select([
          "supplementaryCycles.id",
          "supplementaryCycles.name",
          "supplementaryCycles.archived",
          "payGroups.id as payGroupId",
          "payGroups.name as payGroupName",
          "payGroups.archived as payGroupArchived",
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
          "legalEntities.archived as legalEntityArchived",
        ])
        .where("supplementaryCycles.milestoneSetId", "=", id)
        .$if(!archived, (qb) =>
          qb
            .where("supplementaryCycles.archived", "=", false)
            .where("payGroups.archived", "=", false)
            .where("legalEntities.archived", "=", false),
        )
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .orderBy(sql`lower(pay_groups.name)`)
        .orderBy("payGroups.id")
        .orderBy("supplementaryCycles.archived")
        .orderBy(sql`lower(supplementary_cycles.name)`)
        .orderBy("supplementaryCycles.id")
        .execute();
      const rows = await withDefaults(db)
        .select([
          "payGroups.id",
          "payGroups.name",
          "payGroups.archived",
          "payGroups.milestoneSetId",
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
          "legalEntities.country",
          "legalEntities.archived as legalEntityArchived",
        ])
        .where(effective, "=", id)
        .$if(!archived, (qb) =>
          qb
            .where("payGroups.archived", "=", false)
            .where("legalEntities.archived", "=", false),
        )
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .orderBy("payGroups.archived")
        .orderBy(sql`lower(pay_groups.name)`)
        .orderBy("payGroups.id")
        .execute();
      const payGroups = rows.map((row) => ({
        named: row.milestoneSetId !== null,
        payGroup: {
          id: row.id,
          name: row.name,
          archived: row.archived || row.legalEntityArchived,
          legalEntity: {
            id: row.legalEntityId,
            legalName: row.legalName,
            country: row.country,
            archived: row.legalEntityArchived,
          },
        },
      }));
      return {
        following: payGroups
          .filter(({ named }) => !named)
          .map(({ payGroup }) => payGroup),
        naming: payGroups
          .filter(({ named }) => named)
          .map(({ payGroup }) => payGroup),
        cycles: cycles.map((row) => ({
          id: row.id,
          name: row.name,
          archived:
            row.archived || row.payGroupArchived || row.legalEntityArchived,
          payGroup: { id: row.payGroupId, name: row.payGroupName },
          legalEntity: { id: row.legalEntityId, legalName: row.legalName },
        })),
        offCycles: offCycles.map((row) => ({
          id: row.id,
          name: row.name,
          archived:
            row.archived || row.payGroupArchived || row.legalEntityArchived,
          payGroup: { id: row.payGroupId, name: row.payGroupName },
          legalEntity: { id: row.legalEntityId, legalName: row.legalName },
        })),
      };
    },
  };
}

export function refuseNewMilestoneSet(
  trx: Kysely<DB>,
  chosen: string | null,
  {
    frequency,
    kind,
  }: {
    /** `null` for an Off-cycle, which names an Off-cycle milestone set. */
    frequency: PayFrequency | null;
    kind: MilestoneSetKind;
  },
  current: string | null = null,
): Promise<MilestoneSetRefusal | undefined> {
  return refuseNewChoice(chosen, current, {
    read: (id) =>
      trx
        .selectFrom("milestoneSets")
        .select(["frequency", "kind", "archived"])
        .where("id", "=", id)
        .forShare()
        .executeTakeFirst(),
    unavailable: "milestoneSetUnavailable",
    refuse: (milestoneSet) => {
      if (milestoneSet.frequency !== frequency) {
        return "milestoneSetOtherFrequency";
      }
      if (milestoneSet.kind !== kind) return "milestoneSetOtherKind";
      return milestoneSet.archived ? "milestoneSetArchived" : undefined;
    },
  });
}

export async function milestoneSetChangeValue(
  db: Kysely<DB>,
  id: string | null,
): Promise<string> {
  if (id === null) return defaultMilestoneSet;
  const { name } = await db
    .selectFrom("milestoneSets")
    .select("name")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return name;
}

export const defaultMilestoneSet = "Default";
