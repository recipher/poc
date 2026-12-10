import { newId, SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  payDateMilestone,
  type Milestone,
  type MilestoneSetKind,
} from "../lib/milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";

/**
 * Adds a Milestone set as the owner, by System, by default an open Weekly
 * Internal one, with `versions` versions (1 by default), each holding
 * `milestones` (the Pay date alone by default). Its id.
 */
export async function addMilestoneSet(
  owner: Kysely<DB>,
  {
    name,
    frequency = "weekly",
    kind = "internal",
    archived = false,
    versions = 1,
    milestones = [payDateMilestone],
  }: {
    name: string;
    frequency?: PayFrequency;
    kind?: MilestoneSetKind;
    archived?: boolean;
    versions?: number;
    milestones?: readonly Milestone[];
  },
) {
  const id = newId();
  await owner
    .insertInto("milestoneSets")
    .values({
      id,
      name,
      frequency,
      kind,
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  for (let number = 1; number <= versions; number++) {
    const versionId = newId();
    await owner
      .insertInto("milestoneSetVersions")
      .values({ id: versionId, milestoneSetId: id, number, madeBy: SYSTEM })
      .execute();
    await owner
      .insertInto("milestones")
      .values(
        milestones.map((milestone, position) => ({
          ...milestone,
          versionId,
          position,
        })),
      )
      .execute();
  }
  return id;
}

/**
 * Removes every Milestone set but the seeded defaults, with their versions
 * and Milestones, as only the owner can.
 */
export async function removeAddedMilestoneSets(owner: Kysely<DB>) {
  const added = owner
    .selectFrom("milestoneSets")
    .select("id")
    .where("isDefault", "=", false);
  const versions = owner
    .selectFrom("milestoneSetVersions")
    .select("id")
    .where("milestoneSetId", "in", added);
  await owner
    .deleteFrom("milestones")
    .where("versionId", "in", versions)
    .execute();
  await owner
    .deleteFrom("milestoneSetVersions")
    .where("milestoneSetId", "in", added)
    .execute();
  await owner
    .deleteFrom("milestoneSets")
    .where("isDefault", "=", false)
    .execute();
}
