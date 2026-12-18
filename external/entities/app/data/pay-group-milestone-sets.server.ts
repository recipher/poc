import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { MilestoneSet, MilestoneSetKind } from "../lib/milestone-sets.ts";
import {
  milestoneSetKindOf,
  type MilestoneSetRefusal,
} from "../lib/pay-group-milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { ulid } from "../lib/ulid.ts";

import { offCyclesWithMilestoneSets } from "./off-cycle-records.server.ts";
import { refuseNewChoice } from "./writes.server.ts";

/**
 * A Milestone set as the Pay group form offers it and the Pay groups tab
 * names it: no version, and a Pay frequency, as a Pay group never names an
 * Off-cycle milestone set.
 */
export type MilestoneSetChoice = Omit<
  MilestoneSet,
  "latestVersion" | "frequency"
> & { frequency: PayFrequency };

/** A Pay group, with its Legal Entity, as a Milestone set's Used by lists it. */
export interface MilestoneSetPayGroup {
  id: string;
  name: string;
  /** Whether it, or its Legal Entity, is Archived. */
  archived: boolean;
  legalEntity: {
    id: string;
    legalName: string;
    /** For its flag. */
    country: Country;
    archived: boolean;
  };
}

/**
 * A Supplementary cycle, with its Pay group and Legal Entity, as a
 * Milestone set's Used by lists it.
 */
export interface MilestoneSetSupplementaryCycle {
  id: string;
  name: string;
  /** Whether it, its Pay group or its Legal Entity is Archived. */
  archived: boolean;
  payGroup: { id: string; name: string };
  legalEntity: { id: string; legalName: string };
}

/**
 * The Pay groups whose Milestone set one is: those that follow it as their
 * Pay frequency and kind's default, and those that name it. Each by its
 * Legal Entity's legal name, then the Legal Entity's id, open Pay groups
 * before Archived ones, then by name, ignoring case, then id. And the
 * Supplementary cycles that name it, ordered likewise, by their Pay
 * group's name, then their own. Then the Off-cycles that use it, naming
 * it or following it as their Off-cycle pool's default, ordered likewise.
 */
export interface MilestoneSetUsedBy {
  following: MilestoneSetPayGroup[];
  naming: MilestoneSetPayGroup[];
  cycles: MilestoneSetSupplementaryCycle[];
  offCycles: MilestoneSetSupplementaryCycle[];
}

/**
 * What Entities' loaders read of the Milestone sets its Pay groups use
 * (ADR 0051), following ADR 0050's pattern for the Payroll provider: a Pay
 * group names its own set, or follows its Pay frequency and its Legal
 * Entity's kind's default, whichever that is now.
 */
export interface PayGroupMilestoneSetData {
  /**
   * The Milestone set the Legal Entity `legalEntityId`'s Pay group
   * `payGroupId` uses: its own, if it names one, else its Pay frequency and
   * its Legal Entity's kind's default, read now, so making another set the
   * default moves it at once. `undefined` for an unknown or malformed id,
   * or another Legal Entity's Pay group.
   */
  findEffectiveMilestoneSet(
    legalEntityId: string | undefined,
    payGroupId: string | undefined,
  ): Promise<MilestoneSet | undefined>;
  /**
   * The Milestone sets a Pay group may choose from, by name, ignoring case,
   * then id: the open ones, of `kind` if given, and any of `keep`,
   * Archived or not, such as a Pay group's own. Only sets with a Pay
   * frequency: the Off-cycle pool's are never a Pay group's.
   */
  listMilestoneSetChoices(options?: {
    kind?: MilestoneSetKind;
    keep?: readonly (string | null)[];
  }): Promise<MilestoneSetChoice[]>;
  /**
   * The Pay groups whose effective Milestone set is the one with `id`,
   * split into those that follow it as the default and those that name it,
   * the Supplementary cycles that name it, and the Off-cycles that use it.
   * The open ones, or, with
   * `archived`, the Archived ones too, a Pay group of an Archived Legal
   * Entity, and a cycle or Off-cycle of an Archived Pay group, counting as
   * Archived.
   * None for an unknown or malformed id.
   */
  listMilestoneSetUsedBy(
    id: string | undefined,
    options?: { archived?: boolean },
  ): Promise<MilestoneSetUsedBy>;
}

/**
 * `milestoneSetKindOf` in SQL, for the `legal_entities` row a query joins:
 * its kinds come from it, so the rule has one home.
 */
const legalEntityMilestoneSetKind = sql<MilestoneSetKind>`case when legal_entities.account_id is null then ${sql.lit(milestoneSetKindOf(null))} else ${sql.lit(milestoneSetKindOf(""))} end`;

/**
 * The Pay groups, with their Legal Entities and their Pay frequency and
 * kind's default Milestone set (`defaults`). The one place a Pay group's
 * effective set is worked out, with `effective`.
 */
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

/**
 * A Pay group's effective Milestone set's id, in a query `withDefaults`
 * starts: its own, else its Pay frequency and kind's default.
 */
const effective = sql<
  string | null
>`coalesce(pay_groups.milestone_set_id, defaults.id)`;

/** Entities' Pay groups' Milestone sets, read from `db`. */
export function createPayGroupMilestoneSetData(
  db: Kysely<DB>,
): PayGroupMilestoneSetData {
  /** The Milestone set with `id`, with its latest version's number. */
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

/**
 * Why a write, in `trx`, can't give a Pay group of `frequency`, whose Legal
 * Entity's Pay groups use `kind`'s sets, the Milestone set `chosen` in
 * place of its `current` one, as `refuseNewChoice` says, following the
 * default being none: an unknown one is `milestoneSetUnavailable`, one of
 * another Pay frequency `milestoneSetOtherFrequency`, of another kind
 * `milestoneSetOtherKind`, and an Archived one `milestoneSetArchived`.
 */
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

/**
 * How a Pay group's Changes record the Milestone set `id`: by its name, or
 * `defaultMilestoneSet` when it follows the default, never the default's
 * name at that moment.
 */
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

/** How a Pay group's Changes record that it follows the default set. */
export const defaultMilestoneSet = "Default";
