import { SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import { createMilestoneSetsData } from "../app/data/milestone-sets.server.ts";
import {
  payDateMilestone,
  poolOf,
  sameMilestones,
} from "../app/lib/milestone-sets.ts";
import { seededMilestones } from "./seeded-milestone-sets.ts";
import type { DB } from "./types.ts";

/**
 * Gives each default Milestone set its seeded Milestones
 * (`seededMilestones`), for its pool and kind, as a new version,
 * through the App's own save, by System, with its Edited Change, as an
 * Administrator's edit would make it. Version 1, which a migration made
 * with the Pay date alone on every stage, production included, never
 * changes (ADR 0052).
 *
 * Only a default whose latest version is still that version 1, made by
 * System and holding the Pay date alone, gets one, so a reseed adds none,
 * and a default an Administrator has edited, or added and made the
 * default, is left exactly as it is.
 */
export async function seedMilestoneSets(db: Kysely<DB>) {
  const milestoneSets = createMilestoneSetsData(db, SYSTEM);
  const defaults = await db
    .selectFrom("milestoneSets")
    .select("id")
    .where("isDefault", "=", true)
    .orderBy("id")
    .execute();
  for (const { id } of defaults) {
    const set = await milestoneSets.findMilestoneSetVersion(id, "1");
    if (
      !set ||
      set.milestoneSet.latestVersion !== 1 ||
      set.version.madeBy.id !== SYSTEM.id ||
      !sameMilestones(set.version.milestones, [payDateMilestone])
    ) {
      continue;
    }
    const { name, frequency, kind } = set.milestoneSet;
    const saved = await milestoneSets.saveMilestoneSet(id, {
      name,
      milestones: seededMilestones[poolOf(frequency)][kind],
    });
    if (!saved.ok) {
      throw new Error(`Couldn't seed ${name}'s Milestones: ${saved.failure}`);
    }
  }
}
