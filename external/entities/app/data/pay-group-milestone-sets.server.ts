import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { MilestoneSet, MilestoneSetKind } from "../lib/milestone-sets.ts";
import type { MilestoneSetRefusal } from "../lib/pay-group-milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { ulid } from "../lib/ulid.ts";

/**
 * A Milestone set as the Pay group form offers it and the Pay groups tab
 * names it: no version.
 */
export type MilestoneSetChoice = Omit<MilestoneSet, "latestVersion">;

/** A Pay group, with its Legal Entity, as a Milestone set's Used by lists it. */
export interface MilestoneSetUser {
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
 * The Pay groups whose Milestone set one is: those that follow it as their
 * Pay frequency and kind's default, and those that name it. Each by its
 * Legal Entity's legal name, then the Legal Entity's id, open Pay groups
 * before Archived ones, then by name, ignoring case, then id.
 */
export interface MilestoneSetUsedBy {
  followers: MilestoneSetUser[];
  namers: MilestoneSetUser[];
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
   * Archived or not, such as a Pay group's own.
   */
  listMilestoneSetChoices(options?: {
    kind?: MilestoneSetKind;
    keep?: readonly (string | null)[];
  }): Promise<MilestoneSetChoice[]>;
  /**
   * The Pay groups whose effective Milestone set is the one with `id`,
   * split into those that follow it as the default and those that name it.
   * The open ones, or, with `archived`, the Archived ones too, a Pay group
   * of an Archived Legal Entity counting as Archived. None for an unknown
   * or malformed id.
   */
  listMilestoneSetUsedBy(
    id: string | undefined,
    options?: { archived?: boolean },
  ): Promise<MilestoneSetUsedBy>;
}

/**
 * The kind of Milestone set a Legal Entity's Pay groups use: Internal for
 * an Internal Legal Entity, External for one that belongs to an Account.
 */
export const milestoneSetKindOf = (
  accountId: string | null,
): MilestoneSetKind => (accountId === null ? "internal" : "external");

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
        .on(
          "defaults.kind",
          "=",
          sql<MilestoneSetKind>`case when legal_entities.account_id is null then 'internal' else 'external' end`,
        ),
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
        return { followers: [], namers: [] };
      }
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
      const users = rows.map((row) => ({
        named: row.milestoneSetId !== null,
        user: {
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
        followers: users.filter(({ named }) => !named).map(({ user }) => user),
        namers: users.filter(({ named }) => named).map(({ user }) => user),
      };
    },
  };
}

/**
 * Why a write, in `trx`, can't give a Pay group of `frequency`, whose Legal
 * Entity's Pay groups use `kind`'s sets, the Milestone set `chosen` in
 * place of its `current` one (none for one it adds), or `undefined` if it
 * may. Following the default (`null`) and keeping the current one,
 * Archived or not, are always allowed. A newly chosen one is read as it is
 * now and refused if it's unknown (`milestoneSetUnavailable`), of another
 * Pay frequency (`milestoneSetOtherFrequency`) or kind
 * (`milestoneSetOtherKind`), or Archived (`milestoneSetArchived`); if it's
 * open, its row is shared-locked, so it can't be Archived until the write
 * commits.
 */
export async function refuseNewMilestoneSet(
  trx: Kysely<DB>,
  chosen: string | null,
  { frequency, kind }: { frequency: PayFrequency; kind: MilestoneSetKind },
  current: string | null = null,
): Promise<MilestoneSetRefusal | undefined> {
  if (chosen === null || chosen === current) return undefined;
  if (!ulid.test(chosen)) return "milestoneSetUnavailable";
  const milestoneSet = await trx
    .selectFrom("milestoneSets")
    .select(["frequency", "kind", "archived"])
    .where("id", "=", chosen)
    .forShare()
    .executeTakeFirst();
  if (!milestoneSet) return "milestoneSetUnavailable";
  if (milestoneSet.frequency !== frequency) return "milestoneSetOtherFrequency";
  if (milestoneSet.kind !== kind) return "milestoneSetOtherKind";
  return milestoneSet.archived ? "milestoneSetArchived" : undefined;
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
