import { SYSTEM } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { PoliciesData } from "../app/data/policies-data.ts";
import type { TypeSettings } from "../app/lib/policies.ts";
import type { LeaveYear } from "../app/lib/leave-year-setting.ts";
import { skipped, valueOf } from "./seed-writing.ts";
import type { DB } from "./types.ts";

/**
 * The day the seed's first Policies are written on: before every Leave year
 * it tells of, so that their Types have counted all along and its closed
 * Leave years carry over. What goes onto them later is written today.
 */
export const seededSince = "2000-01-01";

/** What a part of the seed sets on one Policy, an Account's after its Country's. */
export interface SeededPolicy {
  key: string;
  /** The key of the Country's, for an Account's: without it, neither is written. */
  under?: string;
  country: Country;
  /** The Region it's for, or none for the whole Country. */
  region?: string;
  accountId: string | null;
  /** When it starts the Leave year, where the part sets that too. */
  leaveYear?: LeaveYear;
  /** Each Type's id, and what it sets. */
  entries: [string, TypeSettings][];
}

/**
 * The ids of every Policy but a Region's, which only the seed's part for
 * them writes, so no other takes one for its own having gone.
 */
export const ofNoRegion = (db: Kysely<DB>) =>
  db.selectFrom("policies").select("id").where("region", "is", null);

/**
 * Whether the seed alone has written the Policy with `id`: every Change on
 * its History is System's, whom the seed writes Policies as and an
 * Administrator never is.
 */
export async function isSeeds(db: Kysely<DB>, id: string) {
  const changes = await db
    .selectFrom("history")
    .select(sql<string>`author ->> 'id'`.as("by"))
    .where("recordKind", "=", "policy")
    .where("recordId", "=", id)
    .execute();
  return changes.length > 0 && changes.every(({ by }) => by === SYSTEM.id);
}

/**
 * Adds each of `seeded`'s Types to its Policy, and its Leave year if it
 * gives one, changing nothing else it sets, for the parts of the seed that
 * go after others have made Policies: a Policy that isn't there is added, one the seed alone has written gains
 * them, and one anyone else added or changed is left as it is, with a
 * warning that it goes without `what`. Written on `today`. Gives the ids of those written, by
 * key.
 */
export async function writeOnSeededPolicies(
  db: Kysely<DB>,
  policies: PoliciesData,
  seeded: readonly SeededPolicy[],
  what: string,
  today: string,
): Promise<Map<string, string>> {
  const written = new Map<string, string>();
  for (const seededPolicy of seeded) {
    const { key, under, country, region, accountId, leaveYear, entries } =
      seededPolicy;
    if (under !== undefined && !written.has(under)) continue;
    const there = await policies.policyAt(country, accountId, region);
    if (there && !(await isSeeds(db, there.id))) {
      skipped(
        `${what} in the ${key} Policy`,
        "a Policy is already there, left as it is",
      );
      continue;
    }
    const { id } =
      there ??
      valueOf(
        await policies.addPolicy(country, accountId, region),
        `add the ${key} Policy`,
      );
    if (leaveYear) {
      valueOf(
        await policies.setLeaveYear(id, leaveYear),
        `set the ${key} Policy's Leave year`,
      );
    }
    for (const [typeId, settings] of entries) {
      const set = await policies.setPolicyType(id, typeId, settings, today);
      // An Administrator may have Archived a Type of the same name.
      if (!set.ok) skipped(`a Type in the ${key} Policy`, set.failure);
    }
    written.set(key, id);
  }
  return written;
}

/**
 * Writes each of `stories`, a Worker's leave by their name, whose Policy, by
 * its key in `givenBy`, is among those `written` (`writeOnSeededPolicies`),
 * with a warning that any other goes without `what`.
 */
export async function writeStories<Name extends string>(
  stories: Readonly<Record<Name, () => Promise<void>>>,
  givenBy: Readonly<Record<Name, string>>,
  written: ReadonlyMap<string, string>,
  what: string,
) {
  for (const name of Object.keys(givenBy) as Name[]) {
    if (written.has(givenBy[name])) await stories[name]();
    else {
      skipped(
        `${name}'s ${what}`,
        "the Policy that would give it wasn't written",
      );
    }
  }
}

/** The ids of the Leave Types with `names`, each reused by name, ignoring case, or added. */
export async function leaveTypesNamed<Key extends string>(
  policies: PoliciesData,
  names: Readonly<Record<Key, string>>,
): Promise<Record<Key, string>> {
  const held = await policies.listTypes();
  const types: Partial<Record<Key, string>> = {};
  for (const [key, name] of Object.entries<string>(names)) {
    const found = held.find(
      (type) => type.name.toLowerCase() === name.toLowerCase(),
    );
    types[key as Key] =
      found?.id ??
      valueOf(await policies.addType({ name, family: "leave" }), `add ${name}`)
        .id;
  }
  return types as Record<Key, string>;
}
