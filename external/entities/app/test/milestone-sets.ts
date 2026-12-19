import { newId, SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import { seededMilestoneSet } from "../../db/seeded-milestone-sets.ts";
import type { DB } from "../../db/types.ts";
import {
  milestoneSetKinds,
  payDateMilestone,
  type Milestone,
  type MilestoneSetKind,
} from "../lib/milestone-sets.ts";
import {
  payFrequencies,
  payFrequencyNames,
  type PayFrequency,
} from "../lib/pay-groups.ts";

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
    /** `null` for an Off-cycle milestone set. */
    frequency?: PayFrequency | null;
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
 * The seeded defaults' names, such as "Monthly (internal)", and the
 * Off-cycle pool's, "Off-cycle (internal)".
 */
const defaultNames = [
  ...payFrequencies.flatMap((frequency) =>
    milestoneSetKinds.map(
      (kind) => `${payFrequencyNames[frequency]} (${kind})`,
    ),
  ),
  ...milestoneSetKinds.map((kind) => `Off-cycle (${kind})`),
];
/** The seeded sets' names: the defaults' and the one beyond them. */
const seededNames = [...defaultNames, seededMilestoneSet.name];

/**
 * Removes every Milestone set but the seeded ones, with their versions
 * and Milestones, as only the owner can, and makes the seeded defaults
 * the defaults again, should a case have made another set the default.
 */
export async function removeAddedMilestoneSets(owner: Kysely<DB>) {
  // Another default unset first, as a frequency and kind have one at most.
  await owner
    .updateTable("milestoneSets")
    .set({ isDefault: false })
    .where("name", "not in", defaultNames)
    .execute();
  await owner
    .updateTable("milestoneSets")
    .set({ isDefault: true, archived: false })
    .where("name", "in", defaultNames)
    .execute();
  const added = owner
    .selectFrom("milestoneSets")
    .select("id")
    .where("name", "not in", seededNames);
  // Any Pay group, Supplementary cycle or Off-cycle that names one follows the
  // default again.
  for (const table of [
    "payGroups",
    "supplementaryCycles",
    "offCycles",
  ] as const) {
    await owner
      .updateTable(table)
      .set({ milestoneSetId: null })
      .where("milestoneSetId", "in", added)
      .execute();
  }
  const versions = owner
    .selectFrom("milestoneSetVersions")
    .select("id")
    .where("milestoneSetId", "in", added);
  // And any Draft built against one goes, as an Off-cycle's added with it,
  // its dates with it.
  await owner
    .deleteFrom("schedules")
    .where("milestoneSetVersionId", "in", versions)
    .where("state", "=", "draft")
    .execute();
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
    .where("name", "not in", seededNames)
    .execute();
}
