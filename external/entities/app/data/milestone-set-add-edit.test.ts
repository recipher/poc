// @vitest-environment node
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
import type { MilestoneSetInput } from "./milestone-set-input.server.ts";

// The cases add and edit Milestone sets, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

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
const approval = milestone("Approval", { days: 1, account: true });
const payslips = milestone("Payslips", { side: "after", days: 0 });

/** A Weekly External set: Cutoff and Approval, the Pay date, Payslips. */
const weekly: MilestoneSetInput = {
  name: "Weekly with approval",
  frequency: "weekly",
  kind: "external",
  milestones: [cutoff, approval, payDateMilestone, payslips],
};

/** Adds `input`, returning its id. */
async function add(input: MilestoneSetInput = weekly) {
  const added = await data.addMilestoneSet(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** The Milestone set's Changes, newest first. */
async function changesOf(id: string) {
  return (await data.listMilestoneSetChanges(id)).changes;
}

/** How many versions the Milestone set with `id` has. */
async function versionCount(id: string) {
  const { count } = await owner
    .selectFrom("milestoneSetVersions")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("milestoneSetId", "=", id)
    .executeTakeFirstOrThrow();
  return Number(count);
}

describe("addMilestoneSet", () => {
  it("adds the set with version 1 of its Milestones, by the User, announcing nothing", async () => {
    const added = await data.addMilestoneSet(weekly);

    expect(added).toEqual({
      ok: true,
      value: {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        name: "Weekly with approval",
        frequency: "weekly",
        kind: "external",
        isDefault: false,
        archived: false,
        latestVersion: 1,
        version: { number: 1, milestones: weekly.milestones },
      },
    });
    const id = added.ok ? added.value.id : "";
    expect(await data.findMilestoneSet(id)).toEqual(added.ok && added.value);
    const version = await owner
      .selectFrom("milestoneSetVersions")
      .select(["madeBy", "revertedFrom"])
      .where("milestoneSetId", "=", id)
      .executeTakeFirstOrThrow();
    expect(version).toEqual({ madeBy: alice, revertedFrom: null });
    expect(publisher.published).toEqual([]);
  });

  it("records an Added Change of the set and its Milestones, naming version 1", async () => {
    const id = await add();

    expect(await changesOf(id)).toEqual([
      expect.objectContaining({
        kind: "added",
        by: alice,
        before: null,
        after: {
          name: "Weekly with approval",
          frequency: "weekly",
          kind: "external",
          default: false,
          archived: false,
          milestones: weekly.milestones,
          milestoneSetVersion: 1,
        },
      }),
    ]);
  });

  it("refuses a name its Pay frequency and kind already have, ignoring case, naming the holder", async () => {
    expect(
      await data.addMilestoneSet({
        ...weekly,
        name: "weekly (EXTERNAL)",
        milestones: [payDateMilestone],
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Weekly (external)", archived: false },
    });
  });

  it("names an Archived holder as Archived", async () => {
    await addMilestoneSet(owner, {
      name: "Old weekly",
      kind: "external",
      archived: true,
    });

    expect(
      await data.addMilestoneSet({ ...weekly, name: "OLD WEEKLY" }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Old weekly", archived: true },
    });
  });

  it("allows a name another frequency or kind has", async () => {
    await add();

    const internal = await data.addMilestoneSet({
      ...weekly,
      kind: "internal",
      milestones: [payDateMilestone],
    });
    const monthly = await data.addMilestoneSet({
      ...weekly,
      frequency: "monthly",
    });

    expect(internal.ok && monthly.ok).toBe(true);
  });

  it("adds an Off-cycle milestone set, with no Pay frequency, gaps up to 31 days", async () => {
    const added = await data.addMilestoneSet({
      ...weekly,
      name: "Bonus run",
      frequency: null,
      milestones: [milestone("Funding", { days: 31 }), payDateMilestone],
    });

    expect(added).toEqual({
      ok: true,
      value: expect.objectContaining({
        name: "Bonus run",
        frequency: null,
        kind: "external",
        latestVersion: 1,
      }),
    });
  });

  it("refuses a name the Off-cycle pool and kind already have, naming the holder", async () => {
    expect(
      await data.addMilestoneSet({
        ...weekly,
        name: "OFF-CYCLE (external)",
        frequency: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Off-cycle (external)", archived: false },
    });
  });

  it("allows a name a Pay frequency has in the Off-cycle pool", async () => {
    await add();

    const added = await data.addMilestoneSet({ ...weekly, frequency: null });

    expect(added.ok).toBe(true);
  });

  it("refuses the second of two added at once with the same name", async () => {
    const results = await Promise.all([
      data.addMilestoneSet(weekly),
      data.addMilestoneSet({ ...weekly, name: "WEEKLY WITH APPROVAL" }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      expect.objectContaining({ failure: "nameTaken" }),
    ]);
  });
});

describe("the Operations team Party", () => {
  const checks = milestone("Checks", {
    legalEntity: false,
    operationsTeam: true,
  });

  it.each(["internal", "external"] as const)(
    "is kept on a Milestone of an %s set",
    async (kind) => {
      const added = await data.addMilestoneSet({
        ...weekly,
        kind,
        milestones: [checks, payDateMilestone],
      });
      if (!added.ok) throw new Error(added.failure);

      expect(
        (await data.findMilestoneSet(added.value.id))?.version.milestones,
      ).toEqual([
        {
          name: "Checks",
          side: "before",
          days: 2,
          role: null,
          legalEntity: false,
          account: false,
          payrollProvider: false,
          operationsTeam: true,
        },
        payDateMilestone,
      ]);
    },
  );

  it("makes a new version when it's ticked, its Change recording it", async () => {
    const id = await add();

    const saved = await data.saveMilestoneSet(id, {
      name: weekly.name,
      milestones: [
        cutoff,
        { ...approval, operationsTeam: true },
        payDateMilestone,
        payslips,
      ],
    });

    expect(saved).toEqual({
      ok: true,
      value: expect.objectContaining({ latestVersion: 2 }),
    });
    const [edited] = await changesOf(id);
    expect(edited).toEqual(
      expect.objectContaining({
        kind: "edited",
        before: {
          milestones: [
            expect.objectContaining({
              name: "Approval",
              operationsTeam: false,
            }),
          ],
          milestoneSetVersion: 1,
        },
        after: {
          milestones: [
            expect.objectContaining({ name: "Approval", operationsTeam: true }),
          ],
          milestoneSetVersion: 2,
        },
      }),
    );
  });
});

describe("saveMilestoneSet", () => {
  it("makes a new version of changed Milestones, keeping the old one as it was", async () => {
    const id = await add();
    const milestones = [approval, payDateMilestone, payslips];

    const saved = await data.saveMilestoneSet(id, {
      name: weekly.name,
      milestones,
    });

    expect(saved).toEqual({
      ok: true,
      value: expect.objectContaining({
        id,
        latestVersion: 2,
        version: { number: 2, milestones },
      }),
    });
    expect(await data.findMilestoneSet(id)).toEqual(saved.ok && saved.value);
    expect(await versionCount(id)).toBe(2);
    const first = await owner
      .selectFrom("milestones")
      .innerJoin(
        "milestoneSetVersions",
        "milestoneSetVersions.id",
        "milestones.versionId",
      )
      .select("milestones.name")
      .where("milestoneSetVersions.milestoneSetId", "=", id)
      .where("milestoneSetVersions.number", "=", 1)
      .orderBy("milestones.position")
      .execute();
    expect(first.map(({ name }) => name)).toEqual([
      "Cutoff",
      "Approval",
      "Pay date",
      "Payslips",
    ]);
  });

  it("makes no version for a rename alone, recording only the name", async () => {
    const id = await add();

    const saved = await data.saveMilestoneSet(id, {
      name: "Weekly, approved",
      milestones: weekly.milestones,
    });

    expect(saved).toEqual({
      ok: true,
      value: expect.objectContaining({
        name: "Weekly, approved",
        latestVersion: 1,
      }),
    });
    expect(await versionCount(id)).toBe(1);
    const [edited] = await changesOf(id);
    expect(edited).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: alice,
        before: { name: "Weekly with approval" },
        after: { name: "Weekly, approved" },
      }),
    );
  });

  it("writes nothing for a save that changes nothing", async () => {
    const id = await add();

    const saved = await data.saveMilestoneSet(id, {
      name: weekly.name,
      milestones: weekly.milestones,
    });

    expect(saved).toEqual({
      ok: true,
      value: expect.objectContaining({ latestVersion: 1 }),
    });
    expect(await versionCount(id)).toBe(1);
    expect(await changesOf(id)).toHaveLength(1);
  });

  it("records only the Milestones added, removed, moved or changed, naming the new version", async () => {
    const id = await add();
    const funding = milestone("Funding", { days: 0 });

    await data.saveMilestoneSet(id, {
      name: weekly.name,
      // Cutoff removed; Payslips moved across the Pay date; Funding added;
      // Approval's gap changed.
      milestones: [
        { ...approval, days: 2 },
        { ...payslips, side: "before" },
        funding,
        payDateMilestone,
      ],
    });

    const [edited] = await changesOf(id);
    expect(edited).toEqual(
      expect.objectContaining({
        kind: "edited",
        before: {
          milestones: [
            { ...cutoff, neighbour: "Approval" },
            { ...approval, neighbour: "Pay date" },
            { ...payslips, neighbour: "Pay date" },
          ],
          milestoneSetVersion: 1,
        },
        after: {
          milestones: [
            { ...approval, days: 2, neighbour: "Payslips" },
            { ...payslips, side: "before", neighbour: "Funding" },
            { ...funding, neighbour: "Pay date" },
          ],
          milestoneSetVersion: 2,
        },
      }),
    );
  });

  it("records a Milestone moved within its side, but not those it moved past", async () => {
    const id = await add();

    await data.saveMilestoneSet(id, {
      name: weekly.name,
      milestones: [approval, cutoff, payDateMilestone, payslips],
    });

    const [edited] = await changesOf(id);
    expect(edited!.before).toEqual({
      milestones: [{ ...cutoff, neighbour: "Approval" }],
      milestoneSetVersion: 1,
    });
    expect(edited!.after).toEqual({
      milestones: [{ ...cutoff, neighbour: "Pay date" }],
      milestoneSetVersion: 2,
    });
  });

  it("refuses a name another set of its frequency and kind has, naming the holder", async () => {
    const id = await add();

    expect(
      await data.saveMilestoneSet(id, {
        name: "WEEKLY (external)",
        milestones: weekly.milestones,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Weekly (external)", archived: false },
    });
    expect(await versionCount(id)).toBe(1);
  });

  it("refuses a name another Off-cycle milestone set of its kind has", async () => {
    const id = await add({ ...weekly, name: "Retention", frequency: null });

    expect(
      await data.saveMilestoneSet(id, {
        name: "off-cycle (external)",
        milestones: weekly.milestones,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Off-cycle (external)", archived: false },
    });
  });

  it("lets a set change its own name's case", async () => {
    const id = await add();

    const saved = await data.saveMilestoneSet(id, {
      name: "WEEKLY WITH APPROVAL",
      milestones: weekly.milestones,
    });

    expect(saved.ok).toBe(true);
  });

  it("refuses an Archived set, and an unknown or malformed id", async () => {
    const archived = await addMilestoneSet(owner, {
      name: "Old",
      archived: true,
    });

    expect(
      await data.saveMilestoneSet(archived, {
        name: "Renamed",
        milestones: [payDateMilestone],
      }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(
      await data.saveMilestoneSet("01KJ4M8Z2B3W5Q6R7T8V9XX999", {
        name: "Renamed",
        milestones: [payDateMilestone],
      }),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(
      await data.saveMilestoneSet("nope", {
        name: "Renamed",
        milestones: [payDateMilestone],
      }),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("lets the last of two saves at once win, each making its own version", async () => {
    const id = await add();

    await Promise.all([
      data.saveMilestoneSet(id, {
        name: weekly.name,
        milestones: [cutoff, payDateMilestone],
      }),
      data.saveMilestoneSet(id, {
        name: weekly.name,
        milestones: [approval, payDateMilestone],
      }),
    ]);

    expect(await versionCount(id)).toBe(3);
    expect(await changesOf(id)).toHaveLength(3);
  });
});
