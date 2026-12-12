// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { payDateMilestone, type Milestone } from "../lib/milestone-sets.ts";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add, edit and revert Milestone sets, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** Leaves only the seeded sets. */
afterEach(() => removeAddedMilestoneSets(owner));

/** A Milestone, before the Pay date unless `changes` say otherwise. */
const milestone = (name: string, changes: Partial<Milestone> = {}) => ({
  name,
  side: "before" as const,
  days: 2,
  role: null,
  legalEntity: true,
  account: false,
  payrollProvider: false,
  operationsTeam: false,
  ...changes,
});

const cutoff = milestone("Cutoff", { days: 3, role: "input-cutoff" });
const approval = milestone("Approval", { days: 1 });

/**
 * Adds a Weekly Internal set, "Busy", by Alice: version 1 the Pay date
 * alone, version 2 with Cutoff, version 3 with Cutoff and Approval. Its id.
 */
async function addBusy() {
  const added = await data.addMilestoneSet({
    name: "Busy",
    frequency: "weekly",
    kind: "internal",
    milestones: [payDateMilestone],
  });
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  await data.saveMilestoneSet(id, {
    name: "Busy",
    milestones: [cutoff, payDateMilestone],
  });
  await data.saveMilestoneSet(id, {
    name: "Busy",
    milestones: [cutoff, approval, payDateMilestone],
  });
  return id;
}

describe("listMilestoneSetVersions", () => {
  it("lists every version of the set, newest first, when and by whom each was made", async () => {
    const id = await addBusy();

    const versions = await data.listMilestoneSetVersions(id);

    expect(versions).toEqual(
      [3, 2, 1].map((number) => ({
        number,
        madeAt: expect.any(Date),
        madeBy: alice,
        revertedFrom: null,
      })),
    );
  });

  it("lists a seeded default's two versions, by System", async () => {
    const { id } = await owner
      .selectFrom("milestoneSets")
      .select("id")
      .where("name", "=", "Monthly (internal)")
      .executeTakeFirstOrThrow();

    expect(await data.listMilestoneSetVersions(id)).toEqual([
      expect.objectContaining({ number: 2, madeBy: SYSTEM }),
      expect.objectContaining({ number: 1, madeBy: SYSTEM }),
    ]);
  });

  it.each(["nope", newId()])("lists none for %s", async (id) => {
    expect(await data.listMilestoneSetVersions(id)).toEqual([]);
  });
});

describe("findMilestoneSetVersion", () => {
  it("finds an older version's Milestones, in order, with the set as it is now", async () => {
    const id = await addBusy();

    expect(await data.findMilestoneSetVersion(id, "2")).toEqual({
      milestoneSet: expect.objectContaining({
        id,
        name: "Busy",
        latestVersion: 3,
      }),
      version: {
        number: 2,
        milestones: [cutoff, payDateMilestone],
        madeAt: expect.any(Date),
        madeBy: alice,
        revertedFrom: null,
      },
    });
  });

  it("finds a version of an Archived set", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Old",
      archived: true,
      versions: 2,
    });

    expect(await data.findMilestoneSetVersion(id, "1")).toEqual(
      expect.objectContaining({
        milestoneSet: expect.objectContaining({ archived: true }),
        version: expect.objectContaining({ number: 1 }),
      }),
    );
  });

  it.each(["0", "4", "-1", "1.5", "02", "two", "", "99999999999", undefined])(
    "finds nothing for version %s",
    async (version) => {
      const id = await addBusy();

      expect(await data.findMilestoneSetVersion(id, version)).toBeUndefined();
    },
  );

  it.each(["nope", newId(), undefined])(
    "finds nothing for the set %s",
    async (id) => {
      expect(await data.findMilestoneSetVersion(id, "1")).toBeUndefined();
    },
  );
});

/** The Milestone set's Changes, newest first. */
async function changesOf(id: string) {
  return (await data.listMilestoneSetChanges(id)).changes;
}

describe("revertMilestoneSet", () => {
  it("makes a new latest version with the old one's Milestones, recording where it came from, and removes none", async () => {
    const id = await addBusy();

    expect(await data.revertMilestoneSet(id, "2")).toEqual({
      ok: true,
      value: expect.objectContaining({
        id,
        latestVersion: 4,
        version: { number: 4, milestones: [cutoff, payDateMilestone] },
      }),
      reverted: true,
    });

    expect(await data.listMilestoneSetVersions(id)).toEqual([
      expect.objectContaining({ number: 4, madeBy: alice, revertedFrom: 2 }),
      expect.objectContaining({ number: 3, revertedFrom: null }),
      expect.objectContaining({ number: 2, revertedFrom: null }),
      expect.objectContaining({ number: 1, revertedFrom: null }),
    ]);
    expect(
      (await data.findMilestoneSetVersion(id, "3"))?.version.milestones,
    ).toEqual([cutoff, approval, payDateMilestone]);
  });

  it("records an Edited Change, saying it reverted to the version, of the Milestones it changed and the version it made", async () => {
    const id = await addBusy();

    await data.revertMilestoneSet(id, "1");

    expect((await changesOf(id))[0]).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: alice,
        reason: "Reverted to version 1",
        before: {
          milestones: [
            { ...cutoff, neighbour: "Approval" },
            { ...approval, neighbour: "Pay date" },
          ],
          milestoneSetVersion: 3,
        },
        after: { milestones: [], milestoneSetVersion: 4 },
      }),
    );
  });

  it("writes nothing for a version whose Milestones match the latest's, saying so", async () => {
    const id = await addBusy();
    await data.revertMilestoneSet(id, "2");
    const before = await changesOf(id);

    expect(await data.revertMilestoneSet(id, "2")).toEqual({
      ok: true,
      value: expect.objectContaining({ latestVersion: 4 }),
      reverted: false,
    });
    expect(await data.revertMilestoneSet(id, "4")).toEqual({
      ok: true,
      value: expect.objectContaining({ latestVersion: 4 }),
      reverted: false,
    });
    expect(await changesOf(id)).toEqual(before);
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(4);
  });

  it("refuses a version that fails today's rules, saying why, and writes nothing", async () => {
    // A gap of 10 days, more than a Weekly pay period, as no edit could
    // make it now.
    const id = await addMilestoneSet(owner, {
      name: "Stale",
      frequency: "weekly",
      milestones: [milestone("Funding", { days: 10 }), payDateMilestone],
    });
    await data.saveMilestoneSet(id, {
      name: "Stale",
      milestones: [payDateMilestone],
    });
    const before = await changesOf(id);

    expect(await data.revertMilestoneSet(id, "1")).toEqual({
      ok: false,
      failure: "invalid",
      reasons: [
        "Funding: Enter 0 to 7 days: no more than one weekly pay period",
      ],
    });
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(2);
    expect(await changesOf(id)).toEqual(before);
  });

  it("refuses an Archived set, and writes nothing", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Old",
      archived: true,
      versions: 2,
      milestones: [cutoff, payDateMilestone],
    });

    expect(await data.revertMilestoneSet(id, "1")).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(2);
  });

  it.each(["0", "4", "two", undefined])(
    "finds nothing to revert to for version %s",
    async (version) => {
      const id = await addBusy();

      expect(await data.revertMilestoneSet(id, version)).toEqual({
        ok: false,
        failure: "notFound",
      });
    },
  );

  it.each(["nope", newId()])("finds nothing for the set %s", async (id) => {
    expect(await data.revertMilestoneSet(id, "1")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});
